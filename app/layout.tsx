import type {Metadata} from 'next';
import { Manrope } from 'next/font/google';
import './globals.css';
import AuthProvider from '@/components/providers/auth-provider';
import { I18nProvider } from '@/lib/i18n/context';
import { ToastProvider } from '@/components/ui/toast';

/*
 * Manrope — premium, modern sans-serif with excellent legibility at all sizes.
 * The `variable` option sets --font-manrope on <html>, which globals.css
 * picks up via --font-sans in @theme, making `font-sans` resolve to Manrope.
 */
const manrope = Manrope({
  subsets: ['latin', 'latin-ext'],
  variable: '--font-manrope',
  display: 'swap',
  weight: ['400', '500', '600', '700', '800'],
});

export const metadata: Metadata = {
  title: 'Aladdin — Trusted Local Professionals',
  description: "Find and book ID-verified local service professionals in Vilnius. Upfront quotes, reviews from completed bookings, and you're charged only after the job is confirmed complete.",
};

export default function RootLayout({children}: {children: React.ReactNode}) {
  return (
    <html lang="en" className={manrope.variable}>
      <body suppressHydrationWarning className="font-sans overflow-x-hidden">
        <AuthProvider>
          <I18nProvider>
            {/* Innermost: toasts sit above every surface and replace alert(). */}
            <ToastProvider>
              {children}
            </ToastProvider>
          </I18nProvider>
        </AuthProvider>
      </body>
    </html>
  );
}
