'use client';

import { useCallback, useEffect, useState } from 'react';
import { DollarSign, ExternalLink, Scale } from 'lucide-react';
import {
  Alert, Button, Card, DataTable, EmptyState, Input, Modal, ModalFooter, PageHeader,
  SectionHeader, Select, StatusBadge, Textarea, statusVariant,
} from '@/components/ui';
import type { Column } from '@/components/ui';
import { bookingStatus, paymentStatus } from '@/lib/status-labels';
import { CAPTURED_PAYMENT_STATUSES, DISPUTE_RESOLUTION, PAYMENT_STATUS as PS } from '@/lib/payment-status';
import { useAdminList, adminPatch } from '../components/use-admin-data';
import { en } from '@/lib/i18n';
import { serverError, serverSuccess } from '@/lib/i18n/server-message';
import { FilterBar, MobileRowCard, PartyPair, RefreshButton, daysSince, eur, shortDate } from '../components/admin-ui';

/* ─── Refunds & disputes ────────────────────────────────────────────────────
 * Two queues, both backed by lib/booking-lifecycle.ts (real Stripe calls; the
 * server never records a money state Stripe did not confirm):
 *   1. Disputes — GET/PATCH /api/disputes (CHARGE_FULL / PARTIAL_REFUND /
 *      FULL_REFUND + note).
 *   2. Payments needing attention — PATCH /api/admin with confirm_completion,
 *      retry_charge, capture_hold_fee or refund.
 * Every response's message / warning / error is surfaced in the banner.
 * ────────────────────────────────────────────────────────────────────────── */

const ACTIVE = ['SCHEDULED', 'IN_PROGRESS'];
/** Close a dispute with a note and no money movement (any booking state).
 *  Server value of PATCH /api/disputes `resolution`. */
const CLOSE_NO_ACTION = 'CLOSE_NO_ACTION';

/** Operation id for one refund dialog session (PATCH /api/admin refund
 *  `requestId`, 8–64 chars [A-Za-z0-9_-]): a retry of the same dialog replays
 *  the same refund instead of issuing a second one. */
function newRequestId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') return crypto.randomUUID();
  return `r${Date.now().toString(36)}${Math.random().toString(36).slice(2, 12)}`;
}

type Banner = { variant: 'trust' | 'caution' | 'danger'; text: string } | null;
type MoneyAction = 'confirm_completion' | 'retry_charge' | 'capture_hold_fee' | 'refund';

const MONEY_COPY: Record<MoneyAction, { title: string; desc: string; cta: string }> = {
  confirm_completion: {
    title: 'Confirm job completion',
    desc: 'Marks the job complete on the customer\'s behalf and charges the full customer total to the saved card. Blocked while a dispute is open.',
    cta: 'Confirm & charge',
  },
  retry_charge: {
    title: 'Retry final charge',
    desc: 'Re-runs the off-session charge for this completed job. A declined card moves the payment to "Payment needed" and the customer is asked to pay.',
    cta: 'Retry charge',
  },
  capture_hold_fee: {
    title: 'Capture hold as cancellation fee',
    desc: 'Captures the card hold and pays it to the pro in full (no application fee). Only for canceled bookings.',
    cta: 'Capture fee',
  },
  refund: {
    title: 'Refund / release',
    desc: 'Leave the amount empty to release an uncaptured hold (an active booking is canceled) or refund everything captured. Enter an amount to partially refund captured money.',
    cta: 'Refund',
  },
};

function canConfirm(b: any) {
  return ACTIVE.includes(b.status) && !!b.completionRequestedAt && !b.openDispute;
}
function canRetry(b: any) {
  return b.status === 'COMPLETED' && [PS.DEPOSIT_HELD, PS.ACTION_REQUIRED].includes(b.payment?.status);
}
function canCaptureFee(b: any) {
  return b.status === 'CANCELED' && [PS.DEPOSIT_HELD, PS.ACTION_REQUIRED].includes(b.payment?.status);
}
function canRefund(b: any) {
  const st = b.payment?.status;
  return !!st && st !== PS.RELEASED && st !== PS.REFUNDED;
}
function needsAttention(b: any) {
  const st = b.payment?.status;
  return st === PS.ACTION_REQUIRED || st === PS.PAYMENT_FAILED || canConfirm(b) || canRetry(b) || canCaptureFee(b);
}

function PayBadge({ status }: { status?: string | null }) {
  const info = paymentStatus(status);
  if (!info || !status) return <span className="text-ink-dim">—</span>;
  return <StatusBadge variant={statusVariant('payment', status)} label={info.label} />;
}

function BookingBadge({ status }: { status?: string | null }) {
  if (!status) return null;
  return <StatusBadge variant={statusVariant('booking', status)} label={bookingStatus(status).label} />;
}

// The admin console is English-only, so server codes render through the
// English dictionary (same helper as the customer/pro pages; unknown codes
// fall back to the server's own text).
async function readResult(res: Response): Promise<Banner> {
  const d = await res.json().catch(() => ({} as any));
  if (!res.ok) return { variant: 'danger', text: serverError(en, d, `Request failed (${res.status})`) };
  const { message, warning } = serverSuccess(en, d);
  const text = [message, d.paymentStatus ? `Payment: ${paymentStatus(d.paymentStatus)?.label ?? d.paymentStatus}.` : '', warning ? `Warning: ${warning}` : '']
    .filter(Boolean).join(' ');
  return { variant: warning ? 'caution' : 'trust', text: text || 'Done.' };
}

export function DisputesModule() {
  const [banner, setBanner] = useState<Banner>(null);

  /* ── Disputes ── */
  const [disputes, setDisputes] = useState<any[]>([]);
  const [disputesLoading, setDisputesLoading] = useState(true);
  const [disputeFilter, setDisputeFilter] = useState<'OPEN' | 'RESOLVED' | 'ALL'>('OPEN');
  const [resolving, setResolving] = useState<any | null>(null);
  const [resolution, setResolution] = useState<string>(DISPUTE_RESOLUTION.CHARGE_FULL);
  const [refundAmount, setRefundAmount] = useState('');
  const [note, setNote] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const loadDisputes = useCallback(async () => {
    setDisputesLoading(true);
    try {
      const res = await fetch('/api/disputes');
      const d = await res.json().catch(() => null);
      if (!res.ok) {
        setBanner({ variant: 'danger', text: serverError(en, d, `Could not load disputes (${res.status})`) });
        setDisputes([]);
      } else {
        setDisputes(Array.isArray(d) ? d : []);
      }
    } catch {
      setBanner({ variant: 'danger', text: 'Network error while loading disputes.' });
    } finally {
      setDisputesLoading(false);
    }
  }, []);

  useEffect(() => { loadDisputes(); }, [loadDisputes]);

  /* ── Payments needing attention ── */
  const { rows, loading: bookingsLoading, reload: reloadBookings } = useAdminList<any>('bookings');
  const [bookingFilter, setBookingFilter] = useState<'ATTENTION' | 'PAID' | 'ALL'>('ATTENTION');
  const [pending, setPending] = useState<{ action: MoneyAction; booking: any } | null>(null);
  const [amount, setAmount] = useState('');
  // Fixed for the lifetime of one refund dialog; a new dialog gets a new id.
  const [refundRequestId, setRefundRequestId] = useState<string | null>(null);
  const openMoney = (action: MoneyAction, booking: any) => {
    setPending({ action, booking });
    setAmount('');
    setRefundRequestId(action === 'refund' ? newRequestId() : null);
  };

  const reloadAll = () => { loadDisputes(); reloadBookings(); };

  const openResolve = (d: any) => {
    setResolving(d);
    setResolution(DISPUTE_RESOLUTION.CHARGE_FULL);
    setRefundAmount('');
    setNote('');
  };

  const submitResolution = async () => {
    if (!resolving) return;
    setSubmitting(true);
    try {
      const res = await fetch('/api/disputes', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          disputeId: resolving.id,
          resolution,
          ...(resolution === DISPUTE_RESOLUTION.PARTIAL_REFUND ? { refundAmount: Number(refundAmount) } : {}),
          note: note.trim() || null,
        }),
      });
      const result = await readResult(res);
      setBanner(result);
      if (res.ok) setResolving(null);
      reloadAll();
    } catch {
      setBanner({ variant: 'danger', text: 'Network error — the dispute may not have been resolved. Reload and check.' });
    } finally {
      setSubmitting(false);
    }
  };

  const submitMoney = async () => {
    if (!pending) return;
    setSubmitting(true);
    try {
      const res = await adminPatch({
        action: pending.action,
        bookingId: pending.booking.id,
        ...(pending.action === 'refund' && amount.trim() ? { amount: Number(amount) } : {}),
        ...(pending.action === 'refund' && refundRequestId ? { requestId: refundRequestId } : {}),
      });
      const result = await readResult(res);
      setBanner(result);
      if (res.ok) setPending(null);
      reloadAll();
    } catch {
      setBanner({ variant: 'danger', text: 'Network error — the action may not have completed. Reload and check.' });
    } finally {
      setSubmitting(false);
    }
  };

  const shownDisputes = disputeFilter === 'ALL' ? disputes : disputes.filter(d => d.status === disputeFilter);
  const bookings = rows.filter(b =>
    bookingFilter === 'ATTENTION' ? needsAttention(b)
    : bookingFilter === 'PAID' ? CAPTURED_PAYMENT_STATUSES.includes(b.payment?.status)
    : !!b.payment);

  const actions = (b: any) => (
    <div className="flex flex-wrap gap-1.5 justify-end">
      {canConfirm(b) && (
        <Button size="xs" onClick={() => openMoney('confirm_completion', b)}>Confirm job</Button>
      )}
      {canRetry(b) && (
        <Button size="xs" variant="secondary" onClick={() => openMoney('retry_charge', b)}>Retry charge</Button>
      )}
      {canCaptureFee(b) && (
        <Button size="xs" variant="secondary" onClick={() => openMoney('capture_hold_fee', b)}>Capture fee</Button>
      )}
      {canRefund(b) && (
        <Button size="xs" variant="danger" onClick={() => openMoney('refund', b)}>
          <DollarSign className="w-3.5 h-3.5" /> Refund
        </Button>
      )}
    </div>
  );

  const columns: Column<any>[] = [
    {
      key: 'service',
      header: 'Service',
      sortValue: b => b.quote?.request?.category?.name ?? '',
      render: b => (
        <div className="min-w-0">
          <span className="font-semibold truncate block">{b.quote?.request?.category?.name ?? 'Service'}</span>
          <span className="text-2xs text-ink-dim font-mono">{b.id.slice(0, 8)}</span>
        </div>
      ),
    },
    {
      key: 'parties',
      header: 'Customer → Provider',
      hideBelow: 'lg',
      sortValue: b => b.customer?.user?.name ?? '',
      render: b => <PartyPair from={b.customer?.user?.name} to={b.provider?.user?.name} />,
    },
    {
      key: 'status',
      header: 'Booking',
      sortValue: b => b.status,
      render: b => (
        <div className="flex flex-col gap-1 items-start">
          <BookingBadge status={b.status} />
          {b.openDispute && <StatusBadge variant="danger" label="Dispute open" />}
          {canConfirm(b) && <StatusBadge variant="warning" label="Awaiting confirm" />}
        </div>
      ),
    },
    {
      key: 'payment',
      header: 'Payment',
      sortValue: b => b.payment?.status ?? null,
      render: b => (
        <div className="flex flex-col gap-1 items-start">
          <PayBadge status={b.payment?.status} />
          {b.payment?.failureReason && <span className="text-2xs text-danger max-w-48 truncate" title={b.payment.failureReason}>{b.payment.failureReason}</span>}
        </div>
      ),
    },
    {
      key: 'amount',
      header: 'Owed / refunded',
      align: 'right',
      sortValue: b => b.payment?.amount ?? b.totalAmount ?? 0,
      render: b => (
        <div className="text-right whitespace-nowrap">
          <span className="font-bold tabular-nums">{eur(b.payment?.amount ?? b.totalAmount)}</span>
          {b.payment?.refundedAmount ? <span className="block text-2xs text-ink-dim tabular-nums">−{eur(b.payment.refundedAmount)}</span> : null}
        </div>
      ),
    },
  ];

  const mobileCard = (b: any) => (
    <MobileRowCard>
      <div className="flex items-center justify-between gap-2 mb-2">
        <div className="flex items-center gap-2 min-w-0 flex-wrap">
          <span className="font-bold text-sm truncate">{b.quote?.request?.category?.name ?? 'Service'}</span>
          <BookingBadge status={b.status} />
          <PayBadge status={b.payment?.status} />
        </div>
        <span className="font-bold text-sm tabular-nums shrink-0">{eur(b.payment?.amount ?? b.totalAmount)}</span>
      </div>
      {b.payment?.failureReason && <p className="text-2xs text-danger mb-2">{b.payment.failureReason}</p>}
      <div className="flex items-center justify-between gap-3">
        <div className="flex items-center gap-3 text-xs text-ink-dim min-w-0">
          <PartyPair from={b.customer?.user?.name} to={b.provider?.user?.name} />
          <span className="shrink-0 tabular-nums">{daysSince(b.createdAt)}d ago</span>
        </div>
      </div>
      <div className="mt-2">{actions(b)}</div>
    </MobileRowCard>
  );

  const openCount = disputes.filter(d => d.status === 'OPEN').length;

  return (
    <div>
      <PageHeader
        title="Refunds & Disputes"
        description="Resolve disputes and fix payments. Every action runs through Stripe; results below are what Stripe confirmed."
        action={<RefreshButton onClick={reloadAll} />}
      />

      {banner && (
        <Alert variant={banner.variant} className="mb-5" onDismiss={() => setBanner(null)}>
          {banner.text}
        </Alert>
      )}

      {/* ── Disputes ── */}
      <SectionHeader title={`Disputes${openCount ? ` · ${openCount} open` : ''}`} />
      <FilterBar
        className="mb-3"
        options={[
          { value: 'OPEN', label: 'Open' },
          { value: 'RESOLVED', label: 'Resolved' },
          { value: 'ALL', label: 'All' },
        ]}
        value={disputeFilter}
        onChange={v => setDisputeFilter(v as typeof disputeFilter)}
        count={v => (v === 'ALL' ? disputes.length : disputes.filter(d => d.status === v).length)}
      />
      <div className="space-y-3 mb-8">
        {disputesLoading ? (
          <p className="text-sm text-ink-dim">Loading…</p>
        ) : shownDisputes.length === 0 ? (
          <Card padding="md">
            <EmptyState icon={Scale} size="sm" title="No disputes here" description="Problems reported by customers or pros appear in this queue." />
          </Card>
        ) : shownDisputes.map(d => (
          <Card key={d.id} padding="md">
            <div className="flex items-start justify-between gap-3 flex-wrap">
              <div className="min-w-0">
                <p className="font-bold text-ink">{d.reason}</p>
                <p className="text-2xs text-ink-dim mt-0.5">
                  Opened by {d.openedByRole === 'PROVIDER' ? 'the pro' : 'the customer'} · {shortDate(d.createdAt)} · booking <span className="font-mono">{d.bookingId.slice(0, 8)}</span>
                </p>
              </div>
              <StatusBadge variant={d.status === 'OPEN' ? 'danger' : 'success'} label={d.status === 'OPEN' ? 'Open' : 'Resolved'} />
            </div>

            <div className="flex flex-wrap items-center gap-2 mt-3 text-xs text-ink-sub">
              <PartyPair from={d.booking?.customer?.user?.name} to={d.booking?.provider?.user?.name} />
              <BookingBadge status={d.booking?.status} />
              <PayBadge status={d.booking?.payment?.status} />
              <span className="tabular-nums">Price {eur(d.booking?.totalAmount)} · owed {eur(d.booking?.payment?.amount)}</span>
            </div>

            <p className="text-sm text-ink-sub whitespace-pre-wrap leading-relaxed mt-3">{d.description}</p>

            {Array.isArray(d.evidenceUrls) && d.evidenceUrls.length > 0 && (
              <div className="flex flex-wrap gap-2 mt-3">
                {d.evidenceUrls.map((u: string, i: number) => (
                  <a key={u} href={u} target="_blank" rel="noreferrer"
                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded-chip border border-border text-xs font-semibold text-brand hover:bg-surface-alt">
                    <ExternalLink className="w-3 h-3" /> Evidence {i + 1}
                  </a>
                ))}
              </div>
            )}

            {d.status === 'RESOLVED' ? (
              <p className="text-xs text-ink-dim mt-3">
                Resolved {d.resolvedAt ? shortDate(d.resolvedAt) : ''}: {d.resolution === 'PARTIAL_REFUND' ? `partial refund ${eur(d.refundAmount)}` : d.resolution === 'FULL_REFUND' ? 'full refund' : d.resolution === CLOSE_NO_ACTION ? 'closed, no payment change' : 'charged in full'}
                {d.resolutionNote ? ` — ${d.resolutionNote}` : ''}
              </p>
            ) : (
              <div className="mt-3">
                <Button size="sm" onClick={() => openResolve(d)}>Resolve</Button>
              </div>
            )}
          </Card>
        ))}
      </div>

      {/* ── Payments ── */}
      <SectionHeader title="Payments" />
      <FilterBar
        className="mb-3"
        options={[
          { value: 'ATTENTION', label: 'Needs attention' },
          { value: 'PAID', label: 'Captured (refundable)' },
          { value: 'ALL', label: 'All with payment' },
        ]}
        value={bookingFilter}
        onChange={v => setBookingFilter(v as typeof bookingFilter)}
      />
      <DataTable
        rows={bookings}
        rowKey={b => b.id}
        columns={columns}
        loading={bookingsLoading}
        rowActions={actions}
        mobileCard={mobileCard}
        empty={
          <EmptyState
            icon={DollarSign}
            size="sm"
            title="Nothing needs attention"
            description="Failed charges, stuck holds and jobs awaiting confirmation show up here."
          />
        }
      />

      {/* Resolve dispute */}
      <Modal
        open={!!resolving}
        onClose={() => setResolving(null)}
        title="Resolve dispute"
        description={resolution === CLOSE_NO_ACTION
          ? 'Closes the dispute without moving any money: the booking and payment stay exactly as they are. Both parties are notified with your note.'
          : 'The money effect runs immediately through Stripe. Both parties are notified.'}
        size="sm"
        footer={
          <ModalFooter>
            <Button variant="secondary" size="lg" className="flex-1" onClick={() => setResolving(null)}>Cancel</Button>
            <Button
              size="lg"
              className="flex-1"
              loading={submitting}
              disabled={
                (resolution === DISPUTE_RESOLUTION.PARTIAL_REFUND && !(Number(refundAmount) > 0))
                || (resolution === CLOSE_NO_ACTION && !note.trim())
              }
              onClick={submitResolution}
            >
              {resolution === CLOSE_NO_ACTION ? 'Close dispute' : 'Resolve'}
            </Button>
          </ModalFooter>
        }
      >
        <div className="space-y-4">
          <Select label="Resolution" value={resolution} onChange={e => setResolution(e.target.value)}>
            <option value={DISPUTE_RESOLUTION.CHARGE_FULL}>Charge in full (customer pays the full total)</option>
            <option value={DISPUTE_RESOLUTION.PARTIAL_REFUND}>Partial refund / reduce amount</option>
            <option value={DISPUTE_RESOLUTION.FULL_REFUND}>Full refund (release hold or refund everything)</option>
            <option value={CLOSE_NO_ACTION}>Close with no action (no money moves)</option>
          </Select>
          {resolution === DISPUTE_RESOLUTION.PARTIAL_REFUND && (
            <Input
              label="Refund amount (EUR, off the customer total)"
              type="number"
              inputMode="decimal"
              min="0"
              step="0.01"
              value={refundAmount}
              onChange={e => setRefundAmount(e.target.value)}
              leading={<span className="text-sm font-bold">€</span>}
              hint={resolving?.booking?.payment?.amount != null ? `Customer total: ${eur(resolving.booking.payment.amount)}` : undefined}
            />
          )}
          <Textarea
            label="Note to both parties"
            labelNote={resolution === CLOSE_NO_ACTION ? 'Required — explain why nothing changes' : 'Optional'}
            rows={3}
            value={note}
            onChange={e => setNote(e.target.value)}
          />
        </div>
      </Modal>

      {/* Money action confirm */}
      <Modal
        open={!!pending}
        onClose={() => setPending(null)}
        title={pending ? MONEY_COPY[pending.action].title : ''}
        description={pending ? MONEY_COPY[pending.action].desc : ''}
        size="sm"
        footer={
          <ModalFooter>
            <Button variant="secondary" size="lg" className="flex-1" onClick={() => setPending(null)}>Cancel</Button>
            <Button
              variant={pending?.action === 'refund' ? 'danger' : 'primary'}
              size="lg"
              className="flex-1"
              loading={submitting}
              disabled={pending?.action === 'refund' && amount.trim() !== '' && !(Number(amount) > 0)}
              onClick={submitMoney}
            >
              {pending ? MONEY_COPY[pending.action].cta : ''}
            </Button>
          </ModalFooter>
        }
      >
        {pending && (
          <div className="space-y-3 text-sm">
            <div className="flex flex-wrap items-center gap-2">
              <span className="font-semibold">{pending.booking.quote?.request?.category?.name ?? 'Service'}</span>
              <BookingBadge status={pending.booking.status} />
              <PayBadge status={pending.booking.payment?.status} />
            </div>
            <p className="text-ink-sub tabular-nums">
              Price {eur(pending.booking.totalAmount)} · customer total {eur(pending.booking.payment?.amount)}
              {pending.booking.payment?.depositAmount != null ? ` · hold ${eur(pending.booking.payment.depositAmount)}` : ''}
            </p>
            {pending.action === 'refund' && (
              <Input
                label="Amount (EUR)"
                labelNote="Empty = release / refund everything"
                type="number"
                inputMode="decimal"
                min="0"
                step="0.01"
                value={amount}
                onChange={e => setAmount(e.target.value)}
                leading={<span className="text-sm font-bold">€</span>}
              />
            )}
          </div>
        )}
      </Modal>
    </div>
  );
}
