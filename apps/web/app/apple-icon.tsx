import { designColors } from '@udyamflow/tokens';
import { ImageResponse } from 'next/og';
import { OgLogoMark } from '@/components/marketing/og-logo-mark';

export const size = { width: 180, height: 180 };
export const contentType = 'image/png';

// iOS adds its own rounded mask, so the mark sits on a full paper square.
export default function AppleIcon() {
  return new ImageResponse(
    <div
      style={{
        width: '100%',
        height: '100%',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        background: designColors.light.surface,
      }}
    >
      <OgLogoMark size={150} />
    </div>,
    size,
  );
}
