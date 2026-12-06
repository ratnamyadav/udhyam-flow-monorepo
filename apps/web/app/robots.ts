import { env } from '@udyamflow/env/next';
import type { MetadataRoute } from 'next';

const BASE = (env.NEXT_PUBLIC_APP_URL ?? 'https://udyamflow.com').replace(/\/+$/, '');

export default function robots(): MetadataRoute.Robots {
  return {
    rules: [
      {
        userAgent: '*',
        allow: ['/', '/pricing', '/support', '/sign-in', '/sign-up', '/legal/'],
        disallow: [
          '/dashboard',
          '/settings',
          '/bookings',
          '/customers',
          '/api',
          // Tenant booking pages are indexable once set up (they say so in
          // their own robots meta); their private sub-pages are not.
          '/book/*/confirmation',
          '/book/*/memberships/',
          '/pay/',
          '/checkout/',
          '/invoice/',
          '/manage-booking',
          '/onboarding',
          '/accept-invitation',
          '/oauth',
          '/pay/',
          '/invoice/',
        ],
      },
    ],
    sitemap: `${BASE}/sitemap.xml`,
  };
}
