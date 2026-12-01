import type { ConfigContext, ExpoConfig } from 'expo/config';
import './load-root-env';
import { createEnv } from '@t3-oss/env-core';
import { z } from 'zod';

// Fail `expo start` / `expo export` / EAS builds on a malformed EXPO_PUBLIC_*
// value: Metro inlines these at bundle time, and lib/env.ts would otherwise
// only reject it when the installed app launches. Mirrors lib/env.ts (this
// file can't import it — Expo's config loader doesn't transpile imported TS).
createEnv({
  clientPrefix: 'EXPO_PUBLIC_',
  client: { EXPO_PUBLIC_AUTH_URL: z.url().optional() },
  runtimeEnv: process.env,
  emptyStringAsUndefined: true,
});

// Static config lives in app.json; this wrapper exists so the monorepo root
// .env (EXPO_PUBLIC_AUTH_URL, …) is loaded before Expo reads the environment.
export default ({ config }: ConfigContext): ExpoConfig => ({
  ...config,
  name: config.name ?? 'UdyamFlow',
  slug: config.slug ?? 'udyamflow',
});
