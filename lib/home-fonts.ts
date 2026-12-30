// Type pairing for the redesigned homepage sections; the rest of the app is
// Manrope (app/layout.tsx). The hero's serif and body faces are preloaded; the
// display face only appears below the fold.
import { DM_Sans, Fraunces, Plus_Jakarta_Sans, Source_Serif_4 } from 'next/font/google';

export const displayFont = Plus_Jakarta_Sans({ subsets: ['latin', 'latin-ext'], display: 'swap', preload: false });
export const bodyFont = DM_Sans({ subsets: ['latin', 'latin-ext'], display: 'swap' });
const fraunces = Fraunces({ subsets: ['latin', 'latin-ext'], style: ['normal', 'italic'], display: 'swap' });
/** Also used for people's names and quotes in every language. */
export const nameFont = Source_Serif_4({ subsets: ['latin', 'latin-ext'], style: ['normal', 'italic'], display: 'swap', preload: false });

/** Fraunces draws the macron of ū over the following letter ("Jūsų" is
 *  unreadable), so Lithuanian headings use Source Serif 4 instead. */
export const serifFont = (locale: string) => (locale === 'lt' ? nameFont : fraunces);

/** Fraunces for a name or quote, unless it contains the letter Fraunces breaks. */
export const serifForText = (text: string) => (/[ūŪ]/.test(text) ? nameFont : fraunces);
