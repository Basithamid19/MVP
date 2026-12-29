'use client';

import { useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { ArrowRight, Search, Star } from 'lucide-react';
import { SerifHeading } from '@/components/editorial';
import { useTranslation } from '@/lib/i18n';
import { cn } from '@/lib/utils';

/* Homepage hero — one job: search. No photo here; the service cards directly
 * below are the imagery. */
export default function HomeHero({
  ratingStat,
}: {
  /** Real platform rating, or null when there isn't enough feedback yet. */
  ratingStat: { avg: number; count: number } | null;
}) {
  const t = useTranslation();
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
    <section>
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 pt-6 pb-9 md:pt-24 md:pb-16 md:text-center">
        <SerifHeading
          as="h1"
          title={t.hero.headline}
          accent={t.hero.headlineHighlight}
          className="max-w-3xl md:mx-auto text-[2.75rem] md:text-6xl lg:text-7xl leading-[1.06]"
        />
        <p className="max-w-[27rem] md:mx-auto mt-4 md:mt-6 text-base md:text-lg leading-relaxed text-balance text-ink-sub">{t.hero.subheadline}</p>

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
            className="shrink-0 w-12 h-12 md:w-auto md:h-13 md:px-7 flex items-center justify-center rounded-full bg-brand hover:bg-brand-dark text-white text-lg font-medium transition-colors duration-150"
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
                className={cn('px-4 py-2 underline-offset-4 hover:underline', i === 0 ? 'font-medium text-brand' : 'text-ink-sub hover:text-ink')}
              >
                {label}
              </Link>
            </li>
          ))}
        </ul>

        {ratingStat && (
          <div className="hidden md:flex items-center justify-center gap-3 mt-4">
            <p className="flex items-center gap-1 text-sm tabular-nums text-ink-sub">
              <Star className="w-4 h-4 text-brand fill-brand" />
              <span className="text-ink font-semibold">{ratingStat.avg.toFixed(1)}</span>
              <span>· {ratingStat.count} {t.meetPros.reviews}</span>
            </p>
          </div>
        )}
      </div>
    </section>
  );
}
