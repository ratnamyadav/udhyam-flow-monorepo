import { designColors, isHexColor, readableTextOn } from '@udyamflow/tokens';
import { ImageResponse } from 'next/og';
import { defaultHeadline, professionFor } from '@/lib/booking-copy';
import { loadPublicTenant } from '@/lib/public-tenant';

// Share preview for a booking link (WhatsApp, iMessage, Slack): the
// business's name and headline on their own colour. Generated, so every
// tenant gets one without uploading anything.

export const size = { width: 1200, height: 630 };
export const contentType = 'image/png';
export const alt = 'Book online';

// ImageResponse can't read CSS variables, so the neutral fallback uses the
// light token values directly.
const INK = designColors.light.ink;
const MIST = designColors.light.bg;
const MUTE = designColors.light.inkMute;

export default async function Image({ params }: { params: Promise<{ orgSlug: string }> }) {
  const { orgSlug } = await params;
  const tenant = await loadPublicTenant(orgSlug);
  const name = tenant?.org.name ?? 'UdyamFlow';
  const accent = tenant && isHexColor(tenant.theme.accent) ? tenant.theme.accent : INK;
  const soft = tenant && isHexColor(tenant.theme.accentSoft) ? tenant.theme.accentSoft : MIST;
  const ink = tenant && isHexColor(tenant.theme.accentInk) ? tenant.theme.accentInk : INK;
  const headline =
    tenant?.settings?.bookingHeadline?.trim() ||
    defaultHeadline(professionFor(tenant?.theme.profession));
  const mark = (tenant?.theme.logo || name.slice(0, 2)).slice(0, 3).toUpperCase();

  return new ImageResponse(
    <div
      style={{
        width: '100%',
        height: '100%',
        display: 'flex',
        flexDirection: 'column',
        justifyContent: 'space-between',
        background: soft,
        color: ink,
        padding: 72,
      }}
    >
      <div style={{ display: 'flex', alignItems: 'center', gap: 28 }}>
        <div
          style={{
            width: 120,
            height: 120,
            borderRadius: 24,
            background: accent,
            color: readableTextOn(accent),
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            fontSize: 48,
            fontWeight: 700,
          }}
        >
          {mark}
        </div>
        <div style={{ fontSize: 52, fontWeight: 700, maxWidth: 880, lineHeight: 1.1 }}>{name}</div>
      </div>
      <div style={{ display: 'flex', flexDirection: 'column', gap: 18 }}>
        <div style={{ fontSize: 76, fontWeight: 700, lineHeight: 1.05, maxWidth: 1000 }}>
          {headline.slice(0, 90)}
        </div>
        <div style={{ fontSize: 30, color: tenant ? ink : MUTE, opacity: 0.85 }}>
          Pick a time and book online
        </div>
      </div>
    </div>,
    size,
  );
}
