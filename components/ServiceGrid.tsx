'use client';

import Link from 'next/link';
import { ArrowUpRight } from 'lucide-react';
import { bodyFont, serifFont } from '@/lib/home-fonts';
import { useLocale, useTranslation } from '@/lib/i18n';
import { cn } from '@/lib/utils';

/* One data row drives every breakpoint: plain photo tiles in two columns on
 * phones, white cards from md, and from lg a wide pair over four small ones.
 * Photos keep their own shape at lg (plumbing is 16:9, the rest 4:3), so the
 * grid narrows with the window height instead of cropping them. Photos live at
 * /images/services/<cardKey>.jpg; copy comes from t.serviceCards; priceFrom is
 * in EUR. Classes are written out in full because Tailwind scans source text. */
const SERVICES = [
  { slug: 'plumber',            cardKey: 'plumbing',   priceFrom: 40, span: 'lg:col-span-7 lg:row-span-2 lg:grid lg:grid-rows-subgrid lg:gap-0', photo: 'lg:aspect-[13/7]',       large: true  },
  // The pair shares its photo and text rows (subgrid): plumbing sets the photo
  // height and cleaning fills it, even when a description wraps.
  { slug: 'cleaning',           cardKey: 'cleaning',   priceFrom: 30, span: 'lg:col-span-5 lg:row-span-2 lg:grid lg:grid-rows-subgrid lg:gap-0', photo: 'lg:aspect-auto', large: true  },
  { slug: 'electrician',        cardKey: 'electrical', priceFrom: 45, span: 'lg:col-span-3', photo: '',                       large: false },
  { slug: 'handyman',           cardKey: 'repairs',    priceFrom: 35, span: 'lg:col-span-3', photo: '',                       large: false },
  { slug: 'moving-help',        cardKey: 'logistics',  priceFrom: 50, span: 'lg:col-span-3', photo: '',                       large: false },
  { slug: 'furniture-assembly', cardKey: 'assembly',   priceFrom: 40, span: 'lg:col-span-3', photo: '',                       large: false },
] as const;

export default function ServiceGrid() {
  const t = useTranslation();
  const serif = serifFont(useLocale().locale);

  return (
    <div className={cn(bodyFont.className, 'grid grid-cols-2 gap-x-3.5 gap-y-6 md:gap-6 lg:gap-4 lg:grid-cols-12 lg:mx-auto lg:max-w-[clamp(56rem,91vh,76rem)]')}>
      {SERVICES.map(({ slug, cardKey, priceFrom, span, photo, large }) => {
        const { title, desc } = t.serviceCards[cardKey];
        return (
          <Link
            key={slug}
            href={`/requests/new?category=${slug}`}
            className={cn('group min-w-0 flex flex-col md:rounded-panel md:overflow-hidden md:bg-card md:border md:border-border md:hover:shadow-elevated transition-shadow duration-250', span)}
          >
            <div className={cn('relative w-full aspect-[4/3] overflow-hidden rounded-card md:rounded-none bg-surface-alt', photo)}>
              <img
                src={`/images/services/${cardKey}.jpg`}
                alt=""
                className="absolute inset-0 w-full h-full object-cover group-hover:scale-[1.02] transition-transform duration-400"
              />
            </div>

            <div className={cn('flex flex-col pt-2.5 md:px-6 md:pt-5 md:pb-5', large ? 'flex-1 lg:flex-row lg:items-end lg:justify-between lg:gap-3 lg:px-5 lg:pt-4 lg:pb-4' : 'flex-1 lg:px-4 lg:pt-3 lg:pb-3')}>
              <div className={cn('min-w-0', large && 'lg:self-start')}>
                <h3 className={cn(serif.className, 'text-lg md:text-xl font-medium tracking-[-0.01em] leading-tight text-ink', large && 'lg:text-2xl')}>{title}</h3>
                <p className={cn('hidden md:block mt-1 text-base leading-normal text-ink-sub', !large && 'lg:hidden')}>{desc}</p>
              </div>
              <div className={cn('flex items-center justify-between gap-4 mt-1 md:mt-auto md:pt-5 lg:pt-2', large && 'lg:mt-0 lg:pt-0 lg:shrink-0')}>
                <span className="text-sm md:text-base text-ink-sub md:font-medium md:text-brand-deep">{t.services.priceFrom} €{priceFrom}</span>
                <span aria-hidden="true" className="hidden md:flex w-9 h-9 rounded-full bg-canvas text-ink items-center justify-center group-hover:bg-brand-deep group-hover:text-white transition-colors duration-150">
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
