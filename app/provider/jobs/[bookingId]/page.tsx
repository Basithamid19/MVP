'use client';

import React, { useState, useEffect, useCallback, useRef } from 'react';
import { useParams } from 'next/navigation';
import Link from 'next/link';
import {
  ArrowLeft, MapPin, Phone, MessageSquare, CheckCircle2, Check,
  Camera, Loader2, Navigation, Clock, AlertTriangle, ChevronRight,
  Hourglass, Scale, XCircle, UserX, Pencil,
} from 'lucide-react';
import ChatPage from '@/components/shared/chat-view';
import { UploadList, uploadedUrls, isUploading, type UploadItem } from '@/components/shared/upload-list';
import {
  Alert, Avatar, Button, buttonVariants, Card,
  DomainStatusBadge, Input, Modal, ModalFooter, StatusBadge, Textarea, useToast,
} from '@/components/ui';
import { formatVilnius } from '@/lib/time';
import { feeBreakdown, providerNet } from '@/lib/fees';
import {
  CANCELED_BY, COMPLETION_WINDOW_HOURS, CONFIRMED_PAYMENT_STATUSES, PAYMENT_STATUS as PS,
} from '@/lib/payment-status';
import { useTranslation, useLocale } from '@/lib/i18n';
import { fill } from '@/lib/i18n/format';
import { serverError, serverSuccess } from '@/lib/i18n/server-message';
import { cn } from '@/lib/utils';

const ACTIVE = ['SCHEDULED', 'IN_PROGRESS'];
const HOUR = 3600_000;
/** The auto-confirm cron runs once a day, so confirmation lands at most a day
 *  after the 48h window closes — the "latest" date shown to the pro. */
const AUTO_CONFIRM_LATEST_HOURS = COMPLETION_WINDOW_HOURS + 24;

// Dictionary keys only — stable length for the localStorage-persisted state;
// labels are looked up through `t.jobDetail` at render time.
const CHECKLIST_KEYS = [
  'checkConfirmAddress',
  'checkInspectScope',
  'checkBeforePhotos',
  'checkCompleteJob',
  'checkCleanUp',
  'checkAfterPhotos',
  'checkConfirmCompletion',
] as const;

const eur = (n: number | null | undefined) => `€${(Number(n) || 0).toFixed(2)}`;

type ModalKind = 'done' | 'propose' | 'noshow' | 'cancel' | null;

export default function ProviderJobDetailPage() {
  const { bookingId } = useParams<{ bookingId: string }>();
  const t = useTranslation();
  const L = t.lifecycle;
  const { locale } = useLocale();
  const dateLocale = locale === 'lt' ? 'lt-LT' : 'en-GB';
  const { toast } = useToast();
  const [booking, setBooking] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState<string | null>(null);
  const [showChat, setShowChat] = useState(false);
  const [modal, setModal] = useState<ModalKind>(null);
  const [checklist, setChecklist] = useState<boolean[]>(CHECKLIST_KEYS.map(() => false));
  const [photos, setPhotos] = useState<UploadItem[]>([]);
  const [proposeAmount, setProposeAmount] = useState('');
  const [proposeReason, setProposeReason] = useState('');
  const [now, setNow] = useState(() => Date.now());

  useEffect(() => {
    const iv = setInterval(() => setNow(Date.now()), 60_000);
    return () => clearInterval(iv);
  }, []);

  // The checklist is a personal aid kept on this device. Photos are uploaded
  // to the server as soon as they are picked (POST /api/uploads); only their
  // URLs are remembered here until the pro marks the job as done, when they
  // are sent with request_completion and become part of the booking.
  const hydratedRef = useRef(false);
  useEffect(() => {
    try {
      const savedChecklist = JSON.parse(localStorage.getItem(`aladdin_job_checklist_${bookingId}`) ?? 'null');
      if (Array.isArray(savedChecklist) && savedChecklist.length === CHECKLIST_KEYS.length) {
        setChecklist(savedChecklist.map(Boolean));
      }
      const savedPhotos = JSON.parse(localStorage.getItem(`aladdin_job_photos_${bookingId}`) ?? 'null');
      if (Array.isArray(savedPhotos)) {
        setPhotos(
          savedPhotos
            .map((p: any, i: number) => {
              const url = typeof p?.url === 'string' ? p.url : typeof p?.preview === 'string' ? p.preview : null;
              return url && /^https?:\/\//.test(url)
                ? { uid: `s${i}`, name: String(p?.name ?? p?.label ?? 'photo'), isImage: true, status: 'done' as const, url }
                : null;
            })
            .filter(Boolean) as UploadItem[],
        );
      }
    } catch {}
    hydratedRef.current = true;
  }, [bookingId]);

  useEffect(() => {
    if (!hydratedRef.current) return;
    try { localStorage.setItem(`aladdin_job_checklist_${bookingId}`, JSON.stringify(checklist)); } catch {}
  }, [checklist, bookingId]);

  useEffect(() => {
    if (!hydratedRef.current) return;
    const done = photos.filter(p => p.status === 'done' && p.url).map(p => ({ url: p.url, name: p.name }));
    try { localStorage.setItem(`aladdin_job_photos_${bookingId}`, JSON.stringify(done)); } catch {}
  }, [photos, bookingId]);

  const load = useCallback(async () => {
    try {
      const res = await fetch(`/api/bookings?id=${bookingId}`);
      const d = await res.json().catch(() => null);
      // A 403/500 body is not a booking — keep the previous render instead.
      if (res.ok && d?.id) setBooking(d);
    } catch {
      // network blip: keep what is rendered
    } finally {
      setLoading(false);
    }
  }, [bookingId]);

  useEffect(() => { load(); }, [load]);

  // Server copy is localised from messageCode / warningCode (English fallback).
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
        body: JSON.stringify({ bookingId, action, ...extra }),
      });
      const data = await res.json().catch(() => ({} as any));
      if (!res.ok) {
        // e.g. 409 COMPLETION_TOO_EARLY if the clock here is behind the server's.
        toast.error(serverError(t, data, t.jobDetail.updateFailed));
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

  const cancelJob = async () => {
    setBusy('cancel');
    try {
      const res = await fetch('/api/payments/cancel', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ bookingId }),
      });
      const data = await res.json().catch(() => ({} as any));
      if (!res.ok) {
        toast.error(serverError(t, data, t.jobDetail.updateFailed, {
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

  const markDone = async () => {
    if (isUploading(photos)) { toast.info(L.uploadWait); return; }
    const ok = await act('request_completion', { photos: uploadedUrls(photos) });
    // A refusal (e.g. COMPLETION_TOO_EARLY) closes the dialog too: the toast
    // says why and the action bar shows the reason; the photos stay.
    if (!ok) setModal(null);
    if (ok) {
      setModal(null);
      // The photos now live on the booking (completionPhotos); drop the local copy.
      setPhotos([]);
      try { localStorage.removeItem(`aladdin_job_photos_${bookingId}`); } catch {}
    }
  };

  const sendProposal = async () => {
    const amount = parseFloat(proposeAmount.replace(',', '.'));
    if (!Number.isFinite(amount) || amount <= 0 || !proposeReason.trim()) return;
    const ok = await act('propose_change', { amount, reason: proposeReason.trim() });
    if (ok) {
      setModal(null);
      setProposeAmount('');
      setProposeReason('');
    }
  };

  const setUpPayouts = async () => {
    setBusy('stripe');
    try {
      const res = await fetch('/api/provider/stripe-connect', { method: 'POST' });
      const data = await res.json().catch(() => ({} as any));
      if (res.ok && data.url) { window.location.href = data.url; return; }
      toast.error(data.error ?? t.earningsPage.setupFailed);
    } catch {
      toast.error(t.common.networkError);
    } finally {
      setBusy(null);
    }
  };

  if (loading) return <div className="flex items-center justify-center min-h-[60vh]"><Loader2 className="w-8 h-8 animate-spin text-ink-dim" /></div>;
  if (!booking) return <div className="p-8 text-center"><p className="text-ink-dim">{t.jobDetail.notFound}</p></div>;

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

  /* ── Derived state — all from the server's booking row ── */
  const customer = booking.customer;
  const status: string = booking.status;
  const ps: string | null = booking.payment?.status ?? null;
  const isCanceled = status === 'CANCELED';
  const isCompleted = status === 'COMPLETED';
  const isActive = ACTIVE.includes(status);
  const secured = ps === PS.DEPOSIT_HELD;
  // Old automatic-capture deposit (server flag): money already captured, so
  // cancel refunds it and a no-show keeps it — never a "hold".
  const legacyTerms = booking.payment?.legacyDeposit === true;
  // The customer's phone/profile address arrive only once the booking is
  // secured (GET /api/bookings redacts them to null before that).
  const contactShared = CONFIRMED_PAYMENT_STATUSES.includes(ps ?? '');
  const completionPending = !!booking.completionRequestedAt && isActive;
  const hasProposal = booking.proposedAmount != null && isActive;
  const dispute = booking.openDispute ?? null;
  const scheduledMs = new Date(booking.scheduledAt).getTime();
  const price = Number(booking.totalAmount) || 0;
  const holdAmt: number = booking.payment?.depositAmount ?? booking.depositAmount ?? feeBreakdown(price).holdAmount;
  const canEditJob = isActive && !booking.completionRequestedAt && secured;
  // Price changes are blocked server-side (409 DISPUTE_OPEN) while a problem
  // report is open, so the action isn't offered then.
  const canPropose = canEditJob && !hasProposal && !dispute;
  const canNoShow = canEditJob && now >= scheduledMs;
  const canCancel = status === 'SCHEDULED' && !booking.completionRequestedAt;
  // Messaging only unlocks once the booking is confirmed (card hold placed).
  // Mirrors the server-side gate in lib/chat-access.ts.
  const chatUnlocked = CONFIRMED_PAYMENT_STATUSES.includes(ps ?? '') || ['IN_PROGRESS', 'COMPLETED'].includes(status);
  const address = booking.quote?.request?.address;
  const mapsUrl = address ? `https://maps.google.com/?q=${encodeURIComponent(address)}` : '#';
  const completedTasks = checklist.filter(Boolean).length;
  const allDone = completedTasks === CHECKLIST_KEYS.length;
  const fmtDate = (d: string | number) => formatVilnius(new Date(d), { weekday: 'short', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }, dateLocale);

  // Primary action: SCHEDULED → start; IN_PROGRESS → mark as done. Both need a
  // placed card hold (server returns 409 otherwise).
  const primary =
    !isActive || completionPending ? null
    : status === 'SCHEDULED'
      ? { label: t.jobDetail.startJob, onClick: () => act('start'), busyKey: 'start' }
      : { label: L.markDoneBtn, onClick: () => setModal('done'), busyKey: 'request_completion' };
  // "Mark job as done" only once the scheduled time has passed — the server
  // refuses earlier with 409 COMPLETION_TOO_EARLY; `now` ticks every minute.
  const tooEarlyToFinish = status === 'IN_PROGRESS' && now < scheduledMs;
  const primaryBlockedReason =
    !secured ? t.jobDetail.awaitingDeposit
    : hasProposal && status === 'IN_PROGRESS' ? L.proposalBlocksDone
    : tooEarlyToFinish ? fill(L.markDoneTooEarly, { date: fmtDate(booking.scheduledAt) })
    : null;
  const hasActionBar = !!primary;

  const canceledBy: Record<string, string> = {
    [CANCELED_BY.CUSTOMER]: L.canceledByCustomer,
    [CANCELED_BY.PROVIDER]: L.canceledByProvider,
    [CANCELED_BY.ADMIN]: L.canceledByAdmin,
    [CANCELED_BY.CUSTOMER_NO_SHOW]: L.canceledCustomerNoShow,
    [CANCELED_BY.PROVIDER_NO_SHOW]: L.canceledProviderNoShow,
  };
  const canceledOutcome =
    ps === PS.RELEASED ? L.outcomeReleased
    : ps === PS.CANCELLATION_FEE ? fill(legacyTerms ? L.outcomeDepositFee : L.outcomeFee, { amount: eur(holdAmt) })
    : ps === PS.REFUNDED && legacyTerms ? L.outcomeDepositRefunded
    : ps === PS.REFUNDED || ps === PS.PARTIAL_REFUND ? L.outcomeRefunded
    : ps === PS.ACTION_REQUIRED ? L.outcomeActionRequired
    : '';

  const proposalNum = parseFloat(proposeAmount.replace(',', '.'));
  const proposalValid = Number.isFinite(proposalNum) && proposalNum > 0;

  return (
    <div className={`max-w-2xl mx-auto ${hasActionBar ? 'pb-28 md:pb-32' : ''}`}>

      {/* ── Back ── */}
      <Link
        href="/provider/jobs"
        className="inline-flex items-center gap-2 -ml-1.5 mb-3 px-1.5 py-1 rounded-input text-xs font-medium text-ink-dim hover:text-ink hover:bg-surface-alt transition-colors"
      >
        <ArrowLeft className="w-4 h-4" />
        {t.jobDetail.backToJobs}
      </Link>

      {/* ── Header — booking status leads, payment state follows ── */}
      <div className="flex items-start justify-between gap-3 mb-4 sm:mb-6">
        <div className="min-w-0 flex-1">
          <h1 className="text-lg sm:text-2xl font-bold text-ink tracking-tight truncate">
            {booking.quote?.request?.category?.name ?? t.providerDashboard.jobFallback}
          </h1>
          <p className="text-2xs sm:text-xs text-ink-dim mt-0.5">{t.jobDetail.idLabel} {booking.id.slice(0, 8)}…</p>
        </div>
        <div className="flex flex-col items-end gap-1.5 shrink-0">
          <DomainStatusBadge kind="booking" status={status} dict={t} />
          {ps && <DomainStatusBadge kind="payment" status={ps} dict={t} />}
        </div>
      </div>

      <div className="space-y-3 sm:space-y-5">

        {/* Stripe Connect setup — quiet notice, not a slab */}
        {!booking.provider?.stripeOnboarded && !isCanceled && (
          <Alert
            variant="caution"
            icon={AlertTriangle}
            title={t.jobDetail.stripeTitle}
            action={
              <Button variant="secondary" size="sm" onClick={setUpPayouts} loading={busy === 'stripe'}>
                {t.earningsPage.setUpPayouts}
              </Button>
            }
          >
            {t.earningsPage.payoutSetupDesc}
          </Alert>
        )}

        {/* ── Lifecycle state ── */}
        {isCanceled && (
          <Alert variant="danger" icon={XCircle}>
            {[canceledBy[booking.canceledBy] ?? t.bookingDetail.canceledNotice, canceledOutcome].filter(Boolean).join(' ')}
          </Alert>
        )}

        {dispute && (
          <Alert variant="caution" icon={Scale} title={L.disputeTitle}>
            <p>{L.disputeBody}</p>
            <p className="text-xs mt-1 opacity-80">{fill(L.disputeMeta, { date: fmtDate(dispute.createdAt), reason: dispute.reason })}</p>
          </Alert>
        )}

        {completionPending && (
          <Alert variant="info" icon={Hourglass} title={L.awaitingTitle}>
            <p>
              {fill(L.awaitingBody, {
                date: fmtDate(booking.completionRequestedAt),
                deadline: fmtDate(new Date(booking.completionRequestedAt).getTime() + AUTO_CONFIRM_LATEST_HOURS * HOUR),
              })}
            </p>
            {Array.isArray(booking.completionPhotos) && booking.completionPhotos.length > 0 && (
              <div className="mt-3">
                <p className="text-3xs font-bold uppercase tracking-widest mb-2">{L.awaitingPhotos}</p>
                <div className="flex flex-wrap gap-2">
                  {booking.completionPhotos.map((u: string) => (
                    <a key={u} href={u} target="_blank" rel="noreferrer"
                      className="block w-14 h-14 rounded-input overflow-hidden border border-border-dim hover:border-brand transition-colors">
                      <img src={u} alt={L.awaitingPhotos} className="w-full h-full object-cover" />
                    </a>
                  ))}
                </div>
              </div>
            )}
          </Alert>
        )}

        {hasProposal && (
          <Alert
            variant="caution"
            icon={Pencil}
            title={L.proposalTitle}
            action={
              <Button variant="secondary" size="sm" onClick={() => act('decline_change')} loading={busy === 'decline_change'} disabled={!!busy}>
                {L.proposalWithdraw}
              </Button>
            }
          >
            {fill(L.proposalBody, { to: eur(booking.proposedAmount), from: eur(price), reason: booking.proposedReason ?? '' })}
          </Alert>
        )}

        {isCompleted && booking.autoConfirmed && (
          <Alert variant="trust" icon={CheckCircle2}>{L.completedAuto}</Alert>
        )}

        {/* ── Customer ── */}
        <Card padding="none" className="p-4 sm:p-5">
          <p className="text-3xs font-bold text-ink-dim uppercase tracking-widest mb-3 sm:mb-4">{t.jobDetail.customer}</p>
          <div className="flex items-center gap-3 mb-4">
            <Avatar
              src={customer?.user?.image}
              name={customer?.user?.name ?? ''}
              size="md"
              shape="square"
            />
            <div className="flex-1 min-w-0">
              <p className="font-bold text-ink truncate">{customer?.user?.name}</p>
              {address && (
                <p className="text-xs text-ink-dim flex items-center gap-1 mt-0.5 min-w-0">
                  <MapPin className="w-3 h-3 shrink-0" />
                  <span className="truncate">{address}</span>
                </p>
              )}
              {!contactShared && !isCanceled && (
                <p className="text-xs text-ink-dim flex items-center gap-1 mt-0.5 min-w-0">
                  <Phone className="w-3 h-3 shrink-0" />
                  <span className="truncate">{t.jobDetail.contactAfterSecured}</span>
                </p>
              )}
            </div>
          </div>
          {/* One responsive action row — absent affordances simply don't render */}
          <div className="flex flex-wrap gap-2">
            {chatUnlocked && (
              <Button className="flex-1 min-w-[8rem]" onClick={() => setShowChat(true)}>
                <MessageSquare className="w-4 h-4" /> {t.bookingDetail.message}
              </Button>
            )}
            <Button
              variant="secondary"
              className="flex-1 min-w-[8rem]"
              onClick={() => {
                // phone is null until the booking is secured, or when the
                // customer never added one — never dial or render "null".
                const phone = typeof customer?.phone === 'string' ? customer.phone.trim() : '';
                if (phone) window.location.href = `tel:${phone}`;
                else toast.info(contactShared ? t.jobDetail.noPhone : t.jobDetail.contactAfterSecured);
              }}
            >
              <Phone className="w-4 h-4" /> {t.bookingDetail.call}
            </Button>
            {address && (
              <a
                href={mapsUrl}
                target="_blank"
                rel="noreferrer"
                className={cn(buttonVariants({ variant: 'secondary' }), 'flex-1 min-w-[8rem]')}
              >
                <Navigation className="w-4 h-4" /> {t.jobDetail.navigate}
              </a>
            )}
          </div>
        </Card>

        {/* ── Job details ── */}
        <Card padding="none" className="p-4 sm:p-5">
          <p className="text-3xs font-bold text-ink-dim uppercase tracking-widest mb-3 sm:mb-4">{t.jobDetail.jobDetails}</p>
          <div className="space-y-3 text-sm">
            <div className="flex items-baseline justify-between gap-4">
              <span className="text-ink-dim flex items-center gap-2 shrink-0">
                <Clock className="w-4 h-4" /> {t.jobDetail.scheduled}
              </span>
              <span className="font-semibold text-ink text-right">{fmtDate(booking.scheduledAt)}</span>
            </div>
            <div className="flex items-baseline justify-between gap-4">
              <span className="text-ink-dim">{t.jobDetail.yourEarnings}</span>
              <span className="font-bold text-trust text-right">{eur(providerNet(price))}</span>
            </div>
            {booking.quote?.estimatedHours && (
              <div className="flex items-baseline justify-between gap-4">
                <span className="text-ink-dim">{t.jobDetail.estimatedHours}</span>
                <span className="font-semibold text-ink text-right">~{booking.quote.estimatedHours}h</span>
              </div>
            )}
          </div>
          <p className="text-2xs text-ink-dim mt-3 leading-relaxed">{t.earningsPage.customerFeeNote}</p>
          {booking.quote?.notes && (
            <div className="mt-4 p-3 bg-surface-alt rounded-input border border-border-dim">
              <p className="text-3xs text-ink-dim font-bold uppercase tracking-widest mb-1">{t.jobDetail.jobNotes}</p>
              <p className="text-sm text-ink-sub whitespace-pre-wrap leading-relaxed">{booking.quote.notes}</p>
            </div>
          )}
        </Card>

        {/* ── Job actions: price change, no-show, cancel ── */}
        {(canPropose || canNoShow || canCancel) && (
          <Card padding="none" className="p-4 sm:p-5">
            <div className="flex flex-wrap gap-2">
              {canPropose && (
                <Button variant="secondary" size="sm" onClick={() => setModal('propose')} disabled={!!busy}>
                  <Pencil className="w-3.5 h-3.5" /> {L.proposeBtn}
                </Button>
              )}
              {canNoShow && (
                <Button variant="secondary" size="sm" onClick={() => setModal('noshow')} disabled={!!busy}>
                  <UserX className="w-3.5 h-3.5" /> {L.customerNoShowBtn}
                </Button>
              )}
              {canCancel && (
                <Button variant="ghost" size="sm" className="text-danger" onClick={() => setModal('cancel')} disabled={!!busy}>
                  <XCircle className="w-3.5 h-3.5" /> {L.providerCancelBtn}
                </Button>
              )}
            </div>
          </Card>
        )}

        {/* ── Checklist ── */}
        {isActive && (
          <Card padding="none" className="p-4 sm:p-5">
            <div className="flex items-center justify-between gap-3 mb-3 sm:mb-4">
              <p className="text-3xs font-bold text-ink-dim uppercase tracking-widest">{t.jobDetail.checklistTitle}</p>
              <StatusBadge
                variant={allDone ? 'success' : 'neutral'}
                label={`${completedTasks}/${CHECKLIST_KEYS.length}`}
              />
            </div>
            <div className="w-full h-1.5 rounded-full bg-surface-alt mb-4 overflow-hidden">
              <div
                className="h-full rounded-full bg-brand transition-all"
                style={{ width: `${(completedTasks / CHECKLIST_KEYS.length) * 100}%` }}
              />
            </div>
            <div className="space-y-1">
              {CHECKLIST_KEYS.map((taskKey, i) => (
                <button
                  key={i}
                  type="button"
                  aria-pressed={checklist[i]}
                  onClick={() => setChecklist(prev => prev.map((v, j) => j === i ? !v : v))}
                  className={cn(
                    'w-full flex items-center gap-3 px-2.5 py-2.5 rounded-input text-left transition-colors',
                    'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/40',
                    checklist[i] ? 'bg-brand-muted/40' : 'hover:bg-surface-alt active:bg-surface-alt',
                  )}
                >
                  <span
                    className={cn(
                      'w-5 h-5 rounded-full border-2 shrink-0 flex items-center justify-center transition-colors',
                      checklist[i] ? 'bg-brand border-brand text-white' : 'border-border',
                    )}
                  >
                    {checklist[i] && <Check className="w-3 h-3" strokeWidth={3} />}
                  </span>
                  <span className={cn(
                    'text-sm leading-snug',
                    checklist[i] ? 'line-through text-ink-dim' : 'font-medium text-ink',
                  )}>
                    {t.jobDetail[taskKey]}
                  </span>
                </button>
              ))}
            </div>
          </Card>
        )}

        {/* ── Photos: uploaded now, sent with "Mark job as done" ── */}
        {isActive && !completionPending && (
          <Card padding="none" className="p-4 sm:p-5">
            <div className="flex items-center justify-between gap-3 mb-3 sm:mb-4">
              <div className="flex items-center gap-2">
                <Camera className="w-4 h-4 text-ink-dim" />
                <p className="text-3xs font-bold text-ink-dim uppercase tracking-widest">{t.jobDetail.documentation}</p>
              </div>
              <span className="text-2xs font-medium text-ink-dim">
                {photos.length} {photos.length !== 1 ? t.jobDetail.photosPlural : t.jobDetail.photoSingular}
              </span>
            </div>
            <p className="text-2xs text-ink-dim mb-3">{t.jobDetail.addPhotosDesc}</p>
            <UploadList items={photos} setItems={setPhotos} accept="image/*" hideHint />
            <Alert variant="info" className="mt-3">
              {L.checklistDeviceNote}
            </Alert>
          </Card>
        )}

        {/* ── Issue / Support ── */}
        {!isCanceled && (
          <Link href="/provider/disputes"
            className="flex items-center gap-3 p-3 sm:p-4 bg-card rounded-card border border-border-dim group hover:border-caution-edge transition-colors">
            <div className="w-8 h-8 bg-surface-alt rounded-input flex items-center justify-center shrink-0 group-hover:bg-caution-surface transition-colors">
              <AlertTriangle className="w-4 h-4 text-ink-dim group-hover:text-caution transition-colors" />
            </div>
            <div className="flex-1 min-w-0">
              <p className="text-sm font-semibold text-ink">{t.bookingDetail.reportIssue}</p>
              <p className="text-2xs text-ink-dim">{t.jobDetail.reportIssueDesc}</p>
            </div>
            <ChevronRight className="w-4 h-4 text-ink-dim shrink-0" />
          </Link>
        )}
      </div>

      {/* Bottom action bar — start / mark done. Disabled with the reason spelled
          out until the card hold is placed (server enforces the same rule). */}
      {primary && (
        <div className="fixed bottom-0 left-0 right-0 z-40">
          <div className="bg-card/95 backdrop-blur-sm border-t border-border-dim p-3 sm:p-4">
            <div className="max-w-2xl mx-auto">
              {primaryBlockedReason && (
                <p className="text-xs text-ink-dim text-center mb-2">{primaryBlockedReason}</p>
              )}
              <Button
                onClick={primary.onClick}
                loading={busy === primary.busyKey}
                disabled={!!primaryBlockedReason || !!busy}
                size="lg"
                className="w-full py-3.5 sm:py-4 shadow-elevated"
              >
                {primaryBlockedReason
                  ? <Clock className="w-5 h-5" />
                  : busy !== primary.busyKey && <CheckCircle2 className="w-5 h-5" />}
                {primary.label}
              </Button>
            </div>
          </div>
        </div>
      )}

      {/* Mark done */}
      <Modal
        open={modal === 'done'}
        onClose={() => setModal(null)}
        title={L.markDoneTitle}
        description={L.markDoneDesc}
        size="sm"
        footer={
          <ModalFooter>
            <Button variant="secondary" size="lg" className="flex-1" onClick={() => setModal(null)}>
              {t.common.cancel}
            </Button>
            <Button size="lg" className="flex-1" onClick={markDone} loading={busy === 'request_completion'} disabled={isUploading(photos)}>
              {L.markDoneConfirm}
            </Button>
          </ModalFooter>
        }
      >
        <p className="text-sm text-ink-sub">
          {photos.length > 0 ? fill(L.markDonePhotos, { count: uploadedUrls(photos).length }) : L.markDoneNoPhotos}
        </p>
      </Modal>

      {/* Propose price change */}
      <Modal
        open={modal === 'propose'}
        onClose={() => setModal(null)}
        title={L.proposeTitle}
        size="sm"
        footer={
          <ModalFooter>
            <Button variant="secondary" size="lg" className="flex-1" onClick={() => setModal(null)}>
              {t.common.cancel}
            </Button>
            <Button
              size="lg"
              className="flex-1"
              onClick={sendProposal}
              loading={busy === 'propose_change'}
              disabled={!proposalValid || !proposeReason.trim()}
            >
              {L.proposeSend}
            </Button>
          </ModalFooter>
        }
      >
        <div className="space-y-4">
          <Input
            label={L.proposeAmountLabel}
            type="number"
            inputMode="decimal"
            min="0"
            step="0.01"
            value={proposeAmount}
            onChange={e => setProposeAmount(e.target.value)}
            placeholder={price.toFixed(2)}
            leading={<span className="text-sm font-bold">€</span>}
          />
          <Textarea
            label={L.proposeReasonLabel}
            value={proposeReason}
            onChange={e => setProposeReason(e.target.value)}
            rows={3}
            placeholder={L.proposeReasonPlaceholder}
          />
          {proposalValid && (
            <p className="text-xs text-ink-sub">{fill(L.proposeNet, { amount: eur(providerNet(proposalNum)) })}</p>
          )}
        </div>
      </Modal>

      {/* Customer no-show */}
      <Modal
        open={modal === 'noshow'}
        onClose={() => setModal(null)}
        title={L.customerNoShowTitle}
        description={fill(legacyTerms ? L.customerNoShowLegacyDesc : L.customerNoShowDesc, { amount: eur(holdAmt) })}
        size="sm"
        footer={
          <ModalFooter>
            <Button variant="secondary" size="lg" className="flex-1" onClick={() => setModal(null)}>
              {L.keepJob}
            </Button>
            <Button
              variant="danger"
              size="lg"
              className="flex-1"
              loading={busy === 'report_no_show'}
              onClick={async () => { await act('report_no_show'); setModal(null); }}
            >
              {L.customerNoShowConfirm}
            </Button>
          </ModalFooter>
        }
      />

      {/* Provider cancel */}
      <Modal
        open={modal === 'cancel'}
        onClose={() => setModal(null)}
        title={L.providerCancelTitle}
        description={legacyTerms && secured ? L.providerCancelLegacyDesc : L.providerCancelDesc}
        size="sm"
        footer={
          <ModalFooter>
            <Button variant="secondary" size="lg" className="flex-1" onClick={() => setModal(null)}>
              {L.keepJob}
            </Button>
            <Button variant="danger" size="lg" className="flex-1" onClick={cancelJob} loading={busy === 'cancel'}>
              {L.confirmCancelJob}
            </Button>
          </ModalFooter>
        }
      />
    </div>
  );
}
