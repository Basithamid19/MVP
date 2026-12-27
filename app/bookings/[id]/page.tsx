'use client';

import React, { useState, useEffect, useCallback, useRef } from 'react';
import { useParams, useRouter } from 'next/navigation';
import Link from 'next/link';
import CustomerLayout from '@/components/CustomerLayout';
import {
  ArrowLeft, Star, MapPin, Calendar,
  Clock, Phone, MessageSquare, CheckCircle2, XCircle,
  Loader2, CreditCard, Timer, LifeBuoy,
  ChevronRight, Info, AlertTriangle, Scale, UserX,
} from 'lucide-react';
import ChatPage from '@/components/shared/chat-view';
import { UploadList, uploadedUrls, isUploading, type UploadItem } from '@/components/shared/upload-list';
import {
  Avatar, Button, buttonVariants, DomainStatusBadge, Modal, ModalFooter,
  Select, StatusBadge, Textarea, statusVariant, useToast,
} from '@/components/ui';
import type { BadgeVariant } from '@/components/ui';
import { cn } from '@/lib/utils';
import { formatVilnius } from '@/lib/time';
import { CUSTOMER_FEE_RATE, feeBreakdown, fromCents, toCents } from '@/lib/fees';
import {
  CANCELED_BY, CONFIRMED_PAYMENT_STATUSES, FREE_CANCEL_HOURS, PAYMENT_STATUS as PS,
  PROVIDER_NO_SHOW_GRACE_MINUTES, SETTLED_PAYMENT_STATUSES,
} from '@/lib/payment-status';
import { useTranslation, useLocale } from '@/lib/i18n';
import { fill } from '@/lib/i18n/format';
import { serverError, serverSuccess } from '@/lib/i18n/server-message';
import type { Dictionary } from '@/lib/i18n/types';
import { fetchJsonWithRetry } from '@/lib/fetch-retry';

const STEP_INDEX: Record<string, number> = {
  SCHEDULED: 0,
  IN_PROGRESS: 1,
  COMPLETED: 2,
  CANCELED: -1,
};

const ACTIVE = ['SCHEDULED', 'IN_PROGRESS'];
const FEE_PCT = Math.round(CUSTOMER_FEE_RATE * 100);
const HOUR = 3600_000;
/** Disputes may be opened up to this long after completion (server rule in lib/booking-lifecycle.ts). */
const DISPUTE_DAYS = 14;
const DISPUTABLE_AFTER_CANCEL = [PS.CANCELLATION_FEE, PS.PARTIAL_REFUND] as string[];

// `value` is what the server stores as Dispute.reason (admins triage on it), so
// it stays English; only the label is localized.
const PROBLEM_REASONS: { value: string; key: keyof Dictionary['lifecycle'] }[] = [
  { value: 'Work not finished',      key: 'reasonIncomplete' },
  { value: 'Quality of the work',    key: 'reasonQuality' },
  { value: 'Something was damaged',  key: 'reasonDamage' },
  { value: 'Price disagreement',     key: 'reasonPrice' },
  { value: 'Something else',         key: 'reasonOther' },
];

const eur = (n: number | null | undefined) => `€${(Number(n) || 0).toFixed(2)}`;

/* ─── Status hero tones ─────────────────────────────────────────────────────
 * Exactly one state — the highest-precedence one — becomes the hero card
 * (state + single message + primary action); everything else collapses into a
 * quiet notice list. Transient Stripe outcomes are toasts.
 * ────────────────────────────────────────────────────────────────────────── */

type Tone = 'danger' | 'caution' | 'trust' | 'info' | 'brand';

const TONE_STYLE: Record<Tone, { medallion: string; accent: string; text: string }> = {
  danger:  { medallion: 'bg-danger-surface text-danger',   accent: 'bg-danger',  text: 'text-danger' },
  caution: { medallion: 'bg-caution-surface text-caution', accent: 'bg-caution', text: 'text-caution' },
  trust:   { medallion: 'bg-trust-surface text-trust',     accent: 'bg-trust',   text: 'text-trust' },
  info:    { medallion: 'bg-info-surface text-info',       accent: 'bg-info',    text: 'text-info' },
  brand:   { medallion: 'bg-brand-muted text-brand',       accent: 'bg-brand',   text: 'text-brand' },
};

const VARIANT_TONE: Partial<Record<BadgeVariant, Tone>> = {
  success: 'trust',
  warning: 'caution',
  info:    'info',
  danger:  'danger',
  brand:   'brand',
};

interface Notice {
  key:      string;
  tone:     Tone;
  icon:     React.ElementType;
  title:    string;
  message:  React.ReactNode;
  extra?:   React.ReactNode;
  actions?: React.ReactNode;
}

function deriveEta(booking: any, s: Dictionary['bookingDetail'], now: number): string | null {
  if (!booking) return null;
  if (booking.status === 'COMPLETED' || booking.status === 'CANCELED') return null;
  if (booking.completionRequestedAt) return null;
  if (booking.status === 'IN_PROGRESS') return s.enRoute;
  const diffMs = new Date(booking.scheduledAt).getTime() - now;
  if (diffMs <= 0) return s.arrivingSoon;
  const diffH = Math.floor(diffMs / HOUR);
  const diffM = Math.floor((diffMs % HOUR) / 60_000);
  if (diffH > 24) {
    return `${s.inPrefix} ${Math.floor(diffH / 24)} ${Math.floor(diffH / 24) > 1 ? s.days : s.day}`;
  }
  if (diffH > 0) return `${s.inPrefix} ~${diffH}${s.hoursShort} ${diffM}${s.minutesShort}`;
  return `${s.inPrefix} ~${diffM} ${s.minutesLong}`;
}

/** PATCH /api/bookings and /api/payments/* responses: { message, warning? } | { error, code }. */
async function readJson(res: Response): Promise<any> {
  return res.json().catch(() => ({}));
}

export default function BookingPage() {
  const { id } = useParams<{ id: string }>();
  const router = useRouter();
  const t = useTranslation();
  const L = t.lifecycle;
  const { locale } = useLocale();
  const dateLocale = locale === 'lt' ? 'lt-LT' : 'en-GB';
  const { toast } = useToast();

  const BOOKING_STEPS = [
    t.bookingDetail.stepScheduled,
    t.bookingDetail.stepInProgress,
    t.bookingDetail.stepCompleted,
  ];
  const [booking, setBooking] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState<string | null>(null);
  const [review, setReview] = useState({ rating: 0, comment: '' });
  const [showChat, setShowChat] = useState(false);
  const [modal, setModal] = useState<'cancel' | 'noshow' | null>(null);
  const [reportOpen, setReportOpen] = useState(false);
  const [reportReason, setReportReason] = useState('');
  const [reportText, setReportText] = useState('');
  const [evidence, setEvidence] = useState<UploadItem[]>([]);
  const [supportOpen, setSupportOpen] = useState(false);
  const [supportText, setSupportText] = useState('');
  // Wall clock for time-gated actions (no-show after +30 min, free-cancel
  // window). Re-evaluated every minute; it never stands in for server state.
  const [now, setNow] = useState(() => Date.now());
  const payRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const iv = setInterval(() => setNow(Date.now()), 60_000);
    return () => clearInterval(iv);
  }, []);

  const load = useCallback(async () => {
    // Retried on cold-start / 5xx. On a failed refresh we keep whatever is
    // already rendered rather than blanking the booking the user is reading.
    try {
      const d = await fetchJsonWithRetry<any>(`/api/bookings?id=${id}`);
      setBooking(d);
      return d;
    } catch {
      return null;
    } finally {
      setLoading(false);
    }
  }, [id]);

  useEffect(() => { load(); }, [load]);

  /* ── Stripe returns ───────────────────────────────────────────────────────
   * Checkout redirects back with ?payment=success|canceled&kind=hold|final; a
   * "pay now" notification links to ?pay=final. On success we poll the real
   * booking until the webhook has landed (bounded), then strip the params so a
   * refresh doesn't announce it again. */
  const [stripeReturn, setStripeReturn] = useState<{ payment: string; kind: string } | null>(null);
  const [payIntent, setPayIntent] = useState(false);
  const pollAttempts = useRef(0);
  const announced = useRef(false);
  const confirmingShown = useRef(false);

  useEffect(() => {
    const q = new URLSearchParams(window.location.search);
    const payment = q.get('payment');
    if (payment === 'success' || payment === 'canceled') {
      setStripeReturn({ payment, kind: q.get('kind') === 'final' ? 'final' : 'hold' });
    }
    if (q.get('pay') === 'final') setPayIntent(true);
  }, []);

  const clearQuery = useCallback(() => {
    window.history.replaceState(null, '', window.location.pathname);
  }, []);

  const ps: string | null = booking?.payment?.status ?? null;
  const returnSettled = stripeReturn?.kind === 'final'
    ? SETTLED_PAYMENT_STATUSES.includes(ps ?? '')
    : CONFIRMED_PAYMENT_STATUSES.includes(ps ?? '');

  useEffect(() => {
    if (!stripeReturn || !booking || announced.current) return;
    if (stripeReturn.payment === 'canceled') {
      announced.current = true;
      toast.info(stripeReturn.kind === 'final' ? L.finalCanceledToast : t.bookingDetail.paymentCanceled);
      clearQuery();
      return;
    }
    if (returnSettled) {
      announced.current = true;
      toast.success(stripeReturn.kind === 'final' ? L.finalPaidToast : t.bookingDetail.depositReceived);
      clearQuery();
      return;
    }
    if (!confirmingShown.current) {
      confirmingShown.current = true;
      toast.info(stripeReturn.kind === 'final' ? L.finalConfirmingToast : t.bookingDetail.finalizing);
    }
    if (pollAttempts.current >= 10) {
      announced.current = true;
      toast.info(L.stillConfirming);
      clearQuery();
      return;
    }
    // Poll real server state while Stripe's webhook is in flight.
    const timer = setTimeout(() => { pollAttempts.current += 1; load(); }, 3000);
    return () => clearTimeout(timer);
  }, [stripeReturn, booking, returnSettled, load, toast, t, L, clearQuery]);

  // ?pay=final: land on the payment panel. If the payment is no longer due
  // (already paid elsewhere), say what the real status is instead.
  useEffect(() => {
    if (!payIntent || !booking) return;
    setPayIntent(false);
    if (ps === PS.PAYMENT_FAILED) {
      payRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' });
    } else if (ps && SETTLED_PAYMENT_STATUSES.includes(ps)) {
      toast.success(L.finalPaidToast);
    }
    clearQuery();
  }, [payIntent, booking, ps, toast, L, clearQuery]);

  /* ── Server actions ───────────────────────────────────────────────────── */

  // Success/warning copy comes from the server response (messageCode +
  // messageParams carry the actual amounts and the real Stripe outcome),
  // localised via lib/i18n/server-message.ts; the page then reloads state.
  const announce = (data: any) => {
    const { message, warning } = serverSuccess(t, data);
    if (message) toast.success(message);
    if (warning) toast.error(warning, { duration: 10000 });
  };

  const act = async (action: string, extra: Record<string, unknown> = {}): Promise<boolean> => {
    setBusy(action);
    try {
      const res = await fetch('/api/bookings', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ bookingId: id, action, ...extra }),
      });
      const data = await readJson(res);
      if (!res.ok) {
        toast.error(serverError(t, data, L.actionFailed));
        await load();
        return false;
      }
      announce(data);
      await load();
      return true;
    } catch {
      toast.error(t.common.networkError);
      return false;
    } finally {
      setBusy(null);
    }
  };

  const handleCancel = async () => {
    setBusy('cancel');
    try {
      const res = await fetch('/api/payments/cancel', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ bookingId: id }),
      });
      const data = await readJson(res);
      if (!res.ok) {
        toast.error(serverError(t, data, t.bookingDetail.updateFailed, {
          IN_PROGRESS: t.serverMessages.context.cancelAfterStart,
        }));
      } else announce(data);
      setModal(null);
      await load();
    } catch {
      toast.error(t.common.networkError);
    } finally {
      setBusy(null);
    }
  };

  const startCheckout = async () => {
    setBusy('checkout');
    try {
      const res = await fetch('/api/payments/checkout', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ bookingId: id }),
      });
      const data = await readJson(res);
      if (res.ok && typeof data.url === 'string') {
        window.location.href = data.url;
        return;
      }
      toast.error(serverError(t, data, t.bookingDetail.checkoutFailed));
      await load();
    } catch {
      toast.error(t.common.networkError);
    } finally {
      setBusy(null);
    }
  };

  const submitReport = async () => {
    if (!reportReason) { toast.error(L.reportChooseReason); return; }
    if (!reportText.trim()) return;
    if (isUploading(evidence)) { toast.info(L.uploadWait); return; }
    const payload = { reason: reportReason, description: reportText.trim(), evidenceUrls: uploadedUrls(evidence) };
    let ok = false;
    // While the pro's completion request is pending the customer uses the
    // report_problem action; any other disputable state opens a dispute.
    if (booking?.completionRequestedAt && ACTIVE.includes(booking?.status)) {
      ok = await act('report_problem', payload);
    } else {
      setBusy('dispute');
      try {
        const res = await fetch('/api/disputes', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ bookingId: id, ...payload }),
        });
        const data = await readJson(res);
        if (!res.ok) toast.error(serverError(t, data, L.actionFailed));
        else { announce(data); ok = true; }
        await load();
      } catch {
        toast.error(t.common.networkError);
      } finally {
        setBusy(null);
      }
    }
    if (ok) {
      setReportOpen(false);
      setReportReason('');
      setReportText('');
      setEvidence([]);
    }
  };

  const submitSupport = async () => {
    if (!supportText.trim()) return;
    setBusy('support');
    try {
      const res = await fetch('/api/tickets', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          subject: `Booking issue — ${String(id).slice(0, 8)}`,
          description: supportText.trim(),
          bookingId: id,
        }),
      });
      if (res.ok) {
        setSupportOpen(false);
        setSupportText('');
        toast.success(t.bookingDetail.issueReported);
      } else {
        const d = await readJson(res);
        toast.error(serverError(t, d, t.bookingDetail.issueFailed));
      }
    } catch {
      toast.error(t.common.networkError);
    } finally {
      setBusy(null);
    }
  };

  const submitReview = async () => {
    if (!review.rating) return;
    setBusy('review');
    try {
      const res = await fetch('/api/reviews', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ bookingId: id, rating: review.rating, comment: review.comment }),
      });
      if (!res.ok) {
        // e.g. 409 when a review already exists — show the server's reason.
        const d = await readJson(res);
        toast.error(serverError(t, d, L.reviewFailed));
      }
      await load();
    } catch {
      toast.error(t.common.networkError);
    } finally {
      setBusy(null);
    }
  };

  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-canvas">
        <Loader2 className="w-8 h-8 animate-spin text-ink-dim" />
      </div>
    );
  }

  if (!booking || !booking.id) {
    return (
      <div className="min-h-screen flex flex-col items-center justify-center bg-canvas text-center p-4">
        <p className="text-xl font-bold mb-2">{t.bookingDetail.notFound}</p>
        <Link href="/dashboard" className="text-brand font-bold hover:underline">{t.common.backToDashboard}</Link>
      </div>
    );
  }

  if (showChat) {
    if (!booking.chatThread?.id) {
      return (
        <div className="flex flex-col items-center justify-center min-h-[60vh] px-4 text-center">
          <p className="text-ink-sub text-sm mb-4">{t.bookingDetail.noChat}</p>
          <button onClick={() => setShowChat(false)} className="text-brand font-semibold text-sm">{t.bookingDetail.goBack}</button>
        </div>
      );
    }
    return <ChatPage threadId={booking.chatThread.id} booking={booking} />;
  }

  /* ── Derived state — everything below reads the server's booking row ── */
  const provider = booking.provider;
  const category = booking.quote?.request?.category;
  const status: string = booking.status;
  const stepIdx = STEP_INDEX[status] ?? 0;
  const isCanceled = status === 'CANCELED';
  const isCompleted = status === 'COMPLETED';
  const isActive = ACTIVE.includes(status);
  const payment = booking.payment ?? null;
  const pricing = booking.pricing ?? feeBreakdown(Number(booking.totalAmount) || 0);
  const price: number = pricing.price;
  // What is actually owed/charged is Payment.amount; the fee shown is what sits
  // on top of the price. A PENDING payment is (re)priced on the current terms
  // when checkout starts (lib/booking-lifecycle.ts startCheckout), so it reads
  // from `pricing`. Legacy rows secured under the old deposit flow keep their
  // terms: the deposit was captured (never a hold), what is still due is the
  // amount minus that deposit, and a cancel refunds the deposit. The server
  // decides which rows are legacy (payment.legacyDeposit,
  // lib/booking-lifecycle.ts isLegacyDepositPayment) — no client heuristic.
  const legacyTerms = payment?.legacyDeposit === true;
  const amountDue: number = ps === PS.PENDING || typeof payment?.amount !== 'number' ? pricing.customerTotal : payment.amount;
  const dueNow: number = legacyTerms ? Math.max(0, fromCents(toCents(amountDue) - toCents(payment.depositAmount))) : amountDue;
  const feeShown = Math.max(0, fromCents(toCents(amountDue) - toCents(price)));
  const holdAmt: number = ps === PS.PENDING ? pricing.holdAmount : (payment?.depositAmount ?? booking.depositAmount ?? pricing.holdAmount);
  const refunded: number = payment?.refundedAmount ?? 0;
  const dispute = booking.openDispute ?? null;
  const completionPending = !!booking.completionRequestedAt && isActive;
  const hasProposal = booking.proposedAmount != null && isActive;
  const scheduledMs = new Date(booking.scheduledAt).getTime();
  const canCancel = status === 'SCHEDULED' && !booking.completionRequestedAt;
  const lateCancel = scheduledMs - now < FREE_CANCEL_HOURS * HOUR;
  const canReportNoShow = status === 'SCHEDULED' && !booking.completionRequestedAt
    && now >= scheduledMs + PROVIDER_NO_SHOW_GRACE_MINUTES * 60_000;
  const completedRecently = isCompleted && (!booking.completedAt
    || now - new Date(booking.completedAt).getTime() <= DISPUTE_DAYS * 24 * HOUR);
  // Mirrors the server rules in lib/booking-lifecycle.ts (openDispute /
  // reportProblem); the server remains the authority and its error is shown.
  const canReport = !dispute && (
    (completionPending && ps === PS.DEPOSIT_HELD)
    || (status === 'IN_PROGRESS' && ps === PS.DEPOSIT_HELD)
    || (completedRecently && !!ps && [PS.DEPOSIT_HELD, PS.PAID, PS.PAYMENT_FAILED, PS.PARTIAL_REFUND].includes(ps as any))
    || (isCanceled && !!ps && DISPUTABLE_AFTER_CANCEL.includes(ps))
  );
  // Messaging only unlocks once the booking is confirmed (card hold placed or
  // later). Mirrors the server-side gate in lib/chat-access.ts.
  const chatUnlocked = CONFIRMED_PAYMENT_STATUSES.includes(ps ?? '') || ['IN_PROGRESS', 'COMPLETED'].includes(status);
  const eta = deriveEta(booking, t.bookingDetail, now);
  const quotedPrice: number | undefined = booking.quote?.price;
  const fmtDate = (d: string) => formatVilnius(d, { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }, dateLocale);

  /* ── Notice precedence ─────────────────────────────────────────────────
   * canceled > payment needed > card hold required > open dispute >
   * completion pending > price change > payment under review > completed. */
  const notices: Notice[] = [];

  if (isCanceled) {
    const by: Record<string, string> = {
      [CANCELED_BY.CUSTOMER]: L.canceledByCustomer,
      [CANCELED_BY.PROVIDER]: L.canceledByProvider,
      [CANCELED_BY.ADMIN]: L.canceledByAdmin,
      [CANCELED_BY.CUSTOMER_NO_SHOW]: L.canceledCustomerNoShow,
      [CANCELED_BY.PROVIDER_NO_SHOW]: L.canceledProviderNoShow,
    };
    const outcome =
      ps === PS.RELEASED ? L.outcomeReleased
      : ps === PS.CANCELLATION_FEE ? fill(legacyTerms ? L.outcomeDepositFee : L.outcomeFee, { amount: eur(holdAmt) })
      : ps === PS.REFUNDED && legacyTerms ? L.outcomeDepositRefunded
      : ps === PS.REFUNDED || ps === PS.PARTIAL_REFUND ? L.outcomeRefunded
      : ps === PS.ACTION_REQUIRED ? L.outcomeActionRequired
      : '';
    notices.push({
      key: 'canceled',
      tone: 'danger',
      icon: XCircle,
      title: '',
      message: [by[booking.canceledBy] ?? t.bookingDetail.canceledNotice, outcome].filter(Boolean).join(' '),
    });
  }

  if (ps === PS.PAYMENT_FAILED) {
    notices.push({
      key: 'pay-final',
      tone: 'danger',
      icon: CreditCard,
      title: L.payNeededTitle,
      message: fill(L.payNeededBody, { amount: eur(dueNow) }),
      extra: payment?.failureReason
        ? <p className="text-xs text-ink-dim mt-1.5">{fill(L.payNeededReason, { reason: payment.failureReason })}</p>
        : null,
      actions: (
        <Button onClick={startCheckout} loading={busy === 'checkout'} size="lg" className="w-full sm:w-auto">
          {busy !== 'checkout' && <CreditCard className="w-4 h-4" />}
          {fill(L.payNowBtn, { amount: eur(dueNow) })}
        </Button>
      ),
    });
  }

  if (!isCanceled && ps === PS.PENDING) {
    notices.push({
      key: 'hold',
      tone: 'caution',
      icon: Info,
      title: t.bookingDetail.depositRequiredTitle,
      message: L.holdCopy,
      extra: (
        <dl className="mt-3 space-y-1.5 text-sm bg-surface-alt rounded-input border border-border-dim p-3">
          <div className="flex justify-between gap-3"><dt className="text-ink-sub">{L.breakdownPrice}</dt><dd className="font-semibold">{eur(price)}</dd></div>
          {feeShown > 0 && (
            <div className="flex justify-between gap-3"><dt className="text-ink-sub">{fill(L.breakdownFee, { pct: FEE_PCT })}</dt><dd className="font-semibold">{eur(feeShown)}</dd></div>
          )}
          <div className="flex justify-between gap-3 pt-1.5 border-t border-border-dim"><dt className="text-ink-sub">{L.breakdownTotalDue}</dt><dd className="font-bold">{eur(amountDue)}</dd></div>
          <div className="flex justify-between gap-3"><dt className="font-semibold text-ink">{L.breakdownHold}</dt><dd className="font-bold text-ink">{eur(holdAmt)}</dd></div>
        </dl>
      ),
      actions: (
        <Button onClick={startCheckout} loading={busy === 'checkout'} size="lg" className="w-full sm:w-auto">
          {busy !== 'checkout' && <CreditCard className="w-4 h-4" />}
          {t.bookingDetail.payDepositBtn} · {eur(holdAmt)}
        </Button>
      ),
    });
  }

  if (dispute) {
    notices.push({
      key: 'dispute',
      tone: 'caution',
      icon: Scale,
      title: L.disputeTitle,
      message: L.disputeBody,
      extra: (
        <p className="text-xs text-ink-dim mt-1.5">
          {fill(L.disputeMeta, { date: fmtDate(dispute.createdAt), reason: dispute.reason })}
        </p>
      ),
    });
  }

  if (completionPending) {
    const photos: string[] = Array.isArray(booking.completionPhotos) ? booking.completionPhotos : [];
    notices.push({
      key: 'completion',
      tone: 'brand',
      icon: CheckCircle2,
      title: L.completionTitle,
      message: fill(L.completionBody, { amount: eur(dueNow) }),
      extra: (
        <div className="mt-3">
          <p className="text-xs text-ink-dim">{fill(L.completionMarkedOn, { date: fmtDate(booking.completionRequestedAt) })}</p>
          <p className="text-3xs font-bold text-ink-dim uppercase tracking-widest mt-3 mb-2">{L.completionPhotosTitle}</p>
          {photos.length ? (
            <div className="flex flex-wrap gap-2">
              {photos.map(u => (
                <a key={u} href={u} target="_blank" rel="noreferrer"
                  className="block w-16 h-16 sm:w-20 sm:h-20 rounded-input overflow-hidden border border-border-dim hover:border-brand transition-colors">
                  <img src={u} alt={L.completionPhotosTitle} className="w-full h-full object-cover" />
                </a>
              ))}
            </div>
          ) : (
            <p className="text-xs text-ink-dim">{L.completionNoPhotos}</p>
          )}
          {!dispute && <p className="text-xs text-ink-sub mt-3">{fill(L.confirmChargeNote, { amount: eur(dueNow) })}</p>}
        </div>
      ),
      actions: dispute ? undefined : (
        <>
          <Button onClick={() => act('confirm_completion')} loading={busy === 'confirm_completion'} disabled={!!busy} size="lg" className="flex-1">
            {busy !== 'confirm_completion' && <CheckCircle2 className="w-4 h-4" />}
            {L.confirmBtn}
          </Button>
          <Button variant="secondary" size="lg" onClick={() => setReportOpen(true)} disabled={!!busy}>
            <AlertTriangle className="w-4 h-4" /> {L.reportProblemBtn}
          </Button>
        </>
      ),
    });
  }

  if (hasProposal) {
    const proposed = Number(booking.proposedAmount);
    const proposedTotal = feeBreakdown(proposed).customerTotal;
    notices.push({
      key: 'change',
      tone: 'caution',
      icon: Info,
      title: L.changeTitle,
      message: fill(L.changeBody, { from: eur(price), to: eur(proposed) }),
      extra: (
        <div className="mt-1.5 space-y-1 text-xs text-ink-sub">
          {booking.proposedReason && <p>{fill(L.changeReason, { reason: booking.proposedReason })}</p>}
          <p className="font-semibold text-ink">{fill(L.changeNewTotal, { amount: eur(proposedTotal) })}</p>
          <p className="text-ink-dim">{fill(L.changeDeclineNote, { amount: eur(price) })}</p>
          {dispute && <p className="font-semibold text-caution">{t.serverMessages.context.changeBlockedByDispute}</p>}
        </div>
      ),
      // While a problem report is open the server refuses price changes
      // (409 DISPUTE_OPEN); approving is not offered, declining still is.
      actions: (
        <>
          <Button onClick={() => act('approve_change', { expectedAmount: proposed })} loading={busy === 'approve_change'} disabled={!!busy || !!dispute} size="lg" className="flex-1">
            {busy !== 'approve_change' && <CheckCircle2 className="w-4 h-4" />}
            {fill(L.changeApprove, { amount: eur(proposed) })}
          </Button>
          <Button variant="secondary" size="lg" onClick={() => act('decline_change')} loading={busy === 'decline_change'} disabled={!!busy}>
            {L.changeDecline}
          </Button>
        </>
      ),
    });
  }

  if (!isCanceled && ps === PS.ACTION_REQUIRED) {
    notices.push({ key: 'action-required', tone: 'caution', icon: Info, title: '', message: L.outcomeActionRequired });
  }

  if (isCompleted && ps !== PS.PAYMENT_FAILED && ps !== PS.ACTION_REQUIRED) {
    const paid = !!ps && SETTLED_PAYMENT_STATUSES.includes(ps);
    notices.push({
      key: 'completed',
      tone: 'trust',
      icon: CheckCircle2,
      title: '',
      message: [
        paid ? fill(L.completedPaid, { amount: eur(amountDue) }) : L.completedPending,
        booking.autoConfirmed ? L.completedAuto : '',
      ].filter(Boolean).join(' '),
    });
  }

  // No outstanding notice → a calm hero that just states where the job is.
  const DEFAULT_ICON: Record<string, React.ElementType> = {
    SCHEDULED: Calendar,
    IN_PROGRESS: Timer,
    COMPLETED: CheckCircle2,
    CANCELED: XCircle,
  };
  const DEFAULT_MESSAGE: Record<string, string> = {
    SCHEDULED: t.bookingDetail.heroScheduled,
    IN_PROGRESS: t.bookingDetail.heroInProgress,
    COMPLETED: t.bookingDetail.heroCompleted,
    CANCELED: t.bookingDetail.canceledNotice,
  };

  const hero: Notice = notices[0] ?? {
    key: 'status',
    tone: VARIANT_TONE[statusVariant('booking', status)] ?? 'brand',
    icon: DEFAULT_ICON[status] ?? Calendar,
    title: '',
    message: DEFAULT_MESSAGE[status] ?? '',
  };
  const secondary = notices.slice(1);
  const heroTone = TONE_STYLE[hero.tone];
  const HeroIcon = hero.icon;

  // Mirrors lib/booking-lifecycle.ts cancelBooking: a late customer cancel
  // keeps the hold (or a legacy deposit) as the pro's compensation; otherwise
  // the hold is released, or a legacy deposit refunded.
  const cancelCopy =
    ps === PS.PENDING || !ps ? L.cancelNoHold
    : ps === PS.DEPOSIT_HELD && legacyTerms
      ? fill(lateCancel ? L.cancelLegacyLate : L.cancelLegacyFree, { amount: eur(holdAmt), hours: FREE_CANCEL_HOURS })
    : ps === PS.DEPOSIT_HELD && lateCancel ? fill(L.cancelLate, { amount: eur(holdAmt) })
    : L.cancelFree;

  const settled = !!ps && SETTLED_PAYMENT_STATUSES.includes(ps);
  const showBottomBar = canCancel || canReportNoShow;

  return (
    <CustomerLayout maxWidth="max-w-2xl">
      {/* Back row */}
      <div className="flex items-center gap-2 mb-3">
        <button
          onClick={() => router.back()}
          className="p-2 -ml-2 hover:bg-surface-alt rounded-full transition-colors text-ink-sub hover:text-ink"
          aria-label={t.common.back}
        >
          <ArrowLeft className="w-5 h-5" />
        </button>
        <span className="text-xs text-ink-dim">{t.common.back}</span>
      </div>

      <div className={cn('space-y-5', showBottomBar ? 'pb-24' : 'pb-8')}>
        {/* ── Status hero: one card, one message, one primary action ── */}
        <div ref={payRef} className="relative bg-card rounded-panel border border-border-dim shadow-card overflow-hidden">
          <span className={cn('absolute inset-y-0 left-0 w-1', heroTone.accent)} aria-hidden="true" />
          <div className="p-5 sm:p-6 pl-6 sm:pl-7">
            <div className="flex items-start justify-between gap-3">
              <div className="min-w-0">
                <h1 className="text-lg sm:text-xl font-bold tracking-tight text-ink truncate">
                  {category?.name ?? t.bookingDetail.bookingFallback}
                </h1>
                <p className="text-2xs text-ink-dim font-medium mt-0.5">ID: {booking.id.slice(0, 8)}…</p>
              </div>
              <DomainStatusBadge kind="booking" status={status} dict={t} className="shrink-0" />
            </div>

            <div className="flex items-start gap-3 mt-4">
              <div className={cn('w-10 h-10 rounded-card flex items-center justify-center shrink-0', heroTone.medallion)}>
                <HeroIcon className="w-5 h-5" />
              </div>
              <div className="flex-1 min-w-0">
                {hero.title && <p className="font-bold text-sm text-ink">{hero.title}</p>}
                {hero.message && (
                  <p className="text-sm text-ink-sub leading-relaxed mt-0.5">{hero.message}</p>
                )}
                {!hero.title && !hero.message && eta && (
                  <p className="text-sm text-ink-sub leading-relaxed">{eta}</p>
                )}
                {hero.extra}
              </div>
            </div>

            {hero.actions && (
              <div className="flex flex-col sm:flex-row gap-3 mt-4">{hero.actions}</div>
            )}
          </div>
        </div>

        {/* ── Secondary notices: quiet stacked list, no color slabs ── */}
        {secondary.length > 0 && (
          <div className="bg-card rounded-card border border-border-dim p-4 space-y-4">
            {secondary.map(n => {
              const NoticeIcon = n.icon;
              return (
                <div key={n.key}>
                  <div className="flex items-start gap-2.5">
                    <NoticeIcon className={cn('w-4 h-4 shrink-0 mt-0.5', TONE_STYLE[n.tone].text)} />
                    <div className="min-w-0 flex-1">
                      <p className="text-sm text-ink-sub leading-relaxed">
                        {n.title && <span className="font-semibold text-ink">{n.title}</span>}
                        {n.title && n.message ? ' — ' : null}
                        {n.message}
                      </p>
                      {n.extra}
                    </div>
                  </div>
                  {n.actions && <div className="flex flex-col sm:flex-row gap-2 mt-3 pl-6">{n.actions}</div>}
                </div>
              );
            })}
          </div>
        )}

        {/* ── Report a problem / open a dispute ── */}
        {reportOpen && canReport && (
          <div className="bg-card rounded-panel border border-border-dim p-5 sm:p-6 shadow-card">
            <p className="font-bold mb-1 flex items-center gap-2">
              <AlertTriangle className="w-5 h-5 text-caution" /> {L.reportTitle}
            </p>
            <p className="text-xs text-ink-dim mb-4 leading-relaxed">{L.reportIntro}</p>
            <div className="space-y-4">
              <Select
                label={L.reportReasonLabel}
                value={reportReason}
                onChange={e => setReportReason(e.target.value)}
              >
                <option value="" disabled>—</option>
                {PROBLEM_REASONS.map(r => <option key={r.value} value={r.value}>{L[r.key]}</option>)}
              </Select>
              <Textarea
                label={L.reportDescLabel}
                value={reportText}
                onChange={e => setReportText(e.target.value)}
                rows={4}
                placeholder={L.reportDescPlaceholder}
              />
              <div>
                <p className="text-sm font-semibold text-ink mb-2">{L.evidenceLabel}</p>
                <UploadList items={evidence} setItems={setEvidence} />
              </div>
              <div className="flex gap-3">
                <Button variant="secondary" size="lg" className="flex-1" onClick={() => setReportOpen(false)} disabled={!!busy}>
                  {t.common.cancel}
                </Button>
                <Button
                  variant="danger"
                  size="lg"
                  className="flex-1"
                  onClick={submitReport}
                  disabled={!reportReason || !reportText.trim() || isUploading(evidence)}
                  loading={busy === 'report_problem' || busy === 'dispute'}
                >
                  {L.reportSubmit}
                </Button>
              </div>
            </div>
          </div>
        )}

        {/* Status timeline */}
        {!isCanceled && (
          <div className="bg-card rounded-panel border border-border-dim p-6 shadow-card">
            <p className="text-xs font-bold text-ink-dim uppercase tracking-widest mb-4">{t.bookingDetail.jobProgress}</p>
            <div className="flex items-center mb-4">
              {BOOKING_STEPS.map((s, i) => (
                <React.Fragment key={s}>
                  <div className="flex flex-col items-center">
                    <div className={`w-8 h-8 rounded-full flex items-center justify-center ${
                      i <= stepIdx ? 'bg-brand text-white' : 'bg-surface-alt text-ink-dim'
                    }`}>
                      {i < stepIdx ? <CheckCircle2 className="w-4 h-4" /> : <span className="text-xs font-bold">{i + 1}</span>}
                    </div>
                    <span className={`text-2xs font-bold mt-1 ${i === stepIdx ? 'text-ink' : 'text-ink-dim'}`}>{s}</span>
                  </div>
                  {i < BOOKING_STEPS.length - 1 && (
                    <div className={`flex-1 h-0.5 mb-4 ${i < stepIdx ? 'bg-brand' : 'bg-surface-alt'}`} />
                  )}
                </React.Fragment>
              ))}
            </div>
            {eta && (
              <div className="flex items-center gap-3 px-4 py-3 bg-info-surface rounded-card border border-info-edge">
                <Timer className="w-5 h-5 text-info shrink-0" />
                <div>
                  <p className="text-sm font-bold text-info">{t.bookingDetail.providerEta}</p>
                  <p className="text-xs text-info">{eta}</p>
                </div>
              </div>
            )}
          </div>
        )}

        {/* Provider card */}
        <div className="bg-card rounded-panel border border-border-dim p-6 shadow-card">
          <p className="text-xs font-bold text-ink-dim uppercase tracking-widest mb-4">{t.bookingDetail.yourPro}</p>
          <div className="flex items-start gap-4 mb-4">
            <Avatar
              src={provider?.user?.image}
              name={provider?.user?.name ?? ''}
              size="lg"
              shape="square"
            />
            <div className="flex-1 min-w-0">
              <div className="flex items-center gap-2 mb-0.5 flex-wrap">
                <span className="font-bold text-lg">{provider?.user?.name}</span>
                {provider?.isVerified && (
                  <StatusBadge variant="success" label={t.common.verified} />
                )}
              </div>
              <div className="flex items-center gap-3 text-xs text-ink-dim">
                {typeof provider?.ratingAvg === 'number' && (
                  <span className="flex items-center gap-1">
                    <Star className="w-3 h-3 text-brand fill-current" />
                    <span className="font-bold text-ink">{provider.ratingAvg.toFixed(1)}</span>
                  </span>
                )}
                <span>{provider?.completedJobs ?? 0} {t.meetPros.jobs}</span>
                {provider?.responseTime && (
                  <span className="flex items-center gap-1"><Clock className="w-3 h-3" />{provider.responseTime}</span>
                )}
              </div>
            </div>
          </div>
          <div className="flex gap-2">
            <Button
              variant="secondary"
              size="lg"
              className="flex-1"
              onClick={() => {
                if (provider?.phone) {
                  window.location.href = `tel:${provider.phone}`;
                } else {
                  toast.info(t.bookingDetail.noPhoneShared);
                }
              }}
            >
              <Phone className="w-4 h-4" /> {t.bookingDetail.call}
            </Button>
            {chatUnlocked && (
              <Button size="lg" className="flex-1" onClick={() => setShowChat(true)}>
                <MessageSquare className="w-4 h-4" /> {t.bookingDetail.message}
              </Button>
            )}
            <Link
              href={`/providers/${provider?.id}`}
              className={buttonVariants({ variant: 'secondary', size: 'lg' })}
            >
              {t.common.profile}
            </Link>
          </div>
        </div>

        {/* Booking details */}
        <div className="bg-card rounded-panel border border-border-dim p-6 shadow-card">
          <p className="text-xs font-bold text-ink-dim uppercase tracking-widest mb-4">{t.bookingDetail.bookingDetails}</p>
          <div className="space-y-3 text-sm">
            <div className="flex items-center justify-between">
              <span className="flex items-center gap-2 text-ink-sub"><Calendar className="w-4 h-4" /> {t.common.date}</span>
              <span className="font-semibold">{formatVilnius(booking.scheduledAt, { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' }, dateLocale)}</span>
            </div>
            <div className="flex items-center justify-between">
              <span className="flex items-center gap-2 text-ink-sub"><Clock className="w-4 h-4" /> {t.common.time}</span>
              <span className="font-semibold">{formatVilnius(booking.scheduledAt, { hour: '2-digit', minute: '2-digit' }, dateLocale)}</span>
            </div>
            {booking.quote?.request?.address && (
              <div className="flex items-start justify-between">
                <span className="flex items-center gap-2 text-ink-sub"><MapPin className="w-4 h-4 shrink-0" /> {t.common.address}</span>
                <span className="font-semibold text-right max-w-[60%]">{booking.quote.request.address}</span>
              </div>
            )}
          </div>
        </div>

        {/* Payment — every figure is read from the booking/payment row */}
        <div className="bg-card rounded-panel border border-border-dim p-6 shadow-card">
          <div className="flex items-center justify-between gap-3 mb-4">
            <p className="text-xs font-bold text-ink-dim uppercase tracking-widest">{t.bookingDetail.paymentTitle}</p>
            {ps && <DomainStatusBadge kind="payment" status={ps} dict={t} />}
          </div>
          <dl className="space-y-2 text-sm mb-4">
            {typeof quotedPrice === 'number' && toCents(quotedPrice) !== toCents(price) && (
              <div className="flex justify-between text-ink-dim">
                <dt>{t.bookingDetail.originalQuote}</dt>
                <dd className="line-through">{eur(quotedPrice)}</dd>
              </div>
            )}
            <div className="flex justify-between">
              <dt className="text-ink-sub">{L.breakdownPrice}</dt>
              <dd className="font-semibold">{eur(price)}</dd>
            </div>
            {!isCanceled && feeShown > 0 && (
              <div className="flex justify-between">
                <dt className="text-ink-sub">{fill(L.breakdownFee, { pct: FEE_PCT })}</dt>
                <dd className="font-semibold">{eur(feeShown)}</dd>
              </div>
            )}
            {/* Legacy deposit rows (not yet settled) show price − deposit = remaining below instead. */}
            {!isCanceled && !(legacyTerms && !settled) && (
              <div className="flex justify-between pt-2 border-t border-border-dim">
                <dt className="font-bold">{settled ? L.breakdownTotalCharged : ps === PS.PAYMENT_FAILED ? L.breakdownTotalOwed : L.breakdownTotalDue}</dt>
                <dd className="font-bold text-lg">{eur(ps === PS.PAYMENT_FAILED ? dueNow : amountDue)}</dd>
              </div>
            )}
            {isCanceled && ps === PS.CANCELLATION_FEE && (
              <div className="flex justify-between pt-2 border-t border-border-dim">
                <dt className="font-bold">{L.breakdownFeeCharged}</dt>
                <dd className="font-bold">{eur(holdAmt)}</dd>
              </div>
            )}
            {(ps === PS.PENDING || (ps === PS.DEPOSIT_HELD && !legacyTerms)) && !isCanceled && (
              <div className="flex justify-between">
                <dt className="text-ink-sub">{L.breakdownHold}</dt>
                <dd className="font-semibold">{eur(holdAmt)}</dd>
              </div>
            )}
            {legacyTerms && !isCanceled && !settled && (
              <>
                <div className="flex justify-between">
                  <dt className="text-ink-sub">{L.breakdownDepositPaid}</dt>
                  <dd className="font-semibold">−{eur(holdAmt)}</dd>
                </div>
                <div className="flex justify-between pt-2 border-t border-border-dim">
                  <dt className="font-bold">{ps === PS.PAYMENT_FAILED ? L.breakdownTotalOwed : L.breakdownRemaining}</dt>
                  <dd className="font-bold text-lg">{eur(dueNow)}</dd>
                </div>
              </>
            )}
            {refunded > 0 && (
              <div className="flex justify-between text-trust">
                <dt>{L.breakdownRefunded}</dt>
                <dd className="font-semibold">−{eur(refunded)}</dd>
              </div>
            )}
          </dl>
          {ps === PS.DEPOSIT_HELD && !legacyTerms && !isCompleted && (
            <p className="text-xs text-ink-sub leading-relaxed mb-2">{fill(L.holdActiveNote, { amount: eur(holdAmt) })}</p>
          )}
          {legacyTerms && !isCanceled && !settled && (
            <p className="text-xs text-ink-sub leading-relaxed mb-2">{fill(L.legacyDepositNote, { amount: eur(holdAmt) })}</p>
          )}
          {isCanceled && ps === PS.RELEASED && (
            <p className="text-xs text-ink-sub leading-relaxed mb-2">{L.outcomeReleased}</p>
          )}
          <p className="text-2xs text-ink-dim leading-relaxed">{L.processorNote}</p>
          {!isCanceled && !isCompleted && (
            <div className="mt-4 p-3 bg-surface-alt rounded-input border border-border-dim text-xs text-ink-sub leading-relaxed">
              <span className="font-bold text-ink-sub">{t.bookingDetail.cancellationPolicyLabel} </span>
              {t.bookingDetail.cancellationPolicyText}
            </div>
          )}
        </div>

        {/* Review section */}
        {isCompleted && (
          <div className="bg-card rounded-panel border border-border-dim p-6 shadow-card">
            <p className="text-xs font-bold text-ink-dim uppercase tracking-widest mb-4">{t.bookingDetail.rateExperience}</p>
            {booking.review ? (
              <div className="flex flex-col items-center py-4 text-center">
                <CheckCircle2 className="w-10 h-10 text-trust mb-2" />
                <p className="font-bold">{t.bookingDetail.reviewSubmittedTitle}</p>
                <p className="text-sm text-ink-dim mt-1">{t.bookingDetail.thanksFeedback}</p>
                <div className="flex items-center gap-1 mt-3">
                  {[1, 2, 3, 4, 5].map(i => (
                    <Star key={i} className={`w-5 h-5 ${i <= booking.review.rating ? 'text-brand fill-current' : 'text-ink-dim'}`} />
                  ))}
                </div>
              </div>
            ) : (
              <div className="space-y-4">
                <div className="flex justify-center gap-2">
                  {[1, 2, 3, 4, 5].map(i => (
                    <button
                      key={i}
                      onClick={() => setReview(r => ({ ...r, rating: i }))}
                      className="transition-transform hover:scale-110"
                      aria-label={`${i}`}
                    >
                      <Star className={`w-8 h-8 transition-colors ${i <= review.rating ? 'text-brand fill-current' : 'text-ink-dim hover:text-brand/50'}`} />
                    </button>
                  ))}
                </div>
                <Textarea
                  value={review.comment}
                  onChange={e => setReview(r => ({ ...r, comment: e.target.value }))}
                  rows={3}
                  placeholder={t.bookingDetail.reviewPlaceholder}
                />
                <Button
                  onClick={submitReview}
                  disabled={!review.rating}
                  loading={busy === 'review'}
                  size="lg"
                  className="w-full"
                >
                  {busy !== 'review' && <Star className="w-4 h-4" />}
                  {t.bookingDetail.submitReview}
                </Button>
              </div>
            )}
          </div>
        )}

        {/* Report a problem (formal dispute) — outside the completion panel */}
        {canReport && !reportOpen && !completionPending && (
          <div className="bg-card rounded-panel border border-border-dim p-6 shadow-card flex items-center justify-between gap-3">
            <div className="flex items-center gap-3 min-w-0">
              <Scale className="w-5 h-5 text-ink-dim shrink-0" />
              <div className="min-w-0">
                <p className="font-bold text-sm">{L.reportProblemBtn}</p>
                <p className="text-xs text-ink-dim">{L.reportIntro}</p>
              </div>
            </div>
            <Button variant="ghost" size="sm" onClick={() => setReportOpen(true)}>
              {L.reportProblemBtn} <ChevronRight className="w-4 h-4" />
            </Button>
          </div>
        )}

        {/* General support ticket */}
        <div className="bg-card rounded-panel border border-border-dim p-6 shadow-card">
          {supportOpen ? (
            <div>
              <p className="font-bold mb-3 flex items-center gap-2">
                <LifeBuoy className="w-5 h-5 text-ink-dim" /> {t.bookingDetail.needHelp}
              </p>
              <Textarea
                value={supportText}
                onChange={e => setSupportText(e.target.value)}
                rows={3}
                placeholder={t.bookingDetail.issuePlaceholder}
                wrapperClassName="mb-3"
              />
              <div className="flex gap-3">
                <Button variant="secondary" size="lg" className="flex-1" onClick={() => { setSupportOpen(false); setSupportText(''); }}>
                  {t.common.cancel}
                </Button>
                <Button size="lg" className="flex-1" onClick={submitSupport} disabled={!supportText.trim()} loading={busy === 'support'}>
                  {t.bookingDetail.submitReport}
                </Button>
              </div>
            </div>
          ) : (
            <div className="flex items-center justify-between gap-3">
              <div className="flex items-center gap-3 min-w-0">
                <LifeBuoy className="w-5 h-5 text-ink-dim shrink-0" />
                <div className="min-w-0">
                  <p className="font-bold text-sm">{t.bookingDetail.needHelp}</p>
                  <p className="text-xs text-ink-dim">{t.bookingDetail.contactSupport}</p>
                </div>
              </div>
              <Button variant="ghost" size="sm" onClick={() => setSupportOpen(true)}>
                {t.bookingDetail.contact} <ChevronRight className="w-4 h-4" />
              </Button>
            </div>
          )}
        </div>
      </div>

      {/* Cancel confirm modal — copy follows the real policy for this booking */}
      <Modal
        open={modal === 'cancel'}
        onClose={() => setModal(null)}
        title={t.bookingDetail.cancelTitle}
        description={cancelCopy}
        size="sm"
        footer={
          <ModalFooter>
            <Button variant="secondary" size="lg" className="flex-1" onClick={() => setModal(null)}>
              {t.bookingDetail.keepBooking}
            </Button>
            <Button variant="danger" size="lg" className="flex-1" onClick={handleCancel} loading={busy === 'cancel'}>
              {t.bookingDetail.yesCancel}
            </Button>
          </ModalFooter>
        }
      />

      {/* Provider no-show confirm modal */}
      <Modal
        open={modal === 'noshow'}
        onClose={() => setModal(null)}
        title={L.proNoShowTitle}
        description={legacyTerms && ps === PS.DEPOSIT_HELD ? L.proNoShowLegacyDesc : L.proNoShowDesc}
        size="sm"
        footer={
          <ModalFooter>
            <Button variant="secondary" size="lg" className="flex-1" onClick={() => setModal(null)}>
              {t.bookingDetail.keepBooking}
            </Button>
            <Button
              variant="danger"
              size="lg"
              className="flex-1"
              loading={busy === 'report_no_show'}
              onClick={async () => { await act('report_no_show'); setModal(null); }}
            >
              {L.proNoShowConfirm}
            </Button>
          </ModalFooter>
        }
      />

      {/* Bottom action bar — cancel while SCHEDULED; "pro didn't show up"
          only from 30 min after the scheduled time (server enforces both). */}
      {showBottomBar && (
        <div className="fixed bottom-0 left-0 right-0 bg-card border-t border-border-dim p-4 z-30">
          <div className="max-w-2xl mx-auto flex gap-3">
            {canCancel && (
              <Button variant="secondary" size="lg" className="flex-1" onClick={() => setModal('cancel')} disabled={!!busy}>
                {t.common.cancel}
              </Button>
            )}
            {canReportNoShow && (
              <Button variant="danger" size="lg" className="flex-1" onClick={() => setModal('noshow')} disabled={!!busy}>
                <UserX className="w-4 h-4" /> {L.proNoShowBtn}
              </Button>
            )}
          </div>
        </div>
      )}
    </CustomerLayout>
  );
}
