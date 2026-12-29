// Type pairing for the redesigned homepage sections; the rest of the app is
// Manrope (app/layout.tsx). Used below the fold, so neither is preloaded.
import { DM_Sans, Plus_Jakarta_Sans } from 'next/font/google';

export const displayFont = Plus_Jakarta_Sans({ subsets: ['latin', 'latin-ext'], display: 'swap', preload: false });
export const bodyFont = DM_Sans({ subsets: ['latin', 'latin-ext'], display: 'swap', preload: false });
