'use client';

import Link from 'next/link';
import { ArrowUpRight } from 'lucide-react';
import { serifFont } from '@/lib/home-fonts';
import { useLocale, useTranslation } from '@/lib/i18n';
import { cn } from '@/lib/utils';

/* One data row drives every breakpoint: plain photo tiles in two columns on
 * phones, white cards from md, and from lg a 7/5 pair over four small ones.
 * Photo heights stay short so the lead card doesn't push the rest off the
 * first screen. Photos live at /images/services/<cardKey>.jpg; copy comes from
 * t.serviceCards; priceFrom is in EUR. Classes are written out in full because
 * Tailwind scans source text. */
const SERVICES = [
  { slug: 'plumber',            cardKey: 'plumbing',   priceFrom: 40, span: 'lg:col-span-7', large: true  },
  { slug: 'cleaning',           cardKey: 'cleaning',   priceFrom: 30, span: 'lg:col-span-5', large: true  },
  { slug: 'electrician',        cardKey: 'electrical', priceFrom: 45, span: 'lg:col-span-3', large: false },
  { slug: 'handyman',           cardKey: 'repairs',    priceFrom: 35, span: 'lg:col-span-3', large: false },
  { slug: 'moving-help',        cardKey: 'logistics',  priceFrom: 50, span: 'lg:col-span-3', large: false },
  { slug: 'furniture-assembly', cardKey: 'assembly',   priceFrom: 40, span: 'lg:col-span-3', large: false },
] as const;

export default function ServiceGrid() {
  const t = useTranslation();
  const serif = serifFont(useLocale().locale);

  return (
    <div className={"grid grid-cols-2 gap-x-3.5 gap-y-6 md:gap-6 lg:grid-cols-12"}>
      {SERVICES.map(({ slug, cardKey, priceFrom, span, large }) => {
        const { title, desc } = t.serviceCards[cardKey];
        return (
          <Link
            key={slug}
            href={`/requests/new?category=${slug}`}
            className={cn('group min-w-0 flex flex-col md:rounded-panel md:overflow-hidden md:bg-card md:border md:border-border md:hover:shadow-elevated transition-shadow duration-250', span)}
          >
            <div className={cn('w-full aspect-[4/3] overflow-hidden rounded-card md:rounded-none bg-surface-alt', large ? 'lg:aspect-auto lg:h-[18rem]' : 'lg:aspect-auto lg:h-[11rem]')}>
              <img
                src={`/images/services/${cardKey}.jpg`}
                alt=""
                className={cn('w-full h-full object-cover group-hover:scale-[1.02] transition-transform duration-400', large && 'lg:object-[50%_62%]')}
              />
            </div>

            <div className={cn('flex-1 flex flex-col pt-2.5 md:px-6 md:pt-5 md:pb-5', large && 'lg:flex-row lg:items-end lg:justify-between lg:gap-6 lg:px-7 lg:pt-5 lg:pb-6')}>
              <div className="min-w-0">
                <h3 className={cn(serif.className, 'text-lg md:text-xl font-medium tracking-[-0.01em] leading-tight text-ink', large && 'lg:text-2xl')}>{title}</h3>
                <p className="hidden md:block mt-1 text-base leading-normal text-ink-sub">{desc}</p>
              </div>
              {!large && <div aria-hidden="true" className="hidden lg:block mt-auto mb-4 pt-4 border-b border-border" />}
              <div className={cn('flex items-center justify-between gap-4 mt-1 md:mt-auto md:pt-4 lg:mt-0 lg:pt-0', large && 'lg:shrink-0')}>
                <span className="text-sm md:text-base tabular-nums text-ink-sub md:font-medium md:text-brand">{t.services.priceFrom} €{priceFrom}</span>
                <span aria-hidden="true" className="hidden md:flex w-9 h-9 rounded-full border border-border text-ink items-center justify-center group-hover:border-brand group-hover:bg-brand group-hover:text-white transition-colors duration-150">
                  <ArrowUpRight className="w-4 h-4" strokeWidth={1.75} />
                </span>
              </div>
            </div>
          </Link>
        );
      })}
    </div>
  );
}
