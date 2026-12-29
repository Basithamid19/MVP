'use client';

import { DM_Sans, Plus_Jakarta_Sans } from 'next/font/google';
import { motion } from 'motion/react';
import { Check, Lock, ShieldCheck, Tag, UserCheck } from 'lucide-react';
import { CUSTOMER_FEE_RATE, feeBreakdown } from '@/lib/fees';
import { useTranslation } from '@/lib/i18n';
import { cn } from '@/lib/utils';

/* ─── Trust panel (md+) ─────────────────────────────────────────────────────
 * Shows the payment lifecycle on one worked example instead of claiming trust.
 * Amounts come from lib/fees.ts — the same maths the payment code charges —
 * and every step mirrors lib/booking-lifecycle.ts. Keep the hold note: the
 * hold IS captured on a late cancellation or customer no-show.
 *
 * This panel has its own type pairing (Plus Jakarta Sans + DM Sans); the rest
 * of the app is Manrope. Below the fold, so neither font is preloaded.
 * ────────────────────────────────────────────────────────────────────────── */
const display = Plus_Jakarta_Sans({ subsets: ['latin', 'latin-ext'], display: 'swap', preload: false });
const body = DM_Sans({ subsets: ['latin', 'latin-ext'], display: 'swap', preload: false });

const EXAMPLE = feeBreakdown(80);
const FEE_PERCENT = Math.round(CUSTOMER_FEE_RATE * 100);
const eur = (n: number) => `€${Number.isInteger(n) ? n : n.toFixed(2)}`;

export default function TrustPanel() {
  const t = useTranslation();
  const p = t.trustPanel;
  const points = [
    { Icon: UserCheck,   ...p.verified },
    { Icon: Tag,         ...p.pricing },
    { Icon: ShieldCheck, ...p.dispute },
  ];
  const steps = [
    { ...p.stepBook, amount: eur(EXAMPLE.holdAmount),    note: p.held },
    { ...p.stepJob,  amount: eur(0),                     note: p.charged },
    { ...p.stepDone, amount: eur(EXAMPLE.customerTotal), note: p.charged },
  ];

  return (
    <motion.div
      initial={{ opacity: 0, y: 20 }}
      whileInView={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.4 }}
      viewport={{ once: true }}
      className={cn(
        body.className,
        'relative isolate overflow-hidden hidden md:grid lg:grid-cols-[minmax(0,1fr)_minmax(0,420px)] xl:grid-cols-[minmax(0,1fr)_minmax(0,472px)]',
        'gap-12 xl:gap-20 items-center mt-16 p-10 xl:p-16 rounded-panel bg-brand-deep text-white shadow-elevated',
      )}
    >
      {/* Soft light from the top-left, falling off to the bottom-right */}
      <div
        aria-hidden="true"
        className="absolute inset-0 -z-10 bg-[radial-gradient(ellipse_at_top_left,rgb(255_255_255/0.09),transparent_55%),radial-gradient(ellipse_at_bottom_right,rgb(0_0_0/0.28),transparent_45%)]"
      />

      <div>
        {/* text-white is required: the base layer sets every heading to ink */}
        <h2 className={cn(display.className, 'text-5xl lg:text-[2.5rem] xl:text-[3.5rem] font-semibold tracking-[-0.045em] leading-[1.03] text-white')}>
          <span className="block">{p.title1}</span>
          <span className="block">{p.title2}</span>
        </h2>
        <p className="text-base xl:text-lg leading-relaxed text-white/80 max-w-[510px] mt-5">{p.desc}</p>

        <ul className="grid gap-7 mt-10 pt-9 border-t border-white/15">
          {points.map(({ Icon, title, desc }) => (
            <li key={title} className="flex items-center gap-4">
              <span className="w-10 h-10 rounded-input bg-white/8 border border-white/12 flex items-center justify-center shrink-0">
                <Icon className="w-[18px] h-[18px] text-white" strokeWidth={1.75} />
              </span>
              <div>
                <p className={cn(display.className, 'text-base font-semibold tracking-[-0.02em] leading-snug')}>{title}</p>
                <p className="text-sm leading-relaxed text-white/80">{desc}</p>
              </div>
            </li>
          ))}
        </ul>
      </div>

      <div className="bg-card text-ink rounded-panel p-6 xl:p-8 shadow-float">
        <div className="flex items-center justify-between gap-4 pb-6 border-b border-border">
          <div>
            <p className="text-sm text-ink-sub">{p.exampleLabel}</p>
            <p className={cn(display.className, 'text-xl font-semibold tracking-[-0.03em] mt-1')}>{p.exampleTitle}</p>
          </div>
          <img
            src="/images/services/plumbing.jpg"
            alt=""
            width={64}
            height={64}
            loading="lazy"
            className="w-16 h-16 rounded-card object-cover shrink-0"
          />
        </div>

        <ol className="mt-6">
          {steps.map(({ title, desc, amount, note }, idx) => {
            const last = idx === steps.length - 1;
            return (
              <li key={title} className={cn('relative flex gap-3.5 px-2.5 py-2.5', last && 'rounded-input bg-canvas')}>
                {!last && <span aria-hidden="true" className="absolute left-[21px] top-[38px] bottom-0 w-px bg-brand/40" />}
                <span
                  aria-hidden="true"
                  className={cn(
                    'w-6 h-6 mt-1 rounded-full flex items-center justify-center shrink-0',
                    last ? 'bg-brand-deep ring-4 ring-brand-muted' : 'bg-brand-muted text-brand-deep',
                  )}
                >
                  {last ? <span className="w-2 h-2 rounded-full bg-card" /> : <Check className="w-3.5 h-3.5" />}
                </span>
                <div className="flex-1 min-w-0">
                  <p className={cn('text-base leading-6', last ? 'font-semibold' : 'font-medium')}>{title}</p>
                  <p className="text-sm text-ink-sub">{desc}</p>
                </div>
                <div className="text-right shrink-0">
                  <p className={cn('text-base leading-6 font-medium', last && 'font-semibold text-brand-deep')}>{amount}</p>
                  <p className="text-sm text-ink-sub">{note}</p>
                </div>
              </li>
            );
          })}
        </ol>

        <dl className="mt-5 px-5 py-4 rounded-card bg-canvas text-sm text-ink-sub">
          <div className="flex justify-between gap-4 py-1.5"><dt>{p.price}</dt><dd className="font-medium text-ink">{eur(EXAMPLE.price)}</dd></div>
          <div className="flex justify-between gap-4 py-1.5"><dt>{p.fee} ({FEE_PERCENT}%)</dt><dd className="font-medium text-ink">{eur(EXAMPLE.fee)}</dd></div>
          <div className="flex justify-between gap-4 py-3 my-2 border-y border-border text-base font-semibold text-ink"><dt>{p.total}</dt><dd>{eur(EXAMPLE.customerTotal)}</dd></div>
          <div className="flex justify-between gap-4 pt-1.5">
            <dt>{p.holdReleased.replace('{amount}', eur(EXAMPLE.holdAmount))}</dt>
            <dd className="font-medium text-brand-deep shrink-0">{p.due.replace('{amount}', eur(EXAMPLE.customerTotal))}</dd>
          </div>
        </dl>

        <div className="mt-5 pt-4 border-t border-border text-xs leading-relaxed text-ink-sub">
          <p>{p.holdNote}</p>
          <p className="flex gap-1.5 mt-1.5">
            <Lock className="w-3.5 h-3.5 mt-0.5 shrink-0" strokeWidth={1.75} aria-hidden="true" />
            <span>{t.trustShort.stripe}</span>
          </p>
        </div>
      </div>
    </motion.div>
  );
}
