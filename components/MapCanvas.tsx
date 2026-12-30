'use client';

import { useEffect, useRef, useState } from 'react';
import { Pause, Play } from 'lucide-react';
import { useTranslation } from '@/lib/i18n';
import type { MapDrawing } from '@/lib/street-map';
import { cn } from '@/lib/utils';

const FRAME_MS = 32;   // about 30 frames a second is plenty for slow walks

/** Plays a street map behind the content of its positioned, isolated parent.
 *  Runs only while visible, not while someone is typing, and stays a still
 *  picture for visitors who ask for reduced motion. */
export default function MapCanvas({ create, stillAt, repaintKey, className, buttonClassName }: {
  /** Must keep its identity between renders: a new one starts a new map. */
  create: (w: number, h: number) => MapDrawing;
  /** Seconds in at which the map starts, and stays when it is a still. */
  stillAt: number;
  /** Repaints a map that isn't moving when this changes. */
  repaintKey?: React.Key;
  className?: string;
  buttonClassName?: string;
}) {
  const t = useTranslation();
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const repaintRef = useRef<() => void>(() => {});
  const pausedRef = useRef(false);
  const [paused, setPaused] = useState(false);
  const [ready, setReady] = useState(false);

  useEffect(() => {
    const canvas = canvasRef.current;
    const c = canvas?.getContext('2d');
    if (!canvas || !c) return;

    const calm = window.matchMedia('(prefers-reduced-motion: reduce)');
    const streets = document.createElement('canvas');
    let map: MapDrawing | null = null;
    let w = 0, h = 0, time = stillAt, last = 0, frame = 0;

    const paint = () => {
      c.clearRect(0, 0, w, h);
      c.drawImage(streets, 0, 0, w, h);
      map?.drawVisits(c, time);
    };
    repaintRef.current = () => { if (map) paint(); };

    const resize = () => {
      const nextW = canvas.clientWidth, nextH = canvas.clientHeight;
      if (!nextW || !nextH || (nextW === w && nextH === h)) return;
      w = nextW;
      h = nextH;
      time = stillAt;
      const scale = Math.min(2, window.devicePixelRatio || 1);
      for (const el of [canvas, streets]) {
        el.width = w * scale;
        el.height = h * scale;
        el.getContext('2d')?.setTransform(scale, 0, 0, scale, 0, 0);
      }
      map = create(w, h);
      const layer = streets.getContext('2d');
      if (layer) map.drawStreets(layer);
      paint();
      setReady(true);
    };

    const tick = (now: number) => {
      frame = requestAnimationFrame(tick);
      if (now - last < FRAME_MS) return;
      const passed = Math.min(0.06, (now - last) / 1000);
      last = now;
      if (pausedRef.current || calm.matches || document.activeElement instanceof HTMLInputElement) return;
      time += passed;
      paint();
    };

    const sizes = new ResizeObserver(resize);
    sizes.observe(canvas);
    const visible = new IntersectionObserver(([entry]) => {
      cancelAnimationFrame(frame);
      if (entry.isIntersecting) frame = requestAnimationFrame(tick);
    });
    visible.observe(canvas);

    return () => {
      cancelAnimationFrame(frame);
      sizes.disconnect();
      visible.disconnect();
    };
  }, [create, stillAt]);

  useEffect(() => repaintRef.current(), [repaintKey]);

  const toggle = () => {
    pausedRef.current = !paused;
    setPaused(!paused);
  };
  const Icon = paused ? Play : Pause;

  return (
    <>
      <canvas
        ref={canvasRef}
        aria-hidden="true"
        className={cn('-z-10 pointer-events-none transition-opacity duration-400', className, !ready && 'opacity-0')}
      />
      <button
        type="button"
        onClick={toggle}
        aria-label={paused ? t.howItWorks.play : t.howItWorks.pause}
        className={cn('motion-reduce:hidden absolute z-10 w-11 h-11 flex items-center justify-center rounded-full text-ink-sub hover:text-ink transition-colors duration-150', buttonClassName)}
      >
        <Icon className="w-4 h-4" strokeWidth={1.75} />
      </button>
    </>
  );
}
