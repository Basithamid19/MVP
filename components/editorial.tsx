'use client';

// Shared pieces of the editorial pages. See .editorial in app/globals.css.
import React from 'react';
import { BadgeCheck } from 'lucide-react';
import { serifFont } from '@/lib/home-fonts';
import { useLocale, useTranslation } from '@/lib/i18n';
import { cn } from '@/lib/utils';

/** Page/section headline in the display serif with one italic accent. */
export function SerifHeading({
  as: Tag = 'h2',
  title,
  accent,
  stacked = false,
  className,
  accentClassName,
}: {
  as?: 'h1' | 'h2' | 'h3';
  title: string;
  accent?: string;
  /** Put the accent on its own line. */
  stacked?: boolean;
  className?: string;
  accentClassName?: string;
}) {
  const { locale } = useLocale();
  return (
    <Tag
      style={{ fontVariationSettings: '"SOFT" 50' }}
      className={cn(serifFont(locale).className, 'text-[2.5rem] lg:text-[3.5rem] font-medium tracking-[-0.025em] leading-[1.08] text-balance text-ink', className)}
    >
      {title}
      {accent && <>{' '}<em className={cn('text-brand', stacked && 'block', accentClassName)}>{accent}</em></>}
    </Tag>
  );
}

export function VerifiedMark({ className }: { className?: string }) {
  const t = useTranslation();
  return <BadgeCheck role="img" aria-label={t.common.verified} className={cn('w-[1.125rem] h-[1.125rem] shrink-0 fill-brand text-card', className)} />;
}

/** Portrait, or plain initials on stone when the pro has no photo. */
export function ProPortrait({ name, src, className }: { name: string; src: string | null; className?: string }) {
  const [failed, setFailed] = React.useState<string | null>(null);
  const initials = name.split(/\s+/).map(w => w[0]).slice(0, 2).join('').toUpperCase();
  const box = 'w-14 h-14 rounded-full shrink-0';
  if (src && failed !== src) {
    return <img src={src} alt="" loading="lazy" onError={() => setFailed(src)} className={cn(box, 'object-cover bg-surface-alt', className)} />;
  }
  return <span aria-hidden="true" className={cn(box, 'flex items-center justify-center bg-tile-sand text-brand text-base font-medium', className)}>{initials}</span>;
}
