import { env } from '@udyamflow/env/next';
import type { MetadataRoute } from 'next';

const BASE = env.NEXT_PUBLIC_APP_URL ?? 'https://udyamflow.com';

export default function robots(): MetadataRoute.Robots {
  return {
    rules: [
      {
        userAgent: '*',
        allow: ['/', '/pricing', '/sign-in', '/sign-up', '/legal/'],
        disallow: ['/dashboard', '/settings', '/bookings', '/customers', '/api', '/book/'],
      },
    ],
    sitemap: `${BASE}/sitemap.xml`,
  };
}
