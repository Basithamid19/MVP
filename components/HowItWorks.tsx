'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { ArrowRight, CalendarDays, Camera, Check, MessageSquare, Pause, Play, Star } from 'lucide-react';
import { SerifHeading } from '@/components/editorial';
import { holdAmount } from '@/lib/fees';
import { EXAMPLE, eur } from '@/lib/home-example';
import { serifFont } from '@/lib/home-fonts';
import { useLocale, useTranslation } from '@/lib/i18n';
import { cn } from '@/lib/utils';

/* ─── How it works ──────────────────────────────────────────────────────────
 * One job followed through simplified versions of the real screens. The same
 * three tiles, sharing one set of answers, feed both layouts: a grid from lg up, a slideshow below it.
 * Names, the rating and the other quotes are illustrative and the section says
 * so (exampleNote) — keep that line while it shows invented people.
 * Sizes are in rem, not px: text scales with the visitor's browser font size,
 * and the frames around it have to scale too or it gets clipped.
 * ────────────────────────────────────────────────────────────────────────── */

const SLIDE_MS = 5000;
const TILES = ['bg-tile-mist', 'bg-tile-sand', 'bg-brand'];
const GLOW = 'bg-[radial-gradient(ellipse_at_top_left,rgb(255_255_255/0.2),transparent_55%)]';

type Slot = 'morning' | 'afternoon' | 'evening';

// Illustrative pros. The €80 one matches the trust panel's worked example.
const QUOTES = [
  { price: 95, who: 'Elena M.', rating: '4.7', time: 'aboutOneHour' },
  { price: EXAMPLE.price, who: 'Marco R.', rating: '4.9', time: 'aboutOneHour' },
  { price: 75, who: 'Daniel K.', rating: '4.6', time: 'aboutTwoHours' },
] as const;

/** What the visitor has entered; shared by the three tiles and both layouts. */
interface Demo {
  note: string | null;
  setNote: (v: string) => void;
  slot: Slot;
  setSlot: (s: Slot) => void;
  quote: number;
  setQuote: (i: number) => void;
}

function DescribePreview({ demo }: { demo: Demo }) {
  const { howItWorks: h, wizard: w } = useTranslation();
  const slots: [Slot, string][] = [['morning', w.timeMorning], ['afternoon', w.timeAfternoon], ['evening', w.timeEvening]];
  return (
    <div className="w-full lg:max-w-[19.5rem] rounded-card bg-card text-ink p-4 xl:p-5">
      <label className="block">
        <span className="block text-sm font-medium mb-2">{w.descLabel}</span>
        <textarea
          rows={2}
          maxLength={80}
          value={demo.note ?? h.exampleDesc}
          onChange={e => demo.setNote(e.target.value)}
          className="block w-full resize-none rounded-input border border-border focus:border-brand outline-none bg-card px-3 py-2.5 text-base leading-snug"
        />
      </label>
      <div className="flex gap-2 mt-3 mb-4">
        <img src="/images/home/example-sink.jpg" alt="" width={48} height={48} loading="lazy" className="w-12 h-12 rounded-input object-cover" />
        <span aria-hidden="true" className="w-12 h-12 rounded-input border border-dashed border-ink-dim text-ink-sub flex items-center justify-center">
          <Camera className="w-4 h-4" strokeWidth={1.75} />
        </span>
      </div>
      <div role="group" aria-label={w.timeLabel} className="flex p-1 rounded-input bg-surface-alt text-sm">
        {slots.map(([id, label]) => (
          <button
            key={id}
            type="button"
            aria-pressed={demo.slot === id}
            onClick={() => demo.setSlot(id)}
            className={cn('flex-1 min-h-10 px-1 rounded-chip transition-colors duration-150', demo.slot === id ? 'bg-brand text-white font-medium' : 'text-ink-sub hover:text-ink')}
          >
            {label}
          </button>
        ))}
      </div>
    </div>
  );
}

function QuotesPreview({ demo }: { demo: Demo }) {
  const h = useTranslation().howItWorks;
  return (
    <div role="group" aria-label={h.step2.title} className="w-full lg:max-w-[20.5rem] grid grid-cols-[minmax(0,1fr)] gap-2.5 text-ink">
      {QUOTES.map(({ price, who, rating, time }, i) => {
        const on = demo.quote === i;
        return (
          <button
            key={who}
            type="button"
            aria-pressed={on}
            onClick={() => demo.setQuote(i)}
            className={cn('flex items-center gap-3 px-4 rounded-card text-left transition-colors duration-150', on ? 'py-5 bg-card' : 'py-3.5 bg-card/60 hover:bg-card/80')}
          >
            <span aria-hidden="true" className={cn('w-10 h-10 shrink-0 rounded-full flex items-center justify-center text-sm font-medium', on ? 'bg-brand text-white' : 'bg-tile-mist text-brand')}>
              {who.split(' ').map(x => x[0]).join('')}
            </span>
            <span className="flex-1 min-w-0">
              <span className="block text-base font-medium leading-snug">{who}</span>
              <span className="flex flex-wrap items-center gap-x-1.5 text-sm tabular-nums text-ink-sub">
                <span className="flex items-center gap-1"><Star className="w-3.5 h-3.5 text-brand fill-brand" />{rating}</span>
                <span>{h[time]}</span>
              </span>
            </span>
            <span className="shrink-0 text-right">
              <span className={cn('block tabular-nums font-medium leading-tight', on ? 'text-2xl' : 'text-lg text-ink-sub')}>{eur(price)}</span>
              {on && <span className="block text-sm font-medium text-brand">{h.selected}</span>}
            </span>
          </button>
        );
      })}
    </div>
  );
}

function BookedPreview({ demo }: { demo: Demo }) {
  const { howItWorks: h, trustPanel: p } = useTranslation();
  const quote = QUOTES[demo.quote];
  return (
    <div className="w-full lg:max-w-[19.5rem] rounded-card bg-card text-ink p-4 xl:p-5">
      <div className="flex items-center gap-3 pb-4 mb-2 border-b border-border">
        <span aria-hidden="true" className="w-10 h-10 rounded-full bg-brand text-white flex items-center justify-center shrink-0">
          <Check className="w-4 h-4" />
        </span>
        <div className="min-w-0">
          <p className="text-lg font-medium leading-tight">{h.booked}</p>
          <p className="text-sm text-ink-sub mt-0.5">
            <span className="inline-block">{p.exampleTitle} ·</span>{' '}
            <span className="inline-block">{quote.who}</span>
          </p>
        </div>
      </div>
      <p className="flex items-center gap-2.5 py-2 text-base"><CalendarDays className="w-4 h-4 shrink-0 text-brand" strokeWidth={1.75} />{h.when[demo.slot]}</p>
      <p className="flex items-center gap-2.5 py-2 text-base"><MessageSquare className="w-4 h-4 shrink-0 text-brand" strokeWidth={1.75} />{h.chatOpen}</p>
      <div className="flex items-start justify-between gap-3 mt-2 px-3.5 py-3 rounded-input bg-surface-alt tabular-nums">
        <div>
          <p className="text-base">{h.chargedToday}</p>
          <p className="text-sm text-ink-sub">{h.holdOnly.replace('{amount}', eur(holdAmount(quote.price)))}</p>
        </div>
        <p className="text-xl font-medium leading-tight">{eur(0)}</p>
      </div>
    </div>
  );
}

const PREVIEWS = [DescribePreview, QuotesPreview, BookedPreview];

type Step = { title: string; desc: string };

/* Swipeable, auto-advancing cards. Plays once while on screen, stops on the
 * last card, and hands control over for good as soon as the visitor swipes. */
function Slideshow({ steps, demo }: { steps: Step[]; demo: Demo }) {
  const h = useTranslation().howItWorks;
  const { locale } = useLocale();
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
        onPointerDown={() => setPlaying(false)}
        onFocus={() => setPlaying(false)}
        tabIndex={0}
        role="group"
        aria-label={`${h.title} ${h.accent}`}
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
              <h3 className={cn(serifFont(locale).className, 'text-[1.75rem] font-medium tracking-[-0.02em] leading-tight', dark ? 'text-white' : 'text-ink')}>{title}</h3>
              <p className={cn('text-base leading-snug text-balance mt-2 mb-5', dark ? 'text-white/80' : 'text-ink-sub')}>{desc}</p>
              <div
                className={cn('my-auto transition duration-700 ease-out-quart', i !== active && 'translate-y-4 scale-[0.97] opacity-75')}
              >
                <Preview demo={demo} />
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
  const { locale } = useLocale();
  const [note, setNote] = useState<string | null>(null);
  const [slot, setSlot] = useState<Slot>('morning');
  const [quote, setQuote] = useState(1);
  const demo: Demo = { note, setNote, slot, setSlot, quote, setQuote };
  const steps: Step[] = [h.step1, h.step2, h.step3];

  return (
    // Below lg the children carry their own gutters so the slideshow can run
    // edge to edge.
    <section id="how-it-works" className="scroll-mt-16 max-w-7xl mx-auto lg:px-8 pb-20 lg:pb-28">
      <div className="px-4 sm:px-6 lg:px-0 flex items-end justify-between gap-8">
        <div>
          <SerifHeading title={h.title} accent={h.accent} />
          <p className="mt-4 max-w-[30rem] text-base lg:text-lg leading-relaxed text-ink-sub">{h.subtitle}</p>
        </div>
        <Link
          href="/requests/new"
          className="hidden lg:inline-flex shrink-0 items-center gap-2.5 h-13 px-7 rounded-full bg-brand hover:bg-brand-dark text-white text-base font-medium transition-colors duration-150"
        >
          {t.heroCard.postRequestTitle} <ArrowRight className="w-4 h-4" />
        </Link>
      </div>

      <Slideshow steps={steps} demo={demo} />

      <ol className="hidden lg:grid grid-cols-3 gap-x-6 mt-12">
        {steps.map(({ title, desc }, i) => {
          const Preview = PREVIEWS[i];
          return (
            <li key={title} className="min-w-0 grid row-span-2 grid-rows-subgrid">
              <div className={cn('relative isolate overflow-hidden h-full min-h-[23rem] px-4 py-8 flex items-center justify-center rounded-panel', TILES[i])}>
                {i === steps.length - 1 && <div aria-hidden="true" className={cn('absolute inset-0 -z-10', GLOW)} />}
                <Preview demo={demo} />
              </div>
              <div className="flex gap-3.5 mt-5">
                <span className="w-7 h-7 shrink-0 rounded-full border border-brand text-brand text-sm font-medium flex items-center justify-center">{i + 1}</span>
                <div>
                  <h3 className={cn(serifFont(locale).className, 'text-xl font-medium tracking-[-0.01em] leading-7 text-ink')}>{title}</h3>
                  <p className="text-base leading-normal text-balance text-ink-sub mt-1">{desc}</p>
                </div>
              </div>
            </li>
          );
        })}
      </ol>

      <div className="mx-4 sm:mx-6 lg:mx-0 mt-7 lg:mt-12 pt-5 lg:pt-6 border-t border-border flex flex-col lg:flex-row lg:items-baseline justify-between gap-x-8 gap-y-3">
        <p className="text-sm lg:text-base text-ink-sub">
          {h.directBefore}{' '}
          <Link href="/browse" className="font-medium text-brand hover:underline underline-offset-4 whitespace-nowrap">
            {h.directLink} <ArrowRight className="inline w-4 h-4 align-[-3px]" />
          </Link>{' '}
          {h.directAfter}
        </p>
        <p className="text-xs text-ink-sub shrink-0">{h.exampleNote}</p>
      </div>
    </section>
  );
}
