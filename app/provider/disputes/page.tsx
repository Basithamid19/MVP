'use client';

import React, { useState, useEffect } from 'react';
import Link from 'next/link';
import {
  LifeBuoy, CheckCircle2, Check,
  Star, DollarSign, MessageSquare, AlertTriangle, ArrowLeft, Scale,
} from 'lucide-react';
import { useTranslation, useLocale, type Dictionary } from '@/lib/i18n';
import { serverError } from '@/lib/i18n/server-message';
import {
  Button, buttonVariants, Card, Input, PageHeader, SectionHeader,
  Select, Textarea, useToast,
} from '@/components/ui';
import { UploadList, uploadedUrls, isUploading, type UploadItem } from '@/components/shared/upload-list';
import { formatVilnius } from '@/lib/time';
import { cn } from '@/lib/utils';

type TicketType = 'dispute_review' | 'refund_request' | 'general' | 'no_show' | 'payment';

// `label` stays English on purpose: it is the value prefixed onto the ticket
// subject in the POST payload (`[Dispute a review] …`), which admins triage
// on. Only the rendered copy is localized — see typeCopy() below.
const TICKET_TYPES: { id: TicketType; label: string; icon: React.ElementType }[] = [
  { id: 'dispute_review', label: 'Dispute a review',      icon: Star },
  { id: 'refund_request', label: 'Request refund review', icon: DollarSign },
  { id: 'no_show',        label: 'Customer no-show',      icon: AlertTriangle },
  { id: 'payment',        label: 'Payment issue',         icon: DollarSign },
  { id: 'general',        label: 'General support',       icon: MessageSquare },
];

function typeCopy(id: TicketType, t: Dictionary): { label: string; desc: string } {
  const c = t.disputesPage.types;
  switch (id) {
    case 'dispute_review': return { label: c.disputeReviewLabel, desc: c.disputeReviewDesc };
    case 'refund_request': return { label: c.refundRequestLabel, desc: c.refundRequestDesc };
    case 'no_show':        return { label: c.noShowLabel,        desc: c.noShowDesc };
    case 'payment':        return { label: c.paymentLabel,       desc: c.paymentDesc };
    default:               return { label: c.generalLabel,       desc: c.generalDesc };
  }
}

export default function DisputesPage() {
  const t = useTranslation();
  const { locale } = useLocale();
  const { toast } = useToast();
  const [ticketType, setTicketType] = useState<TicketType | null>(null);
  const [subject, setSubject] = useState('');
  const [subjectTouched, setSubjectTouched] = useState(false);
  const [description, setDescription] = useState('');
  const [bookings, setBookings] = useState<any[]>([]);
  const [bookingId, setBookingId] = useState('');
  const [evidence, setEvidence] = useState<UploadItem[]>([]);
  const [submitting, setSubmitting] = useState(false);
  const [submitted, setSubmitted] = useState<'ticket' | 'dispute' | null>(null);
  const [ticketId, setTicketId] = useState<string | null>(null);

  // The pro's own bookings, so a dispute can be attached to a real booking
  // (POST /api/disputes) instead of a free-text reference in a ticket.
  useEffect(() => {
    fetch('/api/bookings')
      .then(async r => (r.ok ? r.json() : []))
      .then(d => setBookings(Array.isArray(d) ? d : []))
      .catch(() => setBookings([]));
  }, []);

  const bookingLabel = (b: any) => [
    b.quote?.request?.category?.name ?? t.requestsList.serviceFallback,
    formatVilnius(b.scheduledAt, { day: 'numeric', month: 'short', year: 'numeric' }, locale === 'lt' ? 'lt-LT' : 'en-GB'),
    b.customer?.user?.name,
  ].filter(Boolean).join(' · ');

  const handleSubmit = async () => {
    if (!ticketType || !subject.trim() || !description.trim()) return;
    if (isUploading(evidence)) { toast.info(t.lifecycle.uploadWait); return; }
    setSubmitting(true);
    try {
      const typeLabel = TICKET_TYPES.find(x => x.id === ticketType)?.label ?? 'Support';
      const evidenceUrls = uploadedUrls(evidence);
      // A selected booking opens a formal dispute (pauses auto-confirmation,
      // resolvable with a refund); otherwise this is a support ticket.
      const res = bookingId
        ? await fetch('/api/disputes', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              bookingId,
              reason: `[${typeLabel}] ${subject.trim()}`.slice(0, 120),
              description: description.trim(),
              evidenceUrls,
            }),
          })
        : await fetch('/api/tickets', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              subject: `[${typeLabel}] ${subject.trim()}`,
              description: description.trim(),
              evidenceUrls,
            }),
          });
      const d = await res.json().catch(() => ({} as any));
      if (res.ok) {
        setTicketId(bookingId ? (d.disputeId ?? null) : (d.id ?? null));
        setSubmitted(bookingId ? 'dispute' : 'ticket');
      } else {
        // POST /api/disputes answers { error, code } (TOO_LATE, NOT_DISPUTABLE, …).
        toast.error(serverError(t, d, t.disputesPage.submitFailed));
      }
    } catch {
      toast.error(t.common.networkError);
    } finally {
      setSubmitting(false);
    }
  };

  if (submitted) {
    return (
      <div className="max-w-2xl mx-auto text-center py-20">
        <div className="w-20 h-20 bg-trust-surface rounded-full flex items-center justify-center mx-auto mb-6">
          <CheckCircle2 className="w-10 h-10 text-trust" />
        </div>
        <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-ink mb-3">
          {submitted === 'dispute' ? t.disputesPage.disputeSuccessTitle : t.disputesPage.successTitle}
        </h1>
        {ticketId && (
          <p className="text-ink-dim mb-2">
            {t.disputesPage.successTicketId}{' '}
            <span className="font-bold text-ink">AL-{ticketId.slice(0, 8).toUpperCase()}</span>
          </p>
        )}
        {submitted === 'dispute' ? (
          <p className="text-ink-dim mb-8 max-w-sm mx-auto leading-relaxed">{t.disputesPage.disputeSuccessDesc}</p>
        ) : (
          <p className="text-ink-dim mb-8 max-w-sm mx-auto leading-relaxed">
            {t.disputesPage.successDescPrefix}{' '}
            <strong className="text-ink">{t.disputesPage.successDescHours}</strong>{' '}
            {t.disputesPage.successDescSuffix}
          </p>
        )}
        <Link href="/provider/dashboard" className={buttonVariants({ variant: 'primary', size: 'lg' })}>
          {t.common.backToDashboard}
        </Link>
      </div>
    );
  }

  const descriptionPlaceholder =
    ticketType === 'dispute_review' ? t.disputesPage.descPlaceholderDisputeReview :
    ticketType === 'refund_request' ? t.disputesPage.descPlaceholderRefund :
    ticketType === 'no_show'        ? t.disputesPage.descPlaceholderNoShow :
    t.disputesPage.descPlaceholderDefault;

  return (
    <div className="max-w-2xl mx-auto">

      {/* ── Back ── */}
      <Link
        href="/provider/settings"
        className="inline-flex items-center gap-2 -ml-1.5 mb-3 px-1.5 py-1 rounded-input text-xs font-medium text-ink-dim hover:text-ink hover:bg-surface-alt transition-colors"
      >
        <ArrowLeft className="w-4 h-4" />
        {t.providerSettingsHub.backToSettings}
      </Link>

      <PageHeader
        title={t.disputesPage.title}
        description={t.disputesPage.description}
        size="sm"
        className="mb-5"
      />

      <div className="space-y-5">

        {/* ── Ticket type ── */}
        <Card padding="lg">
          <SectionHeader title={t.disputesPage.typeQuestion} />
          <div className="space-y-2">
            {TICKET_TYPES.map(type => {
              const sel = ticketType === type.id;
              const copy = typeCopy(type.id, t);
              return (
                <button
                  key={type.id}
                  type="button"
                  aria-pressed={sel}
                  onClick={() => {
                    setTicketType(type.id);
                    // Only prefill while the provider has not written their own
                    // subject — the old handler silently clobbered typed text
                    // on every type change.
                    if (!subjectTouched) setSubject(type.label);
                  }}
                  className={cn(
                    'w-full flex items-start gap-3 p-4 rounded-card border text-left transition-colors',
                    sel
                      ? 'border-brand bg-brand-muted'
                      : 'border-border bg-card hover:bg-surface-alt',
                  )}
                >
                  <type.icon
                    className={cn('w-5 h-5 shrink-0 mt-0.5', sel ? 'text-brand' : 'text-ink-dim')}
                  />
                  <span className="min-w-0 flex-1">
                    <span className={cn('block font-bold text-sm', sel ? 'text-brand' : 'text-ink')}>
                      {copy.label}
                    </span>
                    <span className="block text-xs text-ink-dim mt-0.5 leading-relaxed">
                      {copy.desc}
                    </span>
                  </span>
                  {sel && <Check className="w-4 h-4 shrink-0 mt-0.5 text-brand" strokeWidth={2.5} />}
                </button>
              );
            })}
          </div>
        </Card>

        {ticketType && (
          <>
            {/* ── Details ── */}
            <Card padding="lg">
              <SectionHeader title={t.disputesPage.sectionDetails} />
              <div className="space-y-4">
                <Input
                  label={`${t.disputesPage.subjectLabel} *`}
                  type="text"
                  value={subject}
                  onChange={e => { setSubjectTouched(true); setSubject(e.target.value); }}
                  placeholder={t.disputesPage.subjectPlaceholder}
                />

                <Select
                  label={t.disputesPage.bookingLabel}
                  value={bookingId}
                  onChange={e => setBookingId(e.target.value)}
                  hint={t.disputesPage.bookingHint}
                >
                  <option value="">{t.disputesPage.bookingNone}</option>
                  {bookings.map(b => (
                    <option key={b.id} value={b.id}>{bookingLabel(b)}</option>
                  ))}
                </Select>

                <Textarea
                  label={`${t.disputesPage.descriptionLabel} *`}
                  value={description}
                  onChange={e => setDescription(e.target.value)}
                  rows={5}
                  placeholder={descriptionPlaceholder}
                  hint={`${description.trim().length} ${t.disputesPage.charactersSuffix}`}
                />
              </div>
            </Card>

            {/* ── Evidence ── */}
            <Card padding="lg">
              <SectionHeader title={t.disputesPage.evidenceTitle} />
              <UploadList items={evidence} setItems={setEvidence} hideHint />
              <p className="text-xs text-ink-dim mt-3 leading-relaxed">{t.disputesPage.evidenceHint}</p>
            </Card>

            <Button
              size="lg"
              className="w-full"
              loading={submitting}
              disabled={!subject.trim() || !description.trim() || isUploading(evidence)}
              onClick={handleSubmit}
            >
              {bookingId
                ? <><Scale className="w-4 h-4" /> {t.disputesPage.submitDispute}</>
                : <><LifeBuoy className="w-4 h-4" /> {t.disputesPage.submit}</>}
            </Button>
          </>
        )}
      </div>
    </div>
  );
}
