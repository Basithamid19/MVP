'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import MobileNav from '@/components/MobileNav';
import HomeHero from '@/components/HomeHero';
import HowItWorks from '@/components/HowItWorks';
import ServiceGrid from '@/components/ServiceGrid';
import TrustPanel from '@/components/TrustPanel';
import { motion } from 'motion/react';
import { useSession } from 'next-auth/react';
import {
  Star, ShieldCheck,
  ArrowRight, Clock,
  ChevronRight,
  Shield, CreditCard, Tag, UserCheck,
  Wrench, Hammer,
} from 'lucide-react';
import { buttonVariants, Avatar } from '@/components/ui';
import { avatarUrl } from '@/lib/avatar';
import { AladdinIcon, BroomIcon, ElectricianIcon } from '@/components/icons';
import { useTranslation } from '@/lib/i18n';
import LanguageSwitcher from '@/components/LanguageSwitcher';
import CustomerMenuDrawer from '@/components/CustomerMenuDrawer';

/* ─── Imagery ───────────────────────────────────────────────────────────────
 * Every photo on this page is unique — a repeated stock image is the fastest
 * way to look like a template. `u()` builds a consistently-cropped Unsplash
 * URL; `fallbackPhoto()` is the onError escape hatch (stable per-seed picsum)
 * so a card/hero is never blank if a remote photo disappears.
 *
 * NOTE: images.unsplash.com is deliberately NOT in next.config.ts
 * remotePatterns, so these stay plain <img> with explicit width/height +
 * lazy loading rather than next/image (which would 400 at runtime).
 * ────────────────────────────────────────────────────────────────────────── */
const u = (id: string, w = 600) =>
  `https://images.unsplash.com/${id}?q=80&w=${w}&auto=format&fit=crop`;

const fallbackPhoto = (seed: string, w: number, h: number) =>
  `https://picsum.photos/seed/${seed}/${w}/${h}`;

const onPhotoError = (seed: string, w: number, h: number) =>
  (e: React.SyntheticEvent<HTMLImageElement>) => {
    const img = e.currentTarget;
    const fb = fallbackPhoto(seed, w, h);
    if (img.src !== fb) img.src = fb;
  };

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
  reviews = [],
  ratingStat = null,
}: {
  initialTopPros?: any[];
  reviews?:        HomeReview[];
  ratingStat?:     HomeRatingStat | null;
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
      .then(d => { if (Array.isArray(d)) setTopPros(d.slice(0, 4)); })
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
      <section className="bg-canvas pb-10 md:pb-16">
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

      {/* Photo break */}
      <div className="relative w-full aspect-[3/2] sm:aspect-[16/5] overflow-hidden bg-surface-alt">
        <img
          src={u('photo-1621905251189-08b45d6a269e', 1400)}
          alt="A professional finishing a job in Vilnius"
          width={1400}
          height={437}
          loading="lazy"
          onError={onPhotoError('aladdin-photo-break', 1400, 437)}
          className="w-full h-full object-cover"
        />
        <div className="absolute inset-0 bg-gradient-to-t from-ink/25 via-transparent to-transparent" />
      </div>

      {/* ── 4. Top Rated Professionals ── */}
      <section className="py-8 lg:py-24 bg-canvas overflow-hidden">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 mb-5 lg:mb-12 flex items-end justify-between">
          <div>
            <p className="text-2xs font-bold text-brand uppercase tracking-widest mb-2">{t.meetPros.label}</p>
            <h2 className="text-2xl sm:text-3xl font-bold tracking-tight text-ink">{t.meetPros.title}</h2>
          </div>
          <Link href="/browse" className="hidden sm:flex items-center gap-1 text-sm font-bold text-brand hover:text-brand-dark transition-colors duration-150">
            {t.meetPros.viewAll} <ArrowRight className="w-4 h-4" />
          </Link>
        </div>

        <div className="flex gap-4 lg:gap-6 overflow-x-auto scrollbar-none snap-x snap-mandatory px-4 sm:px-6 lg:px-8 max-w-7xl mx-auto pb-8">
          {prosLoading ? (
            Array.from({ length: 4 }).map((_, idx) => (
              <div key={idx} className="shrink-0 w-[75vw] sm:w-[300px] snap-start rounded-panel overflow-hidden animate-pulse bg-card shadow-card border border-border-dim">
                <div className="h-48 bg-surface-alt" />
                <div className="p-5 space-y-3">
                  <div className="h-5 bg-surface-alt rounded-chip w-32" />
                  <div className="h-4 bg-surface-alt rounded-chip w-20" />
                  <div className="h-10 bg-surface-alt rounded-input mt-4 w-full" />
                </div>
              </div>
            ))
          ) : topPros.length > 0 ? (
            topPros.map((pro) => {
              const responseTime = pro.responseTime
                ? pro.responseTime.replace(/^usually responds in\s*/i, '')
                : null;
              const categoryName = pro.categories?.[0]?.name ?? t.providerProfile.professionalFallback;
              // A rating is only shown once customers have left visible reviews.
              const hasReviews = (pro._count?.reviews ?? 0) > 0;
              return (
                <Link
                  key={pro.id}
                  href={`/providers/${pro.id}`}
                  className="group shrink-0 w-[75vw] sm:w-[300px] snap-start rounded-panel overflow-hidden bg-card shadow-card hover:shadow-elevated border border-border-dim hover:border-brand/30 transition-all duration-250 flex flex-col"
                >
                  {/* Photo section */}
                  <div className="relative h-48 bg-surface-alt shrink-0 overflow-hidden">
                    <img
                      src={pro.user?.image || avatarUrl(pro.user?.name, 300)}
                      alt={pro.user?.name}
                      loading="lazy"
                      className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-400"
                    />
                    <div className="absolute inset-0 bg-gradient-to-t from-ink/80 via-ink/20 to-transparent" />

                    {/* Category pill */}
                    <div className="absolute top-4 left-4">
                      <span className="text-3xs font-bold text-white bg-ink/40 backdrop-blur-md px-3 py-1.5 rounded-full uppercase tracking-widest">
                        {categoryName}
                      </span>
                    </div>

                    {/* Verified badge */}
                    {pro.isVerified && (
                      <div className="absolute top-4 right-4 w-8 h-8 bg-card/90 backdrop-blur-md rounded-full flex items-center justify-center shadow-card">
                        <ShieldCheck className="w-4 h-4 text-trust" />
                      </div>
                    )}

                    {/* Name & Rating */}
                    <div className="absolute bottom-4 left-4 right-4">
                      <p className="font-bold text-xl text-white leading-tight truncate mb-1.5">{pro.user?.name}</p>
                      <div className="flex items-center gap-1.5">
                        {hasReviews ? (
                          <>
                            <Star className="w-4 h-4 text-caution fill-caution" />
                            <span className="text-sm font-bold text-white">{pro.ratingAvg.toFixed(1)}</span>
                          </>
                        ) : (
                          <span className="text-sm font-bold text-white">{t.meetPros.noReviewsYet}</span>
                        )}
                        <span className="text-xs text-white/70">· {pro.completedJobs ?? 0} {t.meetPros.jobs}</span>
                      </div>
                    </div>
                  </div>

                  {/* Info section */}
                  <div className="p-4 sm:p-5 flex flex-col flex-1 bg-card">
                    {responseTime && (
                      <div className="flex items-center gap-2 text-xs font-medium text-ink-sub mb-4 sm:mb-5">
                        <Clock className="w-4 h-4 text-ink-dim shrink-0" />
                        <span>Responds in {responseTime}</span>
                      </div>
                    )}
                    <div className="mt-auto w-full flex items-center justify-center gap-2 bg-brand text-white text-sm font-bold py-3 sm:py-3.5 rounded-input group-hover:bg-brand-dark transition-colors duration-150">
                      {t.meetPros.viewProfile} <ChevronRight className="w-4 h-4" />
                    </div>
                  </div>
                </Link>
              );
            })
          ) : (
            [
              { name: 'Electricians', slug: 'electrician', icon: ElectricianIcon },
              { name: 'Plumbers',     slug: 'plumber',     icon: Wrench },
              { name: 'Cleaners',     slug: 'cleaning',    icon: BroomIcon },
              { name: 'Handymen',     slug: 'handyman',    icon: Hammer },
            ].map((cat) => {
              const Icon = cat.icon;
              return (
                <Link
                  key={cat.slug}
                  href={`/browse?category=${cat.slug}`}
                  className="group shrink-0 w-[75vw] sm:w-[300px] snap-start rounded-panel overflow-hidden bg-card shadow-card hover:shadow-elevated border border-border-dim p-6 flex flex-col transition-all duration-250"
                >
                  <div className="w-16 h-16 bg-surface-alt rounded-card flex items-center justify-center mb-5 shrink-0 group-hover:scale-110 transition-transform duration-250">
                    <Icon className="w-8 h-8 text-ink-sub" strokeWidth={1.5} />
                  </div>
                  <p className="font-bold text-lg text-ink mb-2">{cat.name}</p>
                  <p className="text-sm text-ink-sub mb-6">{t.browse.subtitle}</p>
                  <div className="mt-auto pt-5 border-t border-border-dim">
                    <span className="text-sm font-bold text-brand flex items-center gap-1 group-hover:gap-2 transition-all duration-150">
                      {t.meetPros.viewAll} <ChevronRight className="w-4 h-4" />
                    </span>
                  </div>
                </Link>
              );
            })
          )}
        </div>

        {/* Mobile See All link */}
        <div className="px-4 sm:hidden mt-2">
          <Link href="/browse" className={buttonVariants({ variant: 'secondary', size: 'lg' }) + ' w-full'}>
            {t.meetPros.viewAll} <ArrowRight className="w-4 h-4" />
          </Link>
        </div>
      </section>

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
