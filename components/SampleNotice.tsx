import React from 'react';

/** Marks invented pros on preview deployments (lib/sample-pros.ts). Internal,
 *  so it isn't translated. */
export default function SampleNotice() {
  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 pb-6">
      <p className="inline-block rounded-input bg-ink px-4 py-2 text-sm text-canvas">
        Sample data. These pros, ratings, prices and reviews are invented and only appear on preview links.
      </p>
    </div>
  );
}
