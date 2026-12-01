// Load the monorepo-root .env first: @udyamflow/env/next validates
// process.env as soon as it is imported, and import order is evaluation order.
import './load-root-env';
import { withSentryConfig } from '@sentry/nextjs';
// Validate every required env var at boot — a missing DATABASE_URL or
// BETTER_AUTH_SECRET should crash here with a readable error instead of
// blowing up in a request handler later.
import { env } from '@udyamflow/env/next';
import type { NextConfig } from 'next';

const config: NextConfig = {
  reactStrictMode: true,
  transpilePackages: [
    '@udyamflow/api',
    '@udyamflow/auth',
    '@udyamflow/db',
    '@udyamflow/env',
    '@udyamflow/storage',
    '@udyamflow/tokens',
    '@udyamflow/ui',
  ],
  experimental: {
    optimizePackageImports: ['@udyamflow/ui'],
  },
};

// withSentryConfig is a no-op at runtime when SENTRY_DSN is unset. We only
// enable source-map upload when SENTRY_AUTH_TOKEN is also present — that's
// the secret required by Sentry's CLI to upload artifacts during build.
export default withSentryConfig(config, {
  silent: true,
  disableLogger: true,
  widenClientFileUpload: true,
  authToken: env.SENTRY_AUTH_TOKEN,
  org: env.SENTRY_ORG,
  project: env.SENTRY_PROJECT,
  // Skip Sentry instrumentation tooling work when not configured — keeps
  // build clean for contributors without Sentry credentials.
  sourcemaps: { disable: !env.SENTRY_AUTH_TOKEN },
});
