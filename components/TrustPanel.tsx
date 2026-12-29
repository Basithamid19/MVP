'use client';

import { useState } from 'react';
import { Check, CreditCard, Lock, Shield, ShieldCheck, Tag, UserCheck } from 'lucide-react';
import { CUSTOMER_FEE_RATE } from '@/lib/fees';
import { EXAMPLE, eur } from '@/lib/home-example';
import { SerifHeading } from '@/components/editorial';
import { serifFont } from '@/lib/home-fonts';
import { useLocale, useTranslation } from '@/lib/i18n';
import { cn } from '@/lib/utils';

/* ─── Trust panel (md+) ─────────────────────────────────────────────────────
 * Shows the payment lifecycle on one worked example instead of claiming trust.
 * Amounts come from lib/fees.ts — the same maths the payment code charges —
 * and every step mirrors lib/booking-lifecycle.ts. Keep the hold note: the
 * hold IS captured on a late cancellation or customer no-show.
 * ────────────────────────────────────────────────────────────────────────── */
const FEE_PERCENT = Math.round(CUSTOMER_FEE_RATE * 100);

export default function TrustPanel() {
  const t = useTranslation();
  const { locale } = useLocale();
  const p = t.trustPanel;
  const [stage, setStage] = useState(2);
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

  const stageNotes = [p.stage1, p.stage2, p.stage3].map(n =>
    n.replace('{hold}', eur(EXAMPLE.holdAmount)).replace('{total}', eur(EXAMPLE.customerTotal)));
  const phonePoints = [
    { Icon: CreditCard, ...t.trustShort.charge },
    { Icon: Tag,        ...t.trustShort.pricing },
    { Icon: UserCheck,  ...t.trustShort.verified },
    { Icon: Shield,     ...t.trustShort.dispute },
  ];

  return (
    <>
      {/* Phones: compact 2×2 card. */}
      <div className="grid grid-cols-2 gap-x-4 gap-y-6 p-5 bg-card border border-border rounded-panel md:hidden">
        {phonePoints.map(({ Icon, title, desc }) => (
          <div key={title} className="min-w-0">
            <Icon className="w-5 h-5 text-brand mb-2.5" strokeWidth={1.75} />
            <p className="text-sm font-semibold leading-snug text-ink">{title}</p>
            <p className="text-xs leading-relaxed text-ink-sub mt-0.5">{desc}</p>
          </div>
        ))}
        <p className="col-span-2 border-t border-border pt-4 text-xs leading-relaxed text-ink-sub">{p.holdNote} {t.trustShort.stripe}</p>
      </div>

      <div
        className={cn(
          'relative isolate overflow-hidden hidden md:grid lg:grid-cols-[minmax(0,1fr)_minmax(0,26.25rem)] xl:grid-cols-[minmax(0,1fr)_minmax(0,29.5rem)]',
          'gap-12 xl:gap-20 items-center p-10 xl:p-16 rounded-panel bg-brand text-white',
        )}
      >
        {/* Soft light from the top-left, falling off to the bottom-right */}
        <div
          aria-hidden="true"
          className="absolute inset-0 -z-10 bg-[radial-gradient(ellipse_at_top_left,rgb(255_255_255/0.09),transparent_55%),radial-gradient(ellipse_at_bottom_right,rgb(0_0_0/0.28),transparent_45%)]"
        />

        <div>
          <SerifHeading
            title={p.title1}
            accent={p.title2}
            stacked
            className="text-5xl lg:text-[2.625rem] xl:text-[3.5rem] text-canvas"
            accentClassName="text-canvas"
          />
          <p className="text-base xl:text-lg leading-relaxed text-white/80 max-w-[32rem] mt-5">{p.desc}</p>

          <ul className="grid gap-7 mt-10 pt-9 border-t border-white/15">
            {points.map(({ Icon, title, desc }) => (
              <li key={title} className="flex items-center gap-4">
                <span className="w-10 h-10 rounded-input bg-white/8 border border-white/12 flex items-center justify-center shrink-0">
                  <Icon className="w-[1.125rem] h-[1.125rem] text-white" strokeWidth={1.75} />
                </span>
                <div>
                  <p className="text-base font-medium leading-snug">{title}</p>
                  <p className="text-sm leading-relaxed text-white/80">{desc}</p>
                </div>
              </li>
            ))}
          </ul>
        </div>

        <div className="bg-card text-ink rounded-panel p-6 xl:p-8 shadow-elevated">
          <div className="flex items-center justify-between gap-4 pb-6 border-b border-border">
            <div>
              <p className="text-sm text-ink-sub">{p.exampleLabel}</p>
              <p className={cn(serifFont(locale).className, 'text-2xl font-medium tracking-[-0.015em] mt-1')}>{p.exampleTitle}</p>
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

          <ol className="mt-5">
            {steps.map(({ title, desc, amount, note }, idx) => {
              const on = idx === stage;
              const last = idx === steps.length - 1;
              return (
                <li key={title} className="relative">
                  <button
                    type="button"
                    aria-pressed={on}
                    onClick={() => setStage(idx)}
                    className={cn('w-full flex gap-3.5 px-2.5 py-2.5 rounded-input text-left transition-colors duration-150', on ? 'bg-canvas' : 'hover:bg-canvas/60')}
                  >
                    <span
                      aria-hidden="true"
                      className={cn('w-6 h-6 mt-1 rounded-full flex items-center justify-center shrink-0', on ? 'bg-brand ring-4 ring-brand-muted' : idx < stage ? 'bg-brand-muted text-brand' : 'bg-card border border-border')}
                    >
                      {on ? <span className="w-2 h-2 rounded-full bg-card" /> : idx < stage && <Check className="w-3.5 h-3.5" />}
                    </span>
                    <span className="flex-1 min-w-0">
                      <span className={cn('block text-base leading-6', on ? 'font-semibold' : 'font-medium')}>{title}</span>
                      <span className="block text-sm text-ink-sub">{desc}</span>
                    </span>
                    <span className="text-right shrink-0 tabular-nums">
                      <span className={cn('block text-base leading-6 font-medium', on && 'font-semibold text-brand')}>{amount}</span>
                      <span className="block text-sm text-ink-sub">{note}</span>
                    </span>
                  </button>
                  {!last && <span aria-hidden="true" className="pointer-events-none absolute left-[1.34rem] top-[2.625rem] bottom-0 w-px bg-brand/40" />}
                </li>
              );
            })}
          </ol>

          <dl className="mt-4 px-5 py-4 rounded-card bg-surface-alt text-sm text-ink-sub tabular-nums">
            <div className="flex justify-between gap-4 py-1.5"><dt>{p.price}</dt><dd className="font-medium text-ink">{eur(EXAMPLE.price)}</dd></div>
            <div className="flex justify-between gap-4 py-1.5"><dt>{p.fee} ({FEE_PERCENT}%)</dt><dd className="font-medium text-ink">{eur(EXAMPLE.fee)}</dd></div>
            <div className="flex justify-between gap-4 pt-3 mt-2 border-t border-border text-base font-semibold text-ink"><dt>{p.total}</dt><dd>{eur(EXAMPLE.customerTotal)}</dd></div>
          </dl>
          <p aria-live="polite" className="mt-4 min-h-[2.75rem] text-sm leading-relaxed text-ink">{stageNotes[stage]}</p>

          <div className="mt-4 pt-4 border-t border-border text-xs leading-relaxed text-ink-sub">
            <p>{p.holdNote}</p>
            <p className="flex gap-1.5 mt-1.5">
              <Lock className="w-3.5 h-3.5 mt-0.5 shrink-0" strokeWidth={1.75} aria-hidden="true" />
              <span>{t.trustShort.stripe}</span>
            </p>
          </div>
        </div>
      </div>
    </>
  );
}
