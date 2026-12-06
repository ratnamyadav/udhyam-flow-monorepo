import { ForceLightScript } from '@/components/public/force-light-script';

// Customer-facing booking pages are always light (see ForceLight).
export default function BookLayout({ children }: { children: React.ReactNode }) {
  return (
    <>
      <ForceLightScript />
      {children}
    </>
  );
}
