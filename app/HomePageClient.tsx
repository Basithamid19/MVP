'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import { useSession } from 'next-auth/react';
import { ChevronRight, Clock } from 'lucide-react';
import EditorialShell from '@/components/EditorialShell';
import HomeHero from '@/components/HomeHero';
import HowItWorks from '@/components/HowItWorks';
import SampleNotice from '@/components/SampleNotice';
import ServiceGrid from '@/components/ServiceGrid';
import TopRated from '@/components/TopRated';
import TrustPanel from '@/components/TrustPanel';
import { Avatar } from '@/components/ui';
import { useTranslation } from '@/lib/i18n';

/* The platform rating and top pros come from the RSC wrapper (app/page.tsx).
 * Nothing here has a hard-coded fallback: no reviews, no rating. */
export interface HomeRatingStat {
  avg:   number;
  count: number;
}

const BOOKING_STATUS_STYLES: Record<string, string> = {
  SCHEDULED:   'bg-info-surface text-info',
  IN_PROGRESS: 'bg-caution-surface text-caution',
  COMPLETED:   'bg-trust-surface text-trust',
  CANCELED:    'bg-danger-surface text-danger',
};

export default function LandingPage({
  initialTopPros = [],
  totalPros = null,
  ratingStat = null,
  sample = false,
}: {
  initialTopPros?: any[];
  totalPros?:      number | null;
  ratingStat?:     HomeRatingStat | null;
  /** The pros are invented (preview deployments only, lib/sample-pros.ts). */
  sample?:         boolean;
}) {
  const { data: session } = useSession();
  const t = useTranslation();
  const [recentBookings, setRecentBookings] = useState<any[]>([]);
  const [topPros, setTopPros]           = useState<any[]>(initialTopPros);
  const [prosLoading, setProsLoading]   = useState(initialTopPros.length === 0);

  useEffect(() => {
    // Skip refetch if the server already hydrated us with providers.
    if (initialTopPros.length > 0) return;
    fetch('/api/providers')
      .then(r => r.json())
      .then(d => { if (Array.isArray(d)) setTopPros(d.slice(0, 5)); })
      .catch(() => {})
      .finally(() => setProsLoading(false));
  }, [initialTopPros.length]);

  useEffect(() => {
    if (session) {
      fetch('/api/bookings')
        .then(r => r.json())
        .then(d => { if (Array.isArray(d)) setRecentBookings(d.slice(0, 3)); })
        .catch(() => {});
    }
  }, [session]);

  return (
    <EditorialShell>
      <HomeHero ratingStat={ratingStat} />

      {/* ── Recent Bookings (logged-in only) ── */}
      {session && recentBookings.length > 0 && (
        <section className="py-6 sm:py-10 bg-card border-t border-border-dim">
          <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
            <div className="flex items-center justify-between mb-4">
              <div>
                <h2 className="text-sm font-bold text-ink tracking-tight">{t.bookings.recentBookings}</h2>
                <p className="text-xs text-ink-dim mt-0.5">{t.bookings.pickUpWhereYouLeftOff}</p>
              </div>
              <Link href="/dashboard" className="text-xs font-semibold text-brand hover:text-brand-dark transition-colors duration-150 flex items-center gap-1">
                {t.bookings.viewAll} <ChevronRight className="w-3.5 h-3.5" />
              </Link>
            </div>
            <div className="flex flex-col gap-2 sm:grid sm:grid-cols-2 lg:grid-cols-3 sm:gap-3">
              {recentBookings.map(b => {
                const categoryName = b.quote?.request?.category?.name;
                const providerName = b.provider?.user?.name;
                return (
                  <Link
                    key={b.id}
                    href={`/bookings/${b.id}`}
                    className="flex items-center gap-3 bg-canvas rounded-card border border-border-dim shadow-card p-3.5 hover:border-brand/30 hover:bg-card hover:shadow-elevated transition-all duration-150"
                  >
                    <Avatar
                      src={b.provider?.user?.image}
                      name={providerName ?? t.bookings.professional}
                      size="md"
                      shape="square"
                    />
                    <div className="flex-1 min-w-0">
                      <p className="font-semibold text-sm text-ink truncate capitalize">{providerName ?? t.bookings.professional}</p>
                      <p className="text-xs text-ink-sub font-medium">{categoryName ?? t.bookings.homeService}</p>
                      <p className="text-xs text-ink-dim flex items-center gap-1 mt-0.5">
                        <Clock className="w-3 h-3 shrink-0" />
                        {new Date(b.scheduledAt).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' })}
                      </p>
                    </div>
                    <div className="shrink-0 flex flex-col items-end gap-2">
                      <span className={`px-2 py-0.5 rounded-full text-3xs font-bold uppercase tracking-wide ${BOOKING_STATUS_STYLES[b.status] ?? 'bg-surface-alt text-ink-dim'}`}>
                        {b.status.replace('_', ' ')}
                      </span>
                      <ChevronRight className="w-3.5 h-3.5 text-ink-dim" />
                    </div>
                  </Link>
                );
              })}
            </div>
          </div>
        </section>
      )}

      <section id="services" aria-label={t.services.label} className="scroll-mt-20 max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 pb-10 lg:pb-28">
        <ServiceGrid />
        {/* Phones only — md+ has these links in the hero */}
        <div className="grid grid-cols-2 gap-3.5 mt-9 md:hidden">
          <Link href="/requests/new" className="min-h-12 px-3 flex items-center justify-center text-center rounded-full bg-brand text-white text-sm font-medium active:bg-brand-dark transition-colors duration-150">
            {t.heroCard.postRequestTitle}
          </Link>
          <Link href="/requests/new?urgent=1" className="min-h-12 px-3 flex items-center justify-center text-center rounded-full border border-brand text-brand text-sm font-medium active:bg-brand-muted transition-colors duration-150">
            {t.heroCard.urgentTitle}
          </Link>
        </div>
      </section>

      <section className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 pb-20 lg:pb-28">
        <TrustPanel />
      </section>

      <HowItWorks />

      {sample && <SampleNotice />}
      <TopRated pros={topPros} total={totalPros} loading={prosLoading} />
    </EditorialShell>
  );
}
