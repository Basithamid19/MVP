// Type for the editorial pages (homepage, Find a pro); the rest of the app is
// Manrope (app/layout.tsx).
import { DM_Sans, Fraunces, Source_Serif_4 } from 'next/font/google';

export const bodyFont = DM_Sans({ subsets: ['latin', 'latin-ext'], display: 'swap' });
const fraunces = Fraunces({ subsets: ['latin', 'latin-ext'], style: ['normal', 'italic'], axes: ['SOFT'], display: 'swap' });

/** Serif for people's names and quotes in every language. Fraunces draws the
 *  macron of ū over the following letter ("Rūta" is unreadable). */
export const nameFont = Source_Serif_4({ subsets: ['latin', 'latin-ext'], style: ['normal', 'italic'], display: 'swap', preload: false });

/** Headline serif: Fraunces, except in Lithuanian for the reason above. */
export const serifFont = (locale: string) => (locale === 'lt' ? nameFont : fraunces);
