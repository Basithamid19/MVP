'use client';

import { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { ArrowRight, ArrowUpRight, Star, X } from 'lucide-react';
import { ProPortrait, SerifHeading, VerifiedMark } from '@/components/editorial';
import { nameFont } from '@/lib/home-fonts';
import { useTranslation } from '@/lib/i18n';
import { toProView, type ProView } from '@/lib/pro-view';
import { cn } from '@/lib/utils';

/* Spotlight + roster. Everything shown is stored data (lib/pro-view.ts): no
 * rating without visible reviews, no rate without a priced offering, no quote
 * without a real review. */

function TrackRecord({ pro }: { pro: ProView }) {
  const p = useTranslation().topPros;
  const cells = [
    { label: p.rating, value: pro.rating ?? p.noRating, star: !!pro.rating },
    { label: p.completed, value: pro.jobs },
    { label: p.startingRate, value: pro.rate ?? p.byQuote },
  ];
  return (
    <dl className="grid grid-cols-3 gap-4 py-5 border-y border-border">
      {cells.map(({ label, value, star }) => (
        <div key={label} className="min-w-0">
          <dt className="text-sm text-ink-sub">{label}</dt>
          <dd className="mt-1 flex items-center gap-1.5 text-base font-medium tabular-nums text-ink">
            {star && <Star className="w-4 h-4 shrink-0 text-brand fill-brand" />}
            {value}
          </dd>
        </div>
      ))}
    </dl>
  );
}

function ProDetail({ pro }: { pro: ProView }) {
  const p = useTranslation().topPros;
  return (
    <>
      <div className="flex items-center gap-4 pb-6">
        <ProPortrait name={pro.name} src={pro.image} className="w-[4.5rem] h-[4.5rem] text-xl" />
        <div className="min-w-0">
          <h3 className={cn(nameFont.className, 'text-2xl font-medium tracking-[-0.015em] leading-tight text-ink')}>
            {pro.name} {pro.verified && <VerifiedMark className="inline align-[-0.125em]" />}
          </h3>
          <p className="mt-1 text-base text-ink-sub">{pro.trade} · {pro.area}</p>
        </div>
      </div>
      <TrackRecord pro={pro} />
      {pro.bio && <p className="mt-6 max-w-[64ch] text-base leading-relaxed text-pretty text-ink">{pro.bio}</p>}
      {pro.quote && (
        <figure className="mt-6 p-5 rounded-card bg-surface-alt">
          <blockquote className={cn(nameFont.className, 'text-lg italic leading-snug text-ink')}>“{pro.quote.text}”</blockquote>
          <figcaption className="mt-2 text-sm text-ink-sub">{pro.quote.name}</figcaption>
        </figure>
      )}
      <div className="flex flex-wrap items-center justify-between gap-x-6 gap-y-3 mt-auto pt-8">
        <Link href={pro.requestHref} className="inline-flex items-center gap-2.5 h-12 px-6 rounded-full bg-brand hover:bg-brand-dark text-white text-base font-medium transition-colors duration-150">
          {p.requestQuote} <ArrowRight className="w-4 h-4" />
        </Link>
        <Link href={pro.profileHref} className="inline-flex items-center gap-1.5 py-2 text-base font-medium text-ink underline-offset-4 hover:underline">
          {p.fullProfile} <ArrowUpRight className="w-4 h-4" />
        </Link>
      </div>
    </>
  );
}

/** Slide-over preview. Native <dialog>: focus trap, Esc and inert background. */
function ProfileDrawer({ pro, onClose }: { pro: ProView | null; onClose: () => void }) {
  const p = useTranslation().topPros;
  const ref = useRef<HTMLDialogElement>(null);

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    if (pro && !el.open) el.showModal();
    if (!pro && el.open) el.close();
  }, [pro]);

  return (
    <dialog
      ref={ref}
      aria-label={pro?.name}
      onClose={onClose}
      onClick={e => { if (e.target === e.currentTarget) onClose(); }}
      className="m-0 ml-auto h-dvh max-h-none w-full max-w-[30rem] bg-card text-ink shadow-float backdrop:bg-ink/40 open:animate-drawer-in"
    >
      {pro && (
        <div className="min-h-full flex flex-col p-6 sm:p-10">
          <button type="button" onClick={onClose} aria-label={p.close} className="self-end -mt-2 -mr-2 mb-4 w-11 h-11 rounded-full flex items-center justify-center text-ink-sub hover:bg-canvas hover:text-ink">
            <X className="w-5 h-5" />
          </button>
          <ProDetail pro={pro} />
        </div>
      )}
    </dialog>
  );
}

export default function TopRated({ pros, total, loading }: { pros: any[]; total: number | null; loading: boolean }) {
  const t = useTranslation();
  const p = t.topPros;
  const [activeId, setActiveId] = useState<string | null>(null);
  const [drawerId, setDrawerId] = useState<string | null>(null);

  const views = pros.map(x => toProView(x, t));
  const active = views.find(v => v.id === activeId) ?? views[0];
  if (!active && !loading) return null;

  const select = (id: string) => {
    setActiveId(id);
    // Below lg the spotlight sits above the list, out of sight.
    if (!window.matchMedia('(min-width: 64rem)').matches) setDrawerId(id);
  };

  return (
    <section id="top-rated" className="scroll-mt-16 max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 pb-20 lg:pb-28">
      <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-x-12 gap-y-4">
        <div>
          <SerifHeading title={p.title} accent={p.accent} />
          <p className="mt-4 max-w-[30rem] text-base lg:text-lg leading-relaxed text-ink-sub">{p.subtitle}</p>
        </div>
        <Link href="/browse" className="inline-flex items-center gap-2 py-2 shrink-0 text-base font-medium text-ink underline-offset-4 hover:underline">
          {total ? p.viewAllCount.replace('{n}', String(total)) : p.directory} <ArrowRight className="w-4 h-4" />
        </Link>
      </div>

      {!active ? (
        <div className="mt-12 h-[26rem] rounded-panel bg-surface-alt animate-pulse" />
      ) : (
        <div className="mt-8 lg:mt-12 grid lg:grid-cols-12 gap-x-12 gap-y-8 items-start">
          <div aria-live="polite" className="hidden lg:flex lg:col-span-5 min-h-[30rem] flex-col p-8 xl:p-10 rounded-panel bg-card border border-border shadow-card">
            <ProDetail pro={active} />
          </div>

          <div className="lg:col-span-7 min-w-0">
            <p className="hidden lg:block pb-4 text-sm text-ink-sub">{p.hint}</p>
            <ul className="border-t border-border">
              {views.map(v => {
                const on = v.id === active.id;
                return (
                  <li key={v.id} className={cn('flex items-center gap-3 border-b border-border', on && 'lg:bg-card lg:rounded-card lg:border-transparent lg:-mx-5 lg:px-5')}>
                    <button type="button" aria-pressed={on} onClick={() => select(v.id)} className="group flex-1 min-w-0 flex items-center gap-4 py-5 text-left">
                      <ProPortrait name={v.name} src={v.image} />
                      <span className="flex-1 min-w-0">
                        <span className={cn('flex items-center gap-1.5 text-lg font-medium leading-snug', on ? 'text-ink lg:text-brand' : 'text-ink group-hover:text-brand')}>
                          <span className="truncate">{v.name}</span>
                          {v.verified && <VerifiedMark />}
                        </span>
                        <span className="block mt-0.5 truncate text-base text-ink-sub">{v.trade} · {v.area}</span>
                        <span className="sm:hidden flex flex-wrap items-center gap-x-3 mt-1 text-sm tabular-nums text-ink">
                          {v.rating && <span className="flex items-center gap-1"><Star className="w-3.5 h-3.5 text-brand fill-brand" />{v.rating}</span>}
                          <span>{v.jobs}</span>
                          {v.rate && <span>{v.rate}</span>}
                        </span>
                      </span>
                      <span className="hidden sm:flex shrink-0 items-center gap-5 text-base tabular-nums">
                        {v.rating && <span className="flex items-center gap-1.5 font-medium text-ink"><Star className="w-4 h-4 text-brand fill-brand" />{v.rating}</span>}
                        <span className="text-ink-sub">{v.jobs}</span>
                        {v.rate && <span className="font-medium text-ink">{v.rate}</span>}
                      </span>
                    </button>
                    <button
                      type="button"
                      onClick={() => setDrawerId(v.id)}
                      aria-label={p.preview.replace('{name}', v.name)}
                      className="shrink-0 w-11 h-11 rounded-full border border-border flex items-center justify-center text-ink hover:border-brand hover:bg-brand hover:text-white transition-colors duration-150"
                    >
                      <ArrowUpRight className="w-4 h-4" strokeWidth={1.75} />
                    </button>
                  </li>
                );
              })}
            </ul>
          </div>
        </div>
      )}
      <ProfileDrawer pro={views.find(v => v.id === drawerId) ?? null} onClose={() => setDrawerId(null)} />
    </section>
  );
}
