'use client';

import { useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { ArrowRight, Search, Star } from 'lucide-react';
import { AvatarStack } from '@/components/ui';
import { bodyFont, serifFont } from '@/lib/home-fonts';
import { useLocale, useTranslation } from '@/lib/i18n';
import { cn } from '@/lib/utils';

/* Homepage hero — one job: search. No photo here; the service cards directly
 * below are the imagery. */
export default function HomeHero({
  ratingStat,
  faces,
}: {
  /** Real platform rating, or null when there isn't enough feedback yet. */
  ratingStat: { avg: number; count: number } | null;
  faces: { name: string }[];
}) {
  const t = useTranslation();
  const serif = serifFont(useLocale().locale);
  const router = useRouter();
  const [query, setQuery] = useState('');

  const onSearch = (e: React.FormEvent) => {
    e.preventDefault();
    const q = query.trim();
    router.push(q ? `/browse?q=${encodeURIComponent(q)}` : '/browse');
  };

  // On phones, Find Pros is in the tab bar and the other two follow the cards.
  const links = [
    { href: '/browse',                label: t.heroCard.findAProTitle },
    { href: '/requests/new',          label: t.heroCard.postRequestTitle },
    { href: '/requests/new?urgent=1', label: t.heroCard.urgentTitle },
  ];

  return (
    <section className={cn(bodyFont.className, 'bg-canvas')}>
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 pt-6 pb-9 md:pt-24 md:pb-20 md:text-center">
        <h1 className={cn(serif.className, 'max-w-3xl md:mx-auto text-[2.75rem] md:text-6xl lg:text-7xl font-medium tracking-[-0.025em] leading-[1.06] text-balance text-ink')}>
          {t.hero.headline}{' '}
          <em className="text-brand-deep">{t.hero.headlineHighlight}</em>
        </h1>

        <p className="max-w-[22rem] md:mx-auto mt-4 md:mt-6 text-base md:text-lg leading-relaxed text-balance text-ink-sub">
          <span className="md:hidden">{t.hero.subheadlineShort}</span>
          <span className="hidden md:inline">{t.hero.subheadline}</span>
        </p>

        <form
          onSubmit={onSearch}
          className="flex items-center gap-3 max-w-[37rem] md:mx-auto mt-7 md:mt-10 p-1.5 pl-5 md:p-2 md:pl-7 rounded-full bg-card border border-border shadow-card focus-within:border-brand transition-colors duration-150"
        >
          <Search className="w-5 h-5 text-ink-sub shrink-0" strokeWidth={1.75} />
          <input
            type="text"
            value={query}
            onChange={e => setQuery(e.target.value)}
            placeholder={t.hero.searchPlaceholder}
            aria-label={t.hero.searchPlaceholder}
            className="flex-1 min-w-0 bg-transparent text-ink placeholder:text-ink-sub outline-none text-base md:text-lg"
          />
          <button
            type="submit"
            aria-label={t.hero.search}
            className="shrink-0 w-12 h-12 md:w-auto md:h-13 md:px-7 flex items-center justify-center rounded-full bg-brand-deep hover:bg-brand text-white text-lg font-medium transition-colors duration-150"
          >
            <ArrowRight className="w-5 h-5 md:hidden" />
            <span className="hidden md:inline">{t.hero.search}</span>
          </button>
        </form>

        <ul className="hidden md:flex justify-center items-center mt-5 text-lg">
          {links.map(({ href, label }, i) => (
            <li key={href} className="flex items-center">
              {i > 0 && <span aria-hidden="true" className="w-1 h-1 rounded-full bg-border" />}
              <Link
                href={href}
                className={cn('px-4 py-2 underline-offset-4 hover:underline', i === 0 ? 'font-medium text-brand-deep' : 'text-ink-sub hover:text-ink')}
              >
                {label}
              </Link>
            </li>
          ))}
        </ul>

        {ratingStat && (
          <div className="hidden md:flex items-center justify-center gap-3 mt-4">
            {faces.length > 0 && <AvatarStack people={faces} size="sm" />}
            <p className="flex items-center gap-1 text-sm text-ink-sub">
              <Star className="w-4 h-4 text-caution fill-caution" />
              <span className="text-ink font-semibold">{ratingStat.avg.toFixed(1)}</span>
              <span>· {ratingStat.count} {t.meetPros.reviews}</span>
            </p>
          </div>
        )}
      </div>
    </section>
  );
}
