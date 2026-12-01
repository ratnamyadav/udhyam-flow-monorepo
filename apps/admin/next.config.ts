// Load the monorepo-root .env first: @udyamflow/env/next validates
// process.env as soon as it is imported, and import order is evaluation order.
import './load-root-env';
import { withSentryConfig } from '@sentry/nextjs';
// Validates every env var at boot.
import { env } from '@udyamflow/env/next';
import type { NextConfig } from 'next';

const config: NextConfig = {
  reactStrictMode: true,
  transpilePackages: [
    '@udyamflow/api',
    '@udyamflow/auth',
    '@udyamflow/db',
    '@udyamflow/env',
    '@udyamflow/notifications',
    '@udyamflow/storage',
    '@udyamflow/tokens',
    '@udyamflow/ui',
  ],
};

export default withSentryConfig(config, {
  silent: true,
  disableLogger: true,
  widenClientFileUpload: true,
  authToken: env.SENTRY_AUTH_TOKEN,
  org: env.SENTRY_ORG,
  project: env.SENTRY_PROJECT,
  sourcemaps: { disable: !env.SENTRY_AUTH_TOKEN },
});
