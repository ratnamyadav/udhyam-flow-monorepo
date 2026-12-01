import * as Sentry from '@sentry/nextjs';
import { diagnosticPrivacyOptions } from '@udyamflow/env/privacy';

const dsn = process.env.SENTRY_DSN;

if (dsn) {
  Sentry.init({
    dsn,
    // Strip customer data from errors and traces before they leave the app.
    ...diagnosticPrivacyOptions,
    tracesSampleRate: 0.1,
    environment: process.env.VERCEL_ENV ?? process.env.NODE_ENV ?? 'development',
  });
}
