'use client';

import React, { useState, useEffect } from 'react';
import { useSession } from 'next-auth/react';
import Link from 'next/link';
import {
  Card, PageHeader, Skeleton, StatusBadge, type BadgeVariant,
} from '@/components/ui';
import {
  Star, CheckCircle2, AlertTriangle, ThumbsUp, Zap, Award,
} from 'lucide-react';

function Gauge({ value, max, color }: { value: number; max: number; color: string }) {
  const pct = Math.min((value / max) * 100, 100);
  return (
    <div className="w-full bg-surface-alt rounded-full h-2">
      <div className={`h-2 rounded-full transition-all ${color}`} style={{ width: `${pct}%` }} />
    </div>
  );
}

export default function PerformancePage() {
  const { data: session, status } = useSession();
  const [profile, setProfile] = useState<any>(null);
  const [bookings, setBookings] = useState<any[]>([]);
  const [reviews, setReviews] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    // middleware owns the auth gate here; client 'unauthenticated' may be transient.
    if (status === 'authenticated') {
      Promise.all([
        fetch('/api/provider/profile').then(r => r.json()),
        fetch('/api/bookings').then(r => r.json()),
      ]).then(([prof, bks]) => {
        setProfile(prof);
        const bkArr = Array.isArray(bks) ? bks : [];
        setBookings(bkArr);
        const provId = prof?.id;
        // Reviews are part of the first paint: the rating and standing badge
        // depend on them (a stored ratingAvg with no visible reviews is not a
        // rating), so don't flash "New Pro" before they arrive.
        if (!provId) { setLoading(false); return; }
        return fetch(`/api/reviews?providerId=${provId}`)
          .then(r => r.json())
          .then(d => { if (Array.isArray(d)) setReviews(d); })
          .catch(() => {})
          .finally(() => setLoading(false));
      }).catch(() => setLoading(false));
    }
  }, [status]);

  if (loading) return (
    <div className="max-w-3xl mx-auto">
      <Skeleton rounded="chip" className="h-8 w-48 mb-6 sm:mb-8" />
      <Skeleton rounded="card" className="h-64 mb-4 sm:mb-6" />
      <Skeleton rounded="card" className="h-48" />
    </div>
  );

  // Rates are computed over RESOLVED bookings only (completed + canceled).
  // The old denominator was every booking, so upcoming/in-progress jobs
  // dragged the completion rate down, and a brand-new pro showed "100%".
  const completed = bookings.filter(b => b.status === 'COMPLETED');
  const canceled = bookings.filter(b => b.status === 'CANCELED');
  const resolved = completed.length + canceled.length;

  // Booking.canceledBy is newer (may be absent on older rows/DBs). When the
  // API provides it, only cancellations attributable to the pro count against
  // them; legacy rows without attribution are counted as before.
  const PRO_CANCEL = new Set(['PROVIDER', 'PROVIDER_NO_SHOW']);
  const proCanceled = canceled.filter(b => !b.canceledBy || PRO_CANCEL.has(b.canceledBy));

  const completionRate: number | null = resolved > 0 ? Math.round((completed.length / resolved) * 100) : null;
  const cancellationRate: number | null = resolved > 0 ? Math.round((proCanceled.length / resolved) * 100) : null;
  const ratingAvg = reviews.length > 0 ? (profile?.ratingAvg ?? 0) : 0;
  // Self-reported on the profile — shown as stated, not as a measured speed.
  const responseTime = profile?.responseTime || '—';

  // Repeat customers (customers who booked more than once)
  const customerCounts: Record<string, number> = {};
  bookings.forEach(b => { const id = b.customerId ?? b.customer?.id; if (id) customerCounts[id] = (customerCounts[id] ?? 0) + 1; });
  const repeatCustomers = Object.values(customerCounts).filter(c => c > 1).length;

  // Rating breakdown
  const ratingDist = [5, 4, 3, 2, 1].map(star => ({
    star, count: reviews.filter(r => r.rating === star).length,
  }));
  const maxRatingCount = Math.max(...ratingDist.map(r => r.count), 1);

  // Guidance — factual statements about how the platform behaves today. There
  // is no automated penalty, pause or visibility reduction; don't imply one.
  const warnings: { type: 'warning' | 'info'; message: string }[] = [];
  if (cancellationRate != null && cancellationRate > 20) warnings.push({ type: 'warning', message: `You cancelled ${cancellationRate}% of your finished bookings. When you cancel, the customer's card hold is released in full and you receive nothing for the booking.` });
  if (ratingAvg > 0 && ratingAvg < 4.0) warnings.push({ type: 'warning', message: 'Your average rating is below 4.0. Your rating is shown on your public profile, and search results are sorted by rating by default.' });
  if (completionRate != null && completionRate < 80) warnings.push({ type: 'warning', message: 'Fewer than 80% of your finished bookings were completed. Only completed jobs count towards the "jobs done" total on your profile.' });
  if (warnings.length === 0) warnings.push({ type: 'info', message: 'Nothing needs your attention right now.' });

  const statusLabel = ratingAvg >= 4.5 ? 'Top Pro' : ratingAvg >= 4.0 ? 'Good Standing' : ratingAvg > 0 ? 'Needs Improvement' : 'New Pro';
  const statusBadge: BadgeVariant = ratingAvg >= 4.5 ? 'success'
    : ratingAvg >= 4.0 ? 'brand'
    : ratingAvg > 0 ? 'warning'
    : 'neutral';

  return (
    <div className="max-w-3xl mx-auto">
      {/* Mobile-only section tabs */}
      <div className="md:hidden flex gap-1 p-1 bg-surface-alt rounded-card border border-border-dim mb-5">
        <div className="flex-1 py-2 rounded-input text-sm font-semibold text-center transition-all bg-card text-brand shadow-card">
          Performance
        </div>
        <Link href="/provider/earnings" className="flex-1 py-2 rounded-input text-sm font-medium text-center transition-all text-ink-sub hover:text-ink">
          Earnings
        </Link>
      </div>

      {/* Header — the standing pill lives in the header at every width */}
      <PageHeader
        title="Performance"
        description="Track your quality metrics and standing"
        className="mb-4 sm:mb-8"
        action={<StatusBadge variant={statusBadge} label={statusLabel} dot size="md" />}
      />

      {/* ── Business Health Snapshot — one divided card at every width ── */}
      <Card padding="none" className="overflow-hidden mb-4 sm:mb-6">
        {/* Hero metrics: completion rate + rating */}
        <div className="grid grid-cols-2 divide-x divide-border-dim">
          <div className="p-4 sm:p-6">
            <div className="flex items-center gap-1.5 mb-2">
              <CheckCircle2 className={`w-4 h-4 ${completionRate == null ? 'text-ink-dim' : completionRate >= 90 ? 'text-trust' : completionRate >= 70 ? 'text-caution' : 'text-danger'}`} />
              <p className="text-3xs font-bold text-ink-dim uppercase tracking-widest">Completion</p>
            </div>
            <p className="text-2xl sm:text-3xl font-semibold tracking-tight text-ink mb-2.5 sm:mb-4">{completionRate == null ? '—' : `${completionRate}%`}</p>
            <Gauge value={completionRate ?? 0} max={100} color={completionRate != null && completionRate >= 90 ? 'bg-trust' : 'bg-caution'} />
          </div>
          <div className="p-4 sm:p-6">
            <div className="flex items-center gap-1.5 mb-2">
              <Star className="w-4 h-4 text-brand" />
              <p className="text-3xs font-bold text-ink-dim uppercase tracking-widest">Rating</p>
            </div>
            <p className="text-2xl sm:text-3xl font-semibold tracking-tight text-ink mb-2.5 sm:mb-4">{ratingAvg > 0 ? ratingAvg.toFixed(1) : '—'}</p>
            <Gauge value={ratingAvg * 20} max={100} color="bg-brand" />
          </div>
        </div>

        {/* Response speed */}
        <div className="border-t border-border-dim px-4 py-3.5 sm:px-6 sm:py-4 flex items-center gap-3 sm:gap-4">
          <div className="w-9 h-9 sm:w-12 sm:h-12 bg-trust-surface rounded-full flex items-center justify-center shrink-0">
            <Zap className="w-4 h-4 sm:w-5 sm:h-5 text-trust" />
          </div>
          <div className="flex-1 min-w-0">
            <p className="text-sm sm:text-base font-semibold text-ink">Stated response time</p>
            <p className="text-xs sm:text-sm text-ink-sub">{responseTime}</p>
          </div>
          <Link href="/provider/settings/profile" className="text-xs font-semibold text-brand hover:text-brand-dark shrink-0">
            Edit
          </Link>
        </div>

        {/* Jobs + Repeat customers */}
        <div className="border-t border-border-dim grid grid-cols-2 divide-x divide-border-dim">
          <div className="px-4 py-3.5 sm:px-6 sm:py-4 flex items-center gap-2.5 sm:gap-3">
            <Award className="w-4 h-4 sm:w-5 sm:h-5 text-ink-dim shrink-0" />
            <div>
              <p className="text-lg sm:text-xl font-semibold text-ink leading-tight">{completed.length}</p>
              <p className="text-3xs font-bold text-ink-dim uppercase tracking-widest">Jobs done</p>
            </div>
          </div>
          <div className="px-4 py-3.5 sm:px-6 sm:py-4 flex items-center gap-2.5 sm:gap-3">
            <ThumbsUp className="w-4 h-4 sm:w-5 sm:h-5 text-ink-dim shrink-0" />
            <div>
              <p className="text-lg sm:text-xl font-semibold text-ink leading-tight">{repeatCustomers}</p>
              <p className="text-3xs font-bold text-ink-dim uppercase tracking-widest">Repeat</p>
            </div>
          </div>
        </div>
      </Card>

      {/* ── Trust & Quality — rating breakdown + standing in one card ── */}
      <p className="text-3xs font-bold text-ink-dim uppercase tracking-widest mb-3">Trust &amp; Quality</p>
      <Card padding="none" className="overflow-hidden">
        {reviews.length > 0 && (
          <div className="p-4 sm:p-6">
            <div className="flex items-center justify-between mb-3 sm:mb-5">
              <p className="font-semibold text-ink text-sm sm:text-base">Rating breakdown</p>
              <div className="flex items-center gap-1.5">
                <Star className="w-4 h-4 text-brand fill-brand" />
                <span className="font-semibold text-ink text-sm sm:text-base">{ratingAvg.toFixed(1)}</span>
                <span className="text-xs sm:text-sm text-ink-sub">({reviews.length})</span>
              </div>
            </div>

            {/* Full distribution once there are enough reviews to shape one */}
            {reviews.length >= 3 ? (
              <div className="space-y-2.5 sm:space-y-3">
                {ratingDist.map(({ star, count }) => (
                  <div key={star} className="flex items-center gap-3">
                    <span className="text-xs font-bold text-ink-dim w-3">{star}</span>
                    <Star className="w-3.5 h-3.5 sm:w-4 sm:h-4 text-brand fill-brand shrink-0" />
                    <div className="flex-1 h-1.5 sm:h-2 bg-surface-alt rounded-full overflow-hidden">
                      <div className="h-full bg-brand rounded-full" style={{ width: `${(count / maxRatingCount) * 100}%` }} />
                    </div>
                    <span className="text-xs text-ink-dim w-4 text-right">{count}</span>
                  </div>
                ))}
              </div>
            ) : (
              /* Compact layout for 1–2 reviews */
              <div className="flex items-center gap-3 py-1">
                <div className="flex items-center gap-0.5">
                  {[1,2,3,4,5].map(i => (
                    <Star key={i} className={`w-4 h-4 ${i <= Math.round(ratingAvg) ? 'text-brand fill-brand' : 'text-border'}`} />
                  ))}
                </div>
                <span className="text-xs text-ink-sub">{reviews.length} review{reviews.length !== 1 ? 's' : ''}</span>
              </div>
            )}

            {reviews.slice(0, 3).map(r => (
              <div key={r.id} className="mt-4 pt-4 sm:mt-5 sm:pt-5 border-t border-border-dim">
                <div className="flex items-center gap-1 mb-1.5 sm:mb-2">
                  {[1,2,3,4,5].map(i => <Star key={i} className={`w-3.5 h-3.5 sm:w-4 sm:h-4 ${i <= r.rating ? 'text-brand fill-brand' : 'text-border'}`} />)}
                  <span className="text-xs text-ink-dim ml-2">{new Date(r.createdAt).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' })}</span>
                </div>
                {r.comment && <p className="text-sm text-ink-sub italic">&ldquo;{r.comment}&rdquo;</p>}
              </div>
            ))}
          </div>
        )}

        {/* Account standing — inside the same card */}
        <div className={`${reviews.length > 0 ? 'border-t border-border-dim' : ''} p-4 sm:p-6 space-y-2.5 sm:space-y-3`}>
          <p className="text-3xs font-bold text-ink-dim uppercase tracking-widest mb-1">Account standing</p>
          {warnings.map((w, i) => (
            <div key={i} className={`flex items-start gap-2.5 sm:gap-3 p-3 sm:p-4 rounded-input sm:rounded-card border ${
              w.type === 'warning' ? 'bg-caution-surface border-caution-edge' : 'bg-trust-surface border-trust-edge'
            }`}>
              {w.type === 'warning'
                ? <AlertTriangle className="w-4 h-4 sm:w-5 sm:h-5 text-caution shrink-0 mt-0.5" />
                : <CheckCircle2 className="w-4 h-4 sm:w-5 sm:h-5 text-trust shrink-0 mt-0.5" />
              }
              <p className={`text-xs sm:text-sm leading-relaxed ${w.type === 'warning' ? 'text-caution' : 'text-trust'}`}>
                {w.message}
              </p>
            </div>
          ))}
        </div>
      </Card>
    </div>
  );
}
