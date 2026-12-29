'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import MobileNav from '@/components/MobileNav';
import HomeHero from '@/components/HomeHero';
import HowItWorks from '@/components/HowItWorks';
import SampleNotice from '@/components/SampleNotice';
import ServiceGrid from '@/components/ServiceGrid';
import TopRated from '@/components/TopRated';
import TrustPanel from '@/components/TrustPanel';
import { motion } from 'motion/react';
import { useSession } from 'next-auth/react';
import {
  Star,
  Clock,
  ChevronRight,
  Shield, CreditCard, Tag, UserCheck,
} from 'lucide-react';
import { buttonVariants, Avatar } from '@/components/ui';
import { AladdinIcon } from '@/components/icons';
import { bodyFont } from '@/lib/home-fonts';
import { useTranslation } from '@/lib/i18n';
import { cn } from '@/lib/utils';
import LanguageSwitcher from '@/components/LanguageSwitcher';
import CustomerMenuDrawer from '@/components/CustomerMenuDrawer';

/* Real customer reviews and the real platform rating are fetched by the RSC
 * wrapper (app/page.tsx) — visible reviews only, first names only. There are
 * no hard-coded testimonials or fallback ratings on this page: with too little
 * genuine feedback the testimonials section and the hero badge don't render. */
export interface HomeReview {
  id:       string;
  quote:    string;
  name:     string;
  rating:   number;
  category: string | null;
}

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

// Mirrors middleware.ts HOME_BY_ROLE — where each role belongs.
const HOME_BY_ROLE: Record<string, string> = {
  CUSTOMER: '/dashboard',
  PROVIDER: '/provider/dashboard',
  ADMIN:    '/admin/dashboard',
};

export default function LandingPage({
  initialTopPros = [],
  totalPros = null,
  reviews = [],
  ratingStat = null,
  sample = false,
}: {
  initialTopPros?: any[];
  totalPros?:      number | null;
  reviews?:        HomeReview[];
  ratingStat?:     HomeRatingStat | null;
  /** The pros are invented (preview deployments only, lib/sample-pros.ts). */
  sample?:         boolean;
}) {
  const { data: session, status: sessionStatus } = useSession();
  const t = useTranslation();
  // Footer CTAs are session-aware: 'loading' and unauthenticated both keep the
  // public log in / sign up pair; a signed-in user gets one link to their own
  // console instead of being invited to log in again.
  const signedIn = sessionStatus === 'authenticated' && !!session?.user;
  const roleHome = HOME_BY_ROLE[(session?.user as any)?.role] ?? '/dashboard';
  const [recentBookings, setRecentBookings] = useState<any[]>([]);
  const [topPros, setTopPros]           = useState<any[]>(initialTopPros);
  const [prosLoading, setProsLoading]   = useState(initialTopPros.length === 0);

  useEffect(() => {
    // Skip refetch if the server already hydrated us with providers — avoids
    // an unnecessary network round-trip on first paint.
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

  // Hero rating badge: the mean of every visible review on the platform,
  // computed server-side (app/page.tsx). Null when there isn't enough real
  // feedback — the badge then doesn't render; there is no fallback number.
  const heroFaces = reviews.slice(0, 3).map(r => ({ name: r.name }));

  return (
    <div className="min-h-screen bg-card pb-nav md:pb-0 overflow-x-hidden w-full">

      {/* ── Nav ── */}
      <nav className="border-b border-transparent md:border-border-dim sticky top-0 bg-canvas/90 md:bg-card/90 backdrop-blur-md z-50 w-full">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 h-16 flex items-center gap-2.5 w-full">
          {/* Phones: logo left, menu right, and no log-in button — the bottom
              tab bar already carries it. md+: menu, logo, then the CTA. */}
          <CustomerMenuDrawer showOnMobile className="order-last md:order-none" />
          <Link href="/" className="flex items-center gap-2.5 mr-auto">
            <div className="w-8 h-8 bg-brand rounded-input flex items-center justify-center shrink-0">
              <AladdinIcon className="w-5 h-5 text-white" />
            </div>
            <span className="font-bold text-lg tracking-tight text-ink">Aladdin</span>
          </Link>
          {/* Kept intentionally minimal: the language switcher lives in the
              footer, and sign-up is reachable from the login page. */}
          <div className="hidden md:flex items-center gap-3">
            {session ? (
              <Link
                href="/requests/new"
                className={buttonVariants({ variant: 'primary', size: 'sm' })}
              >
                {t.nav.bookAPro}
              </Link>
            ) : (
              <Link
                href="/login"
                className={buttonVariants({ variant: 'primary', size: 'sm' })}
              >
                {t.nav.logIn}
              </Link>
            )}
          </div>
        </div>
      </nav>

      {/* ── 1. Hero ── */}
      <HomeHero ratingStat={ratingStat} faces={heroFaces} />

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

      {/* ── 2. Services + trust ── */}
      <section id="services" className="scroll-mt-20 bg-canvas pb-10 md:pb-16">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <h2 className="sr-only">{t.services.label}</h2>

          <ServiceGrid />

          {/* Phones only — md+ has these links in the hero */}
          <div className="grid grid-cols-2 gap-3.5 mt-9 md:hidden">
            <Link href="/requests/new" className="min-h-12 px-2 flex items-center justify-center text-center rounded-input bg-brand text-white text-sm font-semibold active:bg-brand-dark transition-colors duration-150">
              {t.heroCard.postRequestTitle}
            </Link>
            <Link href="/requests/new?urgent=1" className="min-h-12 px-2 flex items-center justify-center text-center rounded-input border border-brand text-brand text-sm font-semibold active:bg-brand-muted transition-colors duration-150">
              {t.heroCard.urgentTitle}
            </Link>
          </div>

          {/* Trust — phones: compact 2×2 card. md+: the payment story below. */}
          <div className="grid grid-cols-2 gap-x-4 gap-y-6 mt-5 p-5 bg-card rounded-panel md:hidden">
            {[
              { Icon: CreditCard, ...t.trustShort.charge },
              { Icon: Tag,        ...t.trustShort.pricing },
              { Icon: UserCheck,  ...t.trustShort.verified },
              { Icon: Shield,     ...t.trustShort.dispute },
            ].map(({ Icon, title, desc }) => (
              <div key={title} className="min-w-0">
                <Icon className="w-5 h-5 text-brand mb-2.5" strokeWidth={1.75} />
                <p className="text-sm font-semibold leading-snug text-ink">{title}</p>
                <p className="text-xs leading-relaxed text-ink-sub mt-0.5">{desc}</p>
              </div>
            ))}
            <p className="col-span-2 border-t border-border-dim pt-4 text-xs leading-relaxed text-ink-sub">
              {t.trustPanel.holdNote} {t.trustShort.stripe}
            </p>
          </div>

          <TrustPanel />
        </div>
      </section>

      {/* ── 3. How It Works ── */}
      <HowItWorks />

      {/* ── 4. Top-rated pros ── in the Find a pro page's palette, but on this
          page's canvas so there is no seam with the sections around it. */}
      <div className={cn(bodyFont.className, 'editorial bg-canvas pt-10 lg:pt-20')} style={{ '--color-canvas': '#f7f6f3' } as React.CSSProperties}>
        {sample && <SampleNotice />}
        <TopRated pros={topPros} total={totalPros} loading={prosLoading} />
      </div>

      {/* ── 5. Testimonials ──
          Real, visible customer reviews only (app/page.tsx). The section is
          omitted entirely until there are enough of them.
          One card design: horizontal snap-scroll on mobile, 3-up grid on desktop. */}
      {reviews.length > 0 && (
        <section className="py-10 md:py-24 bg-card overflow-hidden">
          <div className="max-w-7xl mx-auto">
            <div className="text-center mb-6 md:mb-14 px-4 sm:px-6 lg:px-8">
              <p className="text-2xs font-bold text-brand uppercase tracking-widest mb-2 md:mb-3">{t.testimonials.label}</p>
              <h2 className="text-2xl sm:text-3xl font-bold tracking-tight text-ink mb-2 md:mb-4">{t.testimonials.title}</h2>
              <p className="text-ink-sub text-sm md:text-base max-w-2xl mx-auto">{t.testimonials.subtitle}</p>
            </div>

            <div className="flex gap-4 overflow-x-auto scrollbar-none snap-x snap-mandatory px-4 sm:px-6 lg:px-8 pb-2 md:grid md:grid-cols-2 lg:grid-cols-3 md:gap-6 md:overflow-visible">
              {reviews.map((rv, idx) => (
                <motion.div
                  key={rv.id}
                  initial={{ opacity: 0, y: 20 }}
                  whileInView={{ opacity: 1, y: 0 }}
                  transition={{ delay: (idx % 3) * 0.1 }}
                  viewport={{ once: true }}
                  className="shrink-0 w-[82vw] max-w-[340px] md:w-auto md:max-w-none snap-start bg-card border border-border-dim rounded-panel p-6 flex flex-col shadow-card hover:shadow-elevated transition-shadow duration-250"
                >
                  <div className="flex gap-0.5 mb-4" aria-label={`${rv.rating}/5`}>
                    {Array.from({ length: rv.rating }).map((_, i) => (
                      <Star key={i} className="w-4 h-4 fill-caution text-caution" />
                    ))}
                  </div>
                  <p className="text-base leading-relaxed text-ink flex-1 mb-6">
                    &ldquo;{rv.quote}&rdquo;
                  </p>
                  <div className="flex items-center gap-3">
                    <Avatar name={rv.name} size="md" />
                    <div className="min-w-0">
                      <p className="text-sm font-bold text-ink leading-tight">{rv.name}</p>
                      {rv.category && (
                        <p className="text-xs text-ink-sub mt-0.5 truncate">{rv.category}</p>
                      )}
                    </div>
                  </div>
                </motion.div>
              ))}
            </div>

            <div className="flex justify-center mt-6">
              <Link
                href="/browse"
                className="inline-flex items-center gap-1 text-xs font-medium text-ink-sub hover:text-ink transition-colors duration-150"
              >
                {t.testimonials.seeMore}
                <ChevronRight className="w-3 h-3" />
              </Link>
            </div>
          </div>
        </section>
      )}

      {/* ── 6. Footer — one tree, responsive columns ── */}
      <footer className="bg-canvas border-t border-border-dim">
        <div className="max-w-7xl mx-auto px-6 lg:px-8 pt-10 pb-8 md:py-20">

          {/* Brand */}
          <div className="text-center mb-10 md:mb-14">
            <div className="flex items-center justify-center gap-2.5 mb-2 md:mb-3">
              <div className="w-8 h-8 bg-brand rounded-input flex items-center justify-center shrink-0">
                <AladdinIcon className="w-5 h-5 text-white" />
              </div>
              <span className="font-bold text-lg md:text-xl tracking-tight text-brand">Aladdin</span>
            </div>
            <p className="text-2xs md:text-xs font-semibold uppercase tracking-widest text-ink-dim">
              Trusted local professionals · Vilnius, Lithuania
            </p>
          </div>

          {/* Link columns */}
          <div className="grid grid-cols-2 md:grid-cols-4 gap-8 md:gap-10 mb-10 md:mb-14">
            <div>
              <h4 className="font-bold mb-4 md:mb-5 text-2xs uppercase tracking-widest text-ink-dim">{t.services.label}</h4>
              <ul className="space-y-3 text-sm">
                <li><Link href="/browse?category=plumber"     className="text-ink-sub hover:text-ink transition-colors duration-150">{t.categories.plumber}</Link></li>
                <li><Link href="/browse?category=electrician" className="text-ink-sub hover:text-ink transition-colors duration-150">{t.categories.electrician}</Link></li>
                <li><Link href="/browse?category=cleaning"    className="text-ink-sub hover:text-ink transition-colors duration-150">{t.categories.cleaning}</Link></li>
                <li><Link href="/browse?category=handyman"    className="text-ink-sub hover:text-ink transition-colors duration-150">{t.categories.handyman}</Link></li>
                <li><Link href="/browse?category=moving-help" className="text-ink-sub hover:text-ink transition-colors duration-150">{t.categories.movingHelp}</Link></li>
              </ul>
            </div>
            <div>
              <h4 className="font-bold mb-4 md:mb-5 text-2xs uppercase tracking-widest text-ink-dim">{t.footer.forProfessionals}</h4>
              <ul className="space-y-3 text-sm">
                <li><Link href="/for-pros"              className="text-ink-sub hover:text-ink transition-colors duration-150">{t.footer.joinAsAPro}</Link></li>
                <li><Link href="/for-pros#how-it-works" className="text-ink-sub hover:text-ink transition-colors duration-150">{t.footer.howItWorks}</Link></li>
                <li><Link href="/provider/onboarding"   className="text-ink-sub hover:text-ink transition-colors duration-150">Get Verified</Link></li>
              </ul>
            </div>
            <div>
              <h4 className="font-bold mb-4 md:mb-5 text-2xs uppercase tracking-widest text-ink-dim">Company</h4>
              <ul className="space-y-3 text-sm">
                <li><Link href="/about"   className="text-ink-sub hover:text-ink transition-colors duration-150">About Us</Link></li>
                <li><Link href="/support" className="text-ink-sub hover:text-ink transition-colors duration-150">{t.footer.support}</Link></li>
                <li><Link href="/terms"   className="text-ink-sub hover:text-ink transition-colors duration-150">Terms of Service</Link></li>
                <li><Link href="/privacy" className="text-ink-sub hover:text-ink transition-colors duration-150">Privacy Policy</Link></li>
              </ul>
            </div>
            <div>
              <h4 className="font-bold mb-4 md:mb-5 text-2xs uppercase tracking-widest text-ink-dim">{t.footer.forCustomers}</h4>
              <ul className="space-y-3 text-sm">
                <li><Link href="/browse"                className="text-ink-sub hover:text-ink transition-colors duration-150">{t.heroCard.findAProTitle}</Link></li>
                <li><Link href="/requests/new"          className="text-ink-sub hover:text-ink transition-colors duration-150">{t.heroCard.postRequestTitle}</Link></li>
                <li><Link href="/requests/new?urgent=1" className="text-ink-sub hover:text-ink transition-colors duration-150">{t.heroCard.urgentTitle}</Link></li>
                {signedIn ? (
                  <li><Link href={roleHome}             className="text-ink-sub hover:text-ink transition-colors duration-150">{t.nav.dashboard}</Link></li>
                ) : (
                  <>
                    <li><Link href="/login"             className="text-ink-sub hover:text-ink transition-colors duration-150">{t.nav.logIn}</Link></li>
                    <li><Link href="/register"          className="text-ink-sub hover:text-ink transition-colors duration-150">{t.nav.signUp}</Link></li>
                  </>
                )}
              </ul>
            </div>
          </div>

          {/* Bottom meta row */}
          <div className="pt-6 md:pt-8 border-t border-border-dim flex flex-col sm:flex-row items-center justify-between gap-4">
            <p className="text-2xs md:text-xs text-ink-dim">© 2026 {t.footer.copyright}</p>
            <LanguageSwitcher />
          </div>

        </div>
      </footer>

      {/* MobileNav resolves its own session and renders GUEST_TABS for a
          visitor, so it is unconditional — gating it on `session` hid the
          bottom nav (and its Find Pros / Log in tabs) from every guest. */}
      <MobileNav />
    </div>
  );
}
