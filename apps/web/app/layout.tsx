import type { Metadata } from 'next';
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

export const metadata: Metadata = {
  title: 'UdyamFlow — Bookings, branded',
  description: 'A booking platform that adapts to doctors, tutors, courts, salons.',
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
