import { env } from '@udyamflow/env/next';

// The main (owner + public booking) app.
export const APP_URL = (env.NEXT_PUBLIC_APP_URL ?? 'https://udyamflow.com').replace(/\/+$/, '');

export function bookingLink(slug: string): string {
  return `${APP_URL}/book/${slug}`;
}
