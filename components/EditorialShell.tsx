'use client';

import React from 'react';
import Link from 'next/link';
import { useSession } from 'next-auth/react';
import { ArrowRight } from 'lucide-react';
import CustomerMenuDrawer from '@/components/CustomerMenuDrawer';
import LanguageSwitcher from '@/components/LanguageSwitcher';
import MobileNav from '@/components/MobileNav';
import NotificationBell from '@/components/NotificationBell';
import { SerifHeading } from '@/components/editorial';
import { AladdinIcon } from '@/components/icons';
import { bodyFont, serifFont } from '@/lib/home-fonts';
import { useTranslation } from '@/lib/i18n';
import { cn } from '@/lib/utils';

// Mirrors middleware.ts HOME_BY_ROLE — where each role belongs.
const HOME_BY_ROLE: Record<string, string> = {
  CUSTOMER: '/dashboard',
  PROVIDER: '/provider/dashboard',
  ADMIN: '/admin/dashboard',
};

function Brand() {
  return (
    <Link href="/" className="flex items-center gap-2.5 shrink-0">
      <span className="w-8 h-8 rounded-input bg-brand flex items-center justify-center">
        <AladdinIcon className="w-5 h-5 text-white" />
      </span>
      {/* The wordmark is never translated, so it is Fraunces in every language. */}
      <span className={cn(serifFont('en').className, 'text-[1.375rem] font-medium tracking-[-0.02em] text-ink')}>Aladdin</span>
    </Link>
  );
}

function TopBar() {
  const t = useTranslation();
  const { data: session, status } = useSession();
  const signedIn = status === 'authenticated' && !!session?.user;
  const home = HOME_BY_ROLE[(session?.user as any)?.role] ?? '/dashboard';
  const links = [
    { href: '/#services', label: t.siteNav.services },
    { href: '/#top-rated', label: t.siteNav.topRated },
    { href: '/browse', label: t.siteNav.findAPro },
    { href: '/#how-it-works', label: t.siteNav.howItWorks },
  ];

  return (
    <header className="sticky top-0 z-50 bg-canvas/92 backdrop-blur-md border-b border-border">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 h-16 flex items-center justify-between gap-4 md:grid md:grid-cols-[1fr_auto_1fr]">
        <Brand />
        <nav aria-label="Main" className="hidden md:flex items-center gap-5 lg:gap-8 text-sm lg:text-base whitespace-nowrap">
          {links.map(({ href, label }) => (
            <Link key={href} href={href} className="py-2 text-ink-sub hover:text-ink transition-colors duration-150">{label}</Link>
          ))}
        </nav>
        <div className="flex items-center justify-end gap-2">
          <NotificationBell />
          <Link
            href={signedIn ? home : '/login'}
            className="hidden md:inline-flex items-center h-10 px-5 rounded-full bg-brand hover:bg-brand-dark text-white text-sm font-medium transition-colors duration-150"
          >
            {signedIn ? t.nav.dashboard : t.nav.logIn}
          </Link>
          {/* Phones: the tab bar carries log in, the drawer the rest. */}
          <CustomerMenuDrawer showOnMobile className="md:hidden" />
        </div>
      </div>
    </header>
  );
}

function ClosingBand() {
  const t = useTranslation();
  return (
    <section className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 pb-14 lg:pb-20">
      <div className="rounded-panel bg-tile-sand px-6 py-12 lg:px-16 lg:py-16 flex flex-col lg:flex-row lg:items-end justify-between gap-8">
        <SerifHeading title={t.closing.title} accent={t.closing.accent} className="max-w-[36rem]" />
        <div className="flex flex-wrap items-center gap-x-6 gap-y-3 shrink-0">
          <Link href="/requests/new" className="inline-flex items-center gap-2.5 h-13 px-7 rounded-full bg-brand hover:bg-brand-dark text-white text-base font-medium transition-colors duration-150">
            {t.heroCard.postRequestTitle} <ArrowRight className="w-4 h-4" />
          </Link>
          <Link href="/browse" className="py-3 text-base font-medium text-ink underline-offset-4 hover:underline">{t.closing.browse}</Link>
        </div>
      </div>
    </section>
  );
}

function QuietFooter() {
  const t = useTranslation();
  const links = [
    { href: '/for-pros', label: t.footer.joinAsAPro },
    { href: '/about', label: t.footer.about },
    { href: '/support', label: t.footer.support },
    { href: '/terms', label: t.footer.terms },
    { href: '/privacy', label: t.footer.privacy },
  ];
  return (
    <footer className="border-t border-border">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8 flex flex-wrap items-center justify-between gap-x-8 gap-y-5 text-sm text-ink-sub">
        <p>© 2026 {t.footer.copyright}</p>
        <nav aria-label="Footer" className="flex flex-wrap gap-x-6 gap-y-1">
          {links.map(({ href, label }) => (
            <Link key={href} href={href} className="py-1.5 hover:text-ink transition-colors duration-150">{label}</Link>
          ))}
        </nav>
        <LanguageSwitcher />
      </div>
    </footer>
  );
}

/** Header, closing band, footer and phone tab bar around an editorial page. */
export default function EditorialShell({ children }: { children: React.ReactNode }) {
  return (
    // overflow-x-clip, not hidden: hidden would make this the scroll container
    // and stop the header from sticking.
    <div className={cn(bodyFont.className, 'desktop-compact editorial min-h-screen bg-canvas overflow-x-clip pb-nav md:pb-0')}>
      <TopBar />
      <main>{children}</main>
      <ClosingBand />
      <QuietFooter />
      <MobileNav />
    </div>
  );
}
