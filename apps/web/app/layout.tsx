import { env } from '@udyamflow/env/next';
import { designColors } from '@udyamflow/tokens';
import type { Metadata, Viewport } from 'next';
import {
  Anek_Latin,
  DM_Sans,
  Fraunces,
  Inter,
  Lora,
  Mukta,
  Nunito,
  Playfair_Display,
  Space_Grotesk,
} from 'next/font/google';
import { Providers } from './providers';
import './globals.css';

// Every font a tenant can pick (FONT_OPTIONS in @udyamflow/tokens) is loaded
// here under the exact CSS variable `fontStack()` points at — always reference
// fonts through these variables, never literal family names.
// Anek Latin (display, times, prices; variable weight + width) and Mukta
// (body/UI) are the product's own fonts and preload; the tenant-only ones
// don't, so browsers fetch them only when a page uses them.
const anek = Anek_Latin({
  subsets: ['latin'],
  variable: '--font-anek',
  axes: ['wdth'],
});
const mukta = Mukta({
  subsets: ['latin', 'devanagari'],
  variable: '--font-mukta',
  weight: ['400', '500', '600', '700'],
});
const inter = Inter({
  subsets: ['latin'],
  variable: '--font-inter',
  display: 'swap',
  preload: false,
});
const fraunces = Fraunces({
  subsets: ['latin'],
  variable: '--font-fraunces',
  display: 'swap',
  preload: false,
});
const dmSans = DM_Sans({
  subsets: ['latin'],
  variable: '--font-dm-sans',
  display: 'swap',
  preload: false,
});
const nunito = Nunito({
  subsets: ['latin'],
  variable: '--font-nunito',
  display: 'swap',
  preload: false,
});
const spaceGrotesk = Space_Grotesk({
  subsets: ['latin'],
  variable: '--font-space-grotesk',
  display: 'swap',
  preload: false,
});
const playfair = Playfair_Display({
  subsets: ['latin'],
  variable: '--font-playfair',
  display: 'swap',
  preload: false,
});
const lora = Lora({
  subsets: ['latin'],
  variable: '--font-lora',
  display: 'swap',
  preload: false,
});

const fontVariables = [anek, mukta, inter, fraunces, dmSans, nunito, spaceGrotesk, playfair, lora]
  .map((f) => f.variable)
  .join(' ');

const SITE_URL = env.NEXT_PUBLIC_APP_URL ?? 'https://udyamflow.com';
const DESCRIPTION =
  'Online booking for clinics, salons, sports courts and tutors. Customers book and pay from your link, get WhatsApp reminders, and every booking lands in your appointment book. Free for 6 months.';

export const metadata: Metadata = {
  metadataBase: new URL(SITE_URL),
  title: {
    default: 'UdyamFlow: online booking for clinics, salons, courts and tutors',
    template: '%s | UdyamFlow',
  },
  description: DESCRIPTION,
  applicationName: 'UdyamFlow',
  openGraph: {
    type: 'website',
    siteName: 'UdyamFlow',
    locale: 'en_IN',
    title: 'UdyamFlow: the appointment book that fills itself',
    description: DESCRIPTION,
  },
  twitter: {
    card: 'summary_large_image',
    title: 'UdyamFlow: the appointment book that fills itself',
    description: DESCRIPTION,
  },
};

export const viewport: Viewport = {
  themeColor: [
    { media: '(prefers-color-scheme: light)', color: designColors.light.surface },
    { media: '(prefers-color-scheme: dark)', color: designColors.dark.bg },
  ],
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" suppressHydrationWarning className={fontVariables}>
      <body>
        <Providers>{children}</Providers>
      </body>
    </html>
  );
}
