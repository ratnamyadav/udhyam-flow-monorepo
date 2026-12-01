// Browser-visible (NEXT_PUBLIC_*) env schemas. Validated by ./next, which
// the Next apps import as `env`.

import { z } from 'zod';

// A plain shape so ./next (`createEnv`) and ./server can reuse the schemas.
export const clientEnvShape = {
  NEXT_PUBLIC_APP_URL: z.url(),
  NEXT_PUBLIC_AUTH_URL: z.url(),
  // Public Sentry DSN (browser bundle) — kept identical to SENTRY_DSN in
  // most setups but separated so secrets-management tooling can tell them
  // apart.
  NEXT_PUBLIC_SENTRY_DSN: z.string().optional(),
};
