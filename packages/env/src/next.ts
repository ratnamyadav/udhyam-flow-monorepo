// Type-safe env for the Next apps (web + admin), validated once on first
// import — next.config.ts imports it, so a missing DATABASE_URL or
// BETTER_AUTH_SECRET crashes `next dev` / `next build` with a readable error
// instead of blowing up in a request handler later.
//
// Server code reads `env.X`; reading a server-only var from a client component
// throws instead of silently returning undefined.
//
// Client vars are listed by literal `process.env.NEXT_PUBLIC_*` access because
// Next only inlines literal references into the browser bundle (this package
// is in both apps' transpilePackages, so the inlining applies here too).

import { createEnv } from '@t3-oss/env-nextjs';
import { z } from 'zod';
import { clientEnvShape } from './client';
import { serverEnvShape } from './server';

export const env = createEnv({
  server: {
    ...serverEnvShape,
    // Set by Vercel ('production' | 'preview' | 'development'); Sentry tag.
    VERCEL_ENV: z.string().optional(),
  },
  client: {
    ...clientEnvShape,
    NEXT_PUBLIC_VERCEL_ENV: z.string().optional(),
  },
  shared: {
    NODE_ENV: z.enum(['development', 'test', 'production']).optional(),
  },
  experimental__runtimeEnv: {
    NODE_ENV: process.env.NODE_ENV,
    NEXT_PUBLIC_APP_URL: process.env.NEXT_PUBLIC_APP_URL,
    NEXT_PUBLIC_AUTH_URL: process.env.NEXT_PUBLIC_AUTH_URL,
    NEXT_PUBLIC_SENTRY_DSN: process.env.NEXT_PUBLIC_SENTRY_DSN,
    NEXT_PUBLIC_VERCEL_ENV: process.env.NEXT_PUBLIC_VERCEL_ENV,
  },
  // Escape hatch for builds without secrets (e.g. a Docker image build that
  // gets its env at run time): SKIP_ENV_VALIDATION=1 pnpm build.
  skipValidation: !!process.env.SKIP_ENV_VALIDATION,
  emptyStringAsUndefined: true,
  onValidationError: (issues) => {
    const lines = issues.map((issue) => {
      const key = (issue.path ?? [])
        .map((segment) => (typeof segment === 'object' ? segment.key : segment))
        .join('.');
      return `  • ${String(key)}: ${issue.message}`;
    });
    throw new Error(
      `Invalid or missing env vars:\n${lines.join('\n')}\n\nSee .env.example for the full list.`,
    );
  },
});
