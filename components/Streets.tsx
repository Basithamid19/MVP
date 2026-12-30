'use client';

import { memo, useEffect, useRef, useState } from 'react';
import { Pause, Play } from 'lucide-react';
import { useTranslation } from '@/lib/i18n';
import { createStreetMap } from '@/lib/street-map';
import { cn } from '@/lib/utils';

const FRAME_MS = 32;   // about 30 frames a second is plenty for slow dots
const STILL_AT = 6;    // seconds in: a moment with dots out and doors lit

/** Moving street map that fills its positioned parent, behind the content.
 *  Runs only while visible, not while someone is typing, and stays a still
 *  picture for visitors who ask for reduced motion. */
function Streets() {
  const t = useTranslation();
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const pausedRef = useRef(false);
  const [paused, setPaused] = useState(false);
  const [ready, setReady] = useState(false);

  useEffect(() => {
    const canvas = canvasRef.current;
    const c = canvas?.getContext('2d');
    if (!canvas || !c) return;

    const calm = window.matchMedia('(prefers-reduced-motion: reduce)');
    const streets = document.createElement('canvas');
    let map: ReturnType<typeof createStreetMap> | null = null;
    let w = 0, h = 0, time = STILL_AT, last = 0, frame = 0;

    const paint = () => {
      c.clearRect(0, 0, w, h);
      c.drawImage(streets, 0, 0, w, h);
      map?.drawVisits(c, time);
    };

    const resize = () => {
      const nextW = canvas.clientWidth, nextH = canvas.clientHeight;
      if (!nextW || !nextH || (nextW === w && nextH === h)) return;
      w = nextW;
      h = nextH;
      time = STILL_AT;
      const scale = Math.min(2, window.devicePixelRatio || 1);
      for (const el of [canvas, streets]) {
        el.width = w * scale;
        el.height = h * scale;
        el.getContext('2d')?.setTransform(scale, 0, 0, scale, 0, 0);
      }
      map = createStreetMap(w, h);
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
  }, []);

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
        className={cn(
          'absolute inset-0 -z-10 w-full h-full pointer-events-none transition-opacity duration-400 [mask-image:linear-gradient(to_bottom,black_75%,transparent)]',
          !ready && 'opacity-0',
        )}
      />
      <button
        type="button"
        onClick={toggle}
        aria-label={paused ? t.howItWorks.play : t.howItWorks.pause}
        className="motion-reduce:hidden absolute top-2 right-2 sm:top-3 sm:right-3 w-11 h-11 flex items-center justify-center rounded-full text-ink-sub hover:text-ink transition-colors duration-150"
      >
        <Icon className="w-4 h-4" strokeWidth={1.75} />
      </button>
    </>
  );
}

// No props: typing in the search box re-renders the page, not the map.
export default memo(Streets);
