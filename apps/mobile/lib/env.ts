import { createEnv } from '@t3-oss/env-core';
import Constants from 'expo-constants';
import { z } from 'zod';

// Validated at import (lib/auth.ts and lib/trpc.tsx import this at startup).
// app.config.ts checks the same vars at build time — keep the two in sync.
// Metro only inlines literal `process.env.EXPO_PUBLIC_*` references, so every
// var is listed by name in runtimeEnv.
export const env = createEnv({
  clientPrefix: 'EXPO_PUBLIC_',
  client: {
    // Optional: see the fallbacks below.
    EXPO_PUBLIC_AUTH_URL: z.url().optional(),
  },
  runtimeEnv: {
    EXPO_PUBLIC_AUTH_URL: process.env.EXPO_PUBLIC_AUTH_URL,
  },
  emptyStringAsUndefined: true,
});

// Base URL of the web app (BetterAuth handler + tRPC API + web booking pages).
//
// Resolution order:
//   1. EXPO_PUBLIC_AUTH_URL — from the shell, apps/mobile/.env, or the monorepo
//      root .env (app.config.ts / metro.config.js load ../../.env too).
//   2. In development, the machine running Metro: `Constants.expoConfig.hostUri`
//      is "<lan-ip>:<metro-port>", and `pnpm dev` serves the web app on :3000.
//      `localhost` would point at the phone itself on a real device.
//   3. Production fallback.
const PRODUCTION_URL = 'https://udyamflow.com';
const DEV_API_PORT = 3000;

function devHostUrl(): string | null {
  const hostUri = Constants.expoConfig?.hostUri;
  if (!hostUri) return null;
  // Strip the Metro port ("192.168.1.20:8081" → "192.168.1.20").
  const host = hostUri
    .replace(/^[a-z]+:\/\//i, '')
    .split('/')[0]
    ?.replace(/:\d+$/, '');
  return host ? `http://${host}:${DEV_API_PORT}` : null;
}

function resolveAuthUrl(): string {
  const fromEnv = env.EXPO_PUBLIC_AUTH_URL;
  if (fromEnv) return fromEnv;
  if (__DEV__) return devHostUrl() ?? `http://localhost:${DEV_API_PORT}`;
  return PRODUCTION_URL;
}

export const AUTH_URL = resolveAuthUrl().replace(/\/+$/, '');

/** Contact, FAQ and account-deletion help (also the store "Support URL"). */
export const SUPPORT_URL = `${AUTH_URL}/support`;

/** Legal pages on the web app, linked from sign-up and Settings. */
export const LEGAL_URLS = {
  privacy: `${AUTH_URL}/legal/privacy`,
  terms: `${AUTH_URL}/legal/terms`,
  cancellation: `${AUTH_URL}/legal/cancellation`,
} as const;
