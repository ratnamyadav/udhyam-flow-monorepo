import type { Metadata } from 'next';

export const metadata: Metadata = {
  title: 'Start free',
  description:
    'Create your UdyamFlow workspace. Free for 6 months, then ₹299 per location a month in India or $10 elsewhere. No card needed.',
  alternates: { canonical: '/sign-up' },
};

export default function SignUpLayout({ children }: { children: React.ReactNode }) {
  return children;
}
