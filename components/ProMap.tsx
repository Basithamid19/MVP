'use client';

import { useCallback, useLayoutEffect, useRef, useState } from 'react';
import MapCanvas from '@/components/MapCanvas';
import type { ProView } from '@/lib/pro-view';
import { createProMap, type MapPerson } from '@/lib/street-map';

/** The top-rated pros' portraits on an invented street map; the active one
 *  walks to a door and back. From lg up it sits beside the heading, exactly
 *  as wide as the list under it (7 of 12 columns, 3rem gaps); below lg it is
 *  above the heading. */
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
    <div className="relative -mt-10 mb-2 lg:absolute lg:inset-x-0 lg:-top-20 lg:m-0 lg:mx-auto lg:max-w-7xl lg:px-8 pointer-events-none">
      <MapCanvas
        create={create}
        stillAt={0}
        repaintKey={`${active}-${loaded}-${faces}`}
        className="relative block w-full h-[13rem] lg:ml-auto lg:w-[calc(58.333%-1.25rem)] lg:h-[18.5rem] [mask-image:linear-gradient(to_bottom,transparent,black_12%,black_82%,transparent)]"
        buttonClassName="pointer-events-auto top-0 right-2 lg:right-8"
      />
    </div>
  );
}
