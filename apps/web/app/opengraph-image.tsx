import { designColors } from '@udyamflow/tokens';
import { ImageResponse } from 'next/og';
import { OgLogoMark } from '@/components/marketing/og-logo-mark';

export const alt = 'UdyamFlow: the appointment book that fills itself';
export const size = { width: 1200, height: 630 };
export const contentType = 'image/png';

const c = designColors.light;

// A day of the appointment book: [column, start hour offset, length in hours, name].
const BLOCKS: Array<[number, number, number, string]> = [
  [0, 0, 1, 'Meera'],
  [0, 2, 0.5, 'Rohan'],
  [0, 3.5, 1, 'Sana'],
  [1, 0.5, 0.5, 'Arjun'],
  [1, 1.5, 1, 'Kavita'],
  [1, 4, 0.5, 'Vikram'],
  [2, 1, 1, 'Anjali'],
  [2, 3, 0.5, 'Imran'],
];
const HOUR = 78;

export default function OpengraphImage() {
  return new ImageResponse(
    <div
      style={{
        width: '100%',
        height: '100%',
        display: 'flex',
        background: c.bg,
        padding: 64,
        gap: 48,
      }}
    >
      <div style={{ display: 'flex', flexDirection: 'column', flex: 1 }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 16 }}>
          <OgLogoMark size={56} />
          <div style={{ fontSize: 36, fontWeight: 700, color: c.ink }}>UdyamFlow</div>
        </div>
        <div
          style={{
            display: 'flex',
            marginTop: 56,
            fontSize: 76,
            fontWeight: 800,
            lineHeight: 0.98,
            letterSpacing: -2,
            color: c.ink,
          }}
        >
          The appointment book that fills itself
        </div>
        <div style={{ display: 'flex', marginTop: 'auto', fontSize: 28, color: c.inkMute }}>
          Free for 6 months. Then ₹299 or $10 per location a month.
        </div>
      </div>
      <div
        style={{
          display: 'flex',
          width: 430,
          borderRadius: 18,
          border: `2px solid ${c.border}`,
          background: c.surface,
          padding: 16,
          gap: 10,
          position: 'relative',
        }}
      >
        {[0, 1, 2].map((col) => (
          <div
            key={col}
            style={{
              display: 'flex',
              flex: 1,
              position: 'relative',
              background: c.bg,
              borderRadius: 10,
            }}
          >
            {BLOCKS.filter((b) => b[0] === col).map(([, start, len, name]) => (
              <div
                key={name}
                style={{
                  position: 'absolute',
                  left: 6,
                  right: 6,
                  top: 12 + start * HOUR,
                  height: len * HOUR - 6,
                  display: 'flex',
                  alignItems: 'flex-start',
                  padding: '6px 10px',
                  borderRadius: 8,
                  border: `2px solid ${c.borderStrong}`,
                  borderLeft: `6px solid ${c.ink}`,
                  background: c.surface,
                  fontSize: 20,
                  fontWeight: 600,
                  color: c.ink,
                }}
              >
                {name}
              </div>
            ))}
          </div>
        ))}
        <div
          style={{
            position: 'absolute',
            left: 8,
            right: 8,
            top: 16 + 12 + 2.75 * HOUR,
            height: 4,
            background: c.brand,
            display: 'flex',
          }}
        />
      </div>
    </div>,
    size,
  );
}
