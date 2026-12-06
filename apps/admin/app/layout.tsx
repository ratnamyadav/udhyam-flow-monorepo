import type { Metadata } from 'next';
import { Anek_Latin, Mukta } from 'next/font/google';
import { Providers } from './providers';
import './globals.css';

const anek = Anek_Latin({ subsets: ['latin'], variable: '--font-anek', axes: ['wdth'] });
const mukta = Mukta({
  subsets: ['latin'],
  variable: '--font-mukta',
  weight: ['400', '500', '600', '700'],
});

export const metadata: Metadata = {
  title: { default: 'UdyamFlow staff', template: '%s | UdyamFlow staff' },
  robots: 'noindex, nofollow',
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className={`${anek.variable} ${mukta.variable}`}>
      <body className="bg-bg text-ink antialiased">
        <Providers>{children}</Providers>
      </body>
    </html>
  );
}
