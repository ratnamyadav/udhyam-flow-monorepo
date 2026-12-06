import { env } from '@udyamflow/env/next';
import type { MetadataRoute } from 'next';

const BASE = (env.NEXT_PUBLIC_APP_URL ?? 'https://udyamflow.com').replace(/\/+$/, '');

// Public marketing pages only. Tenant booking pages are noindex (see
// generateMetadata in app/book/[orgSlug]/page.tsx); app, onboarding and
// sign-in pages aren't useful search results.
const PAGES: Array<{
  path: string;
  changeFrequency: MetadataRoute.Sitemap[number]['changeFrequency'];
  priority: number;
  updated: string;
}> = [
  { path: '/', changeFrequency: 'weekly', priority: 1, updated: '2026-12-06' },
  { path: '/pricing', changeFrequency: 'monthly', priority: 0.8, updated: '2026-12-06' },
  { path: '/sign-up', changeFrequency: 'yearly', priority: 0.6, updated: '2026-12-06' },
  { path: '/support', changeFrequency: 'monthly', priority: 0.4, updated: '2026-12-06' },
  { path: '/legal/privacy', changeFrequency: 'yearly', priority: 0.2, updated: '2026-11-25' },
  { path: '/legal/terms', changeFrequency: 'yearly', priority: 0.2, updated: '2026-11-19' },
  { path: '/legal/cancellation', changeFrequency: 'yearly', priority: 0.2, updated: '2026-12-06' },
  {
    path: '/legal/delete-account',
    changeFrequency: 'yearly',
    priority: 0.2,
    updated: '2026-11-25',
  },
];

export default function sitemap(): MetadataRoute.Sitemap {
  return PAGES.map((p) => ({
    url: `${BASE}${p.path === '/' ? '' : p.path}`,
    lastModified: new Date(p.updated),
    changeFrequency: p.changeFrequency,
    priority: p.priority,
  }));
}
