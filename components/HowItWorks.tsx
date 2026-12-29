'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { ArrowRight, CalendarDays, Camera, Check, MessageSquare, Pause, Play, Star } from 'lucide-react';
import { EXAMPLE, eur } from '@/lib/home-example';
import { bodyFont, displayFont } from '@/lib/home-fonts';
import { useTranslation } from '@/lib/i18n';
import { cn } from '@/lib/utils';

/* ─── How it works ──────────────────────────────────────────────────────────
 * One job followed through simplified versions of the real screens. The same
 * three previews feed both layouts: a grid from lg up, a slideshow below it.
 * Names, the rating and the other quotes are illustrative and the section says
 * so (exampleNote) — keep that line while it shows invented people.
 * Sizes are in rem, not px: text scales with the visitor's browser font size,
 * and the frames around it have to scale too or it gets clipped.
 * ────────────────────────────────────────────────────────────────────────── */

const SLIDE_MS = 5000;
const TILES = ['bg-tile-mist', 'bg-tile-sand', 'bg-brand-deep'];
const GLOW = 'bg-[radial-gradient(ellipse_at_top_left,rgb(255_255_255/0.2),transparent_55%)]';

function DescribePreview() {
  const { howItWorks: h, wizard: w } = useTranslation();
  return (
    <div className="w-full lg:max-w-[18.75rem] rounded-card bg-card text-ink p-4 xl:p-5 shadow-elevated">
      <p className="text-xs font-semibold mb-2">{w.descLabel}</p>
      <p className="rounded-input border border-brand px-3 py-2.5 text-sm leading-snug">
        {h.exampleDesc}
        <span className="inline-block w-px h-4 ml-0.5 align-[-2px] bg-brand" />
      </p>
      <div className="flex gap-2 mt-2.5 mb-4">
        <img src="/images/home/example-sink.jpg" alt="" width={48} height={48} loading="lazy" className="w-12 h-12 rounded-input object-cover" />
        <span className="w-12 h-12 rounded-input border border-dashed border-ink-dim text-ink-sub flex items-center justify-center">
          <Camera className="w-4 h-4" strokeWidth={1.75} />
        </span>
      </div>
      <p className="text-xs font-semibold mb-2">{w.timeLabel}</p>
      <div className="flex flex-wrap gap-1.5 text-xs text-center">
        <span className="flex-1 px-1.5 py-2 rounded-input bg-brand text-white font-medium">{w.timeMorning}</span>
        <span className="flex-1 px-1.5 py-2 rounded-input bg-canvas text-ink-sub">{w.timeAfternoon}</span>
        <span className="flex-1 px-1.5 py-2 rounded-input bg-canvas text-ink-sub">{w.timeEvening}</span>
      </div>
    </div>
  );
}

function OtherQuote({ price, who, time }: { price: number; who: string; time: string }) {
  const h = useTranslation().howItWorks;
  return (
    <div className="mx-3 xl:mx-5 px-4 py-3 rounded-card bg-card/70 flex items-center justify-between gap-3">
      <div className="min-w-0">
        <p className={cn(displayFont.className, 'text-xl font-semibold tracking-[-0.03em] leading-tight text-ink-sub')}>{eur(price)}</p>
        <p className="text-xs text-ink-sub mt-0.5">{who} · {time}</p>
      </div>
      <span className="text-sm font-medium text-brand">{h.view}</span>
    </div>
  );
}

function QuotesPreview() {
  const h = useTranslation().howItWorks;
  return (
    <div className="w-full lg:max-w-[21.5rem] grid grid-cols-[minmax(0,1fr)] gap-2.5 text-ink">
      <OtherQuote price={95} who="Elena M." time={h.aboutOneHour} />
      <div className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-3 gap-y-1.5 p-4 xl:p-5 rounded-card bg-card shadow-elevated">
        <div className="flex items-center gap-3">
          <img src="/images/home/example-pro.jpg" alt="" width={36} height={36} loading="lazy" className="w-9 h-9 rounded-full object-cover" />
          <p className={cn(displayFont.className, 'text-3xl font-semibold tracking-[-0.04em] leading-none')}>{eur(EXAMPLE.price)}</p>
        </div>
        <span className="px-4 py-2.5 rounded-input bg-brand text-white text-sm font-semibold">{h.accept}</span>
        <p className="col-span-2 flex flex-wrap items-center gap-1 text-xs">
          <span>Marco R. ·</span>
          <span className="flex items-center gap-1"><Star className="w-3.5 h-3.5 text-brand fill-brand" /> 4.9 ·</span>
          <span>{h.aboutOneHour}</span>
        </p>
      </div>
      <OtherQuote price={75} who="Daniel K." time={h.aboutTwoHours} />
    </div>
  );
}

function BookedPreview() {
  const { howItWorks: h, trustPanel: p } = useTranslation();
  return (
    <div className="w-full lg:max-w-[18.75rem] rounded-card bg-card text-ink p-4 xl:p-5 shadow-float">
      <div className="flex items-center gap-3 pb-4 mb-2 border-b border-border">
        <span className="w-9 h-9 rounded-full bg-brand text-white flex items-center justify-center shrink-0">
          <Check className="w-4 h-4" />
        </span>
        <div className="min-w-0">
          <p className={cn(displayFont.className, 'text-lg font-semibold tracking-[-0.02em] leading-tight')}>{h.booked}</p>
          <p className="text-xs text-ink-sub mt-0.5">
            <span className="inline-block">{p.exampleTitle} ·</span>{' '}
            <span className="inline-block">Marco R.</span>
          </p>
        </div>
      </div>
      <p className="flex items-center gap-2.5 py-2 text-sm"><CalendarDays className="w-4 h-4 shrink-0 text-brand" strokeWidth={1.75} />{h.when}</p>
      <p className="flex items-center gap-2.5 py-2 text-sm"><MessageSquare className="w-4 h-4 shrink-0 text-brand" strokeWidth={1.75} />{h.chatOpen}</p>
      <div className="flex items-start justify-between gap-3 mt-2 px-3.5 py-3 rounded-input bg-canvas">
        <div>
          <p className="text-sm text-ink-sub">{h.chargedToday}</p>
          <p className="text-xs text-ink-sub">{h.holdOnly.replace('{amount}', eur(EXAMPLE.holdAmount))}</p>
        </div>
        <p className={cn(displayFont.className, 'text-xl font-semibold tracking-[-0.03em] leading-tight')}>{eur(0)}</p>
      </div>
    </div>
  );
}

const PREVIEWS = [DescribePreview, QuotesPreview, BookedPreview];

type Step = { title: string; desc: string };

/* Swipeable, auto-advancing cards. Plays once while on screen, stops on the
 * last card, and hands control over for good as soon as the visitor swipes. */
function Slideshow({ steps }: { steps: Step[] }) {
  const h = useTranslation().howItWorks;
  const track = useRef<HTMLDivElement>(null);
  const autoScrollUntil = useRef(0);
  const [active, setActive] = useState(0);
  const [playing, setPlaying] = useState(true);
  const [inView, setInView] = useState(false);
  const last = steps.length - 1;

  const goTo = useCallback((i: number) => {
    const el = track.current;
    if (!el) return;
    const [first, target] = [el.children[0], el.children[i]] as HTMLElement[];
    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    // Scroll events inside this window are ours, not a swipe.
    autoScrollUntil.current = Date.now() + 1000;
    el.scrollTo({ left: target.offsetLeft - first.offsetLeft, behavior: reduced ? 'auto' : 'smooth' });
  }, []);

  useEffect(() => {
    const el = track.current;
    if (!el) return;
    // No autoplay under reduced motion; the play button still works.
    let holdAutoplay = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const io = new IntersectionObserver(([e]) => {
      if (holdAutoplay) {
        holdAutoplay = false;
        setPlaying(false);
      }
      setInView(e.isIntersecting);
    }, { threshold: 0.6 });
    io.observe(el);
    return () => io.disconnect();
  }, []);

  const running = playing && inView;
  useEffect(() => {
    if (!running) return;
    const id = setTimeout(() => (active < last ? goTo(active + 1) : setPlaying(false)), SLIDE_MS);
    return () => clearTimeout(id);
  }, [running, active, last, goTo]);

  const onScroll = () => {
    const el = track.current;
    if (!el) return;
    if (Date.now() > autoScrollUntil.current) setPlaying(false);
    const [a, b] = [el.children[0], el.children[1]] as HTMLElement[];
    const atEnd = el.scrollLeft + el.clientWidth >= el.scrollWidth - 4;
    setActive(atEnd ? last : Math.min(last, Math.round(el.scrollLeft / (b.offsetLeft - a.offsetLeft))));
  };

  const togglePlay = () => {
    if (!playing && active === last) goTo(0);
    setPlaying(!playing);
  };

  return (
    <div className="lg:hidden mt-6">
      <div
        ref={track}
        onScroll={onScroll}
        tabIndex={0}
        role="group"
        aria-label={h.title}
        className="flex gap-3 overflow-x-auto scrollbar-none snap-x snap-mandatory scroll-px-4 sm:scroll-px-6 px-4 sm:px-6"
      >
        {steps.map(({ title, desc }, i) => {
          const Preview = PREVIEWS[i];
          const dark = i === last;
          return (
            <div
              key={title}
              className={cn('relative isolate overflow-hidden shrink-0 snap-start w-[calc(100%-3.5rem)] max-w-[22.5rem] min-h-[30.25rem] flex flex-col rounded-panel px-5 py-7', TILES[i])}
            >
              {dark && <div aria-hidden="true" className={cn('absolute inset-0 -z-10', GLOW)} />}
              <h3 className={cn(displayFont.className, 'text-[1.75rem] font-semibold tracking-[-0.035em] leading-tight', dark ? 'text-white' : 'text-ink')}>{title}</h3>
              <p className={cn('text-base leading-snug text-balance mt-2 mb-5', dark ? 'text-white/80' : 'text-ink-sub')}>{desc}</p>
              <div
                aria-hidden="true"
                className={cn('my-auto transition duration-700 ease-out-quart', i !== active && 'translate-y-4 scale-[0.97] opacity-75')}
              >
                <Preview />
              </div>
            </div>
          );
        })}
      </div>

      <div className="flex justify-center gap-3 mt-5">
        <div className="h-12 px-2.5 flex items-center rounded-full bg-border">
          {steps.map(({ title }, i) => (
            <button
              key={title}
              type="button"
              aria-label={title}
              aria-current={i === active ? 'step' : undefined}
              onClick={() => { setPlaying(false); goTo(i); }}
              className="h-11 px-1.5 flex items-center"
            >
              <span className={cn('block h-2 rounded-full overflow-hidden transition-[width] duration-400 ease-out-quart', i === active ? 'w-11 bg-ink/20' : 'w-2 bg-ink/45')}>
                {i === active && <span className={cn('block h-full rounded-full bg-ink', running ? 'animate-slide-fill' : 'w-full')} />}
              </span>
            </button>
          ))}
        </div>
        <button
          type="button"
          onClick={togglePlay}
          aria-label={playing ? h.pause : h.play}
          className="w-12 h-12 rounded-full bg-border text-ink flex items-center justify-center"
        >
          {playing ? <Pause className="w-4 h-4 fill-current" /> : <Play className="w-4 h-4 fill-current" />}
        </button>
      </div>
    </div>
  );
}

export default function HowItWorks() {
  const t = useTranslation();
  const h = t.howItWorks;
  const steps: Step[] = [h.step1, h.step2, h.step3];

  return (
    <section id="how-it-works" className={cn(bodyFont.className, 'scroll-mt-16 bg-canvas py-10 lg:pt-4 lg:pb-16')}>
      {/* lg+: framed panel with the same edges, padding and radius as
          TrustPanel above it — change both together. Below lg the children
          carry their own gutters so the slideshow can run edge to edge. */}
      <div className="max-w-7xl mx-auto lg:px-8">
        <div className="lg:p-10 xl:p-16 lg:rounded-panel lg:border lg:border-border lg:shadow-card">
          <div className="px-4 sm:px-6 lg:px-0 flex items-center justify-between gap-8">
            <h2 className={cn(displayFont.className, 'text-4xl lg:text-5xl font-semibold tracking-[-0.04em] [word-spacing:0.07em] leading-[1.06] text-ink')}>{h.title}</h2>
            <Link
              href="/requests/new"
              className="hidden lg:flex shrink-0 items-center gap-2.5 h-13 px-6 rounded-input bg-brand hover:bg-brand-dark text-white font-semibold shadow-elevated transition-colors duration-150"
            >
              {t.heroCard.postRequestTitle} <ArrowRight className="w-4 h-4" />
            </Link>
          </div>

          <Slideshow steps={steps} />

          <ol className="hidden lg:grid grid-cols-3 gap-x-6 mt-12">
            {steps.map(({ title, desc }, i) => {
              const Preview = PREVIEWS[i];
              return (
                <li key={title} className="min-w-0 grid row-span-2 grid-rows-subgrid">
                  <div aria-hidden="true" className={cn('relative isolate overflow-hidden h-full min-h-[21.5rem] px-4 py-8 flex items-center justify-center rounded-panel', TILES[i])}>
                    {i === steps.length - 1 && <div className={cn('absolute inset-0 -z-10', GLOW)} />}
                    <Preview />
                  </div>
                  <div className="flex gap-3.5 mt-5">
                    <span className="w-7 h-7 shrink-0 rounded-full border border-brand text-brand text-sm font-semibold flex items-center justify-center">{i + 1}</span>
                    <div>
                      <h3 className={cn(displayFont.className, 'text-xl font-semibold tracking-[-0.02em] leading-7 text-ink')}>{title}</h3>
                      <p className="text-base leading-normal text-balance text-ink-sub mt-1">{desc}</p>
                    </div>
                  </div>
                </li>
              );
            })}
          </ol>

          <div className="px-4 sm:px-6 lg:px-0 mt-7 lg:mt-11">
            <div className="flex flex-col lg:flex-row lg:items-baseline justify-between gap-x-8 gap-y-3 pt-5 lg:pt-6 border-t border-border">
              <p className="text-sm lg:text-base text-ink-sub">
                {h.directBefore}{' '}
                <Link href="/browse" className="font-semibold text-brand hover:text-brand-dark whitespace-nowrap transition-colors duration-150">
                  {h.directLink} <ArrowRight className="inline w-4 h-4 align-[-3px]" />
                </Link>{' '}
                {h.directAfter}
              </p>
              <p className="text-xs text-ink-sub shrink-0">{h.exampleNote}</p>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
