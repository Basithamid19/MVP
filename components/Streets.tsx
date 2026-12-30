'use client';

import { memo } from 'react';
import MapCanvas from '@/components/MapCanvas';
import { createStreetMap } from '@/lib/street-map';

/** The moving street map behind the Find a pro heading. */
function Streets() {
  return (
    <MapCanvas
      create={createStreetMap}
      stillAt={6}   // a moment with dots out and doors lit
      className="absolute inset-0 w-full h-full [mask-image:linear-gradient(to_bottom,black_75%,transparent)]"
      buttonClassName="top-2 right-2 sm:top-3 sm:right-3"
    />
  );
}

// No props: typing in the search box re-renders the page, not the map.
export default memo(Streets);
