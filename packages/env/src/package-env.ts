// Typed env for the shared server packages (api, auth, db, notifications,
// storage). Each package declares just the variables it reads:
//
//   export const env = createPackageEnv(['STRIPE_SECRET_KEY', 'CASHFREE_ENV']);
//
// - Same schemas as the apps (./server + ./client), so a value that is set
//   but malformed fails with the same readable error.
// - Every key is optional here. Whether a variable is *required* depends on
//   the process: the Next apps enforce the full schema at boot (./next), and
//   scripts check what they need (e.g. db/client throws without
//   DATABASE_URL). Libraries keep their existing fallbacks.
// - Validated lazily on first read and cached, so importing a package never
//   throws. Under Vitest it re-reads process.env on every access, because
//   tests change variables between (and within) cases.

import { createEnv } from '@t3-oss/env-core';
import { z } from 'zod';
import { clientEnvShape } from './client';
import { serverEnvShape } from './server';

const SHAPE = {
  ...serverEnvShape,
  ...clientEnvShape,
  NODE_ENV: z.enum(['development', 'test', 'production']),
};
type Shape = typeof SHAPE;
export type PackageEnvKey = keyof Shape;

type OptionalShape<K extends PackageEnvKey> = { [P in K]: z.ZodOptional<Shape[P]> };
export type PackageEnv<K extends PackageEnvKey> = {
  readonly [P in K]: z.infer<OptionalShape<K>[P]>;
};

export function createPackageEnv<const K extends PackageEnvKey>(keys: readonly K[]): PackageEnv<K> {
  const server = Object.fromEntries(
    keys.map((key) => [key, SHAPE[key].optional()]),
  ) as unknown as OptionalShape<K>;

  const build = (): PackageEnv<K> =>
    createEnv({
      server,
      // A copy: emptyStringAsUndefined deletes keys from the object it's given.
      runtimeEnv: { ...process.env },
      // Packages only run on the server (or in its SSR pass).
      isServer: true,
      emptyStringAsUndefined: true,
      skipValidation: !!process.env.SKIP_ENV_VALIDATION,
      onValidationError: (issues) => {
        const lines = issues.map((issue) => {
          const key = (issue.path ?? [])
            .map((segment) => (typeof segment === 'object' ? segment.key : segment))
            .join('.');
          return `  • ${String(key)}: ${issue.message}`;
        });
        throw new Error(`Invalid env vars:\n${lines.join('\n')}\n\nSee .env.example.`);
      },
    }) as PackageEnv<K>;

  let cached: PackageEnv<K> | undefined;
  const current = (): PackageEnv<K> => {
    if (process.env.VITEST) return build();
    if (!cached) cached = build();
    return cached;
  };

  return new Proxy({} as PackageEnv<K>, {
    get(_target, key) {
      if (typeof key !== 'string' || !(keys as readonly string[]).includes(key)) return undefined;
      return current()[key as K];
    },
    has(_target, key) {
      return typeof key === 'string' && (keys as readonly string[]).includes(key);
    },
  });
}
