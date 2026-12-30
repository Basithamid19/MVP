'use client';

import { useCallback, useLayoutEffect, useRef, useState } from 'react';
import MapCanvas from '@/components/MapCanvas';
import type { ProView } from '@/lib/pro-view';
import { createProMap, type MapPerson } from '@/lib/street-map';

/** The top-rated pros' portraits on an invented street map; the active one
 *  walks to a door and back. Beside the heading from lg up, above it below. */
export default function ProMap({ pros, active }: { pros: ProView[]; active: number }) {
  const peopleRef = useRef<MapPerson[]>([]);
  const activeRef = useRef(active);
  const [loaded, setLoaded] = useState(0);
  const faces = JSON.stringify(pros.map(p => [p.name, p.image]));

  // Layout effects: these must be set before MapCanvas's own effects draw.
  useLayoutEffect(() => { activeRef.current = active; }, [active]);

  useLayoutEffect(() => {
    peopleRef.current = (JSON.parse(faces) as [string, string | null][]).map(([name, src]) => {
      const initials = name.split(/\s+/).map(word => word[0]).slice(0, 2).join('').toUpperCase();
      if (!src) return { initials, photo: null };
      const photo = new Image();
      photo.onload = () => setLoaded(n => n + 1);
      photo.src = src;
      return { initials, photo };
    });
  }, [faces]);

  const create = useCallback(
    (w: number, h: number) => createProMap(w, h, () => peopleRef.current, () => activeRef.current,
      window.matchMedia('(min-width: 64rem)').matches),
    [],
  );

  return (
    <MapCanvas
      create={create}
      stillAt={0}
      repaintKey={`${active}-${loaded}-${faces}`}
      className="block w-full h-[13rem] -mt-10 mb-2 lg:absolute lg:-top-20 lg:right-0 lg:m-0 lg:w-[56%] lg:h-[18.5rem] [mask-image:linear-gradient(to_bottom,transparent,black_12%,black_82%,transparent)]"
      buttonClassName="-top-10 right-2 lg:-top-20 lg:right-4"
    />
  );
}
