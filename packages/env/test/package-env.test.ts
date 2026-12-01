import { afterEach, describe, expect, it, vi } from 'vitest';
import { createPackageEnv } from '../src/package-env';

afterEach(() => vi.unstubAllEnvs());

describe('createPackageEnv', () => {
  const env = createPackageEnv(['STRIPE_SECRET_KEY', 'CASHFREE_ENV', 'DATABASE_URL']);

  it('reads the current value (tests can change env between cases)', () => {
    vi.stubEnv('STRIPE_SECRET_KEY', 'sk_test_1');
    expect(env.STRIPE_SECRET_KEY).toBe('sk_test_1');
    vi.stubEnv('STRIPE_SECRET_KEY', 'sk_test_2');
    expect(env.STRIPE_SECRET_KEY).toBe('sk_test_2');
  });

  it('treats every key as optional and empty strings as unset', () => {
    vi.stubEnv('DATABASE_URL', '');
    expect(env.DATABASE_URL).toBeUndefined();
    expect(process.env.DATABASE_URL).toBe('');
  });

  it('rejects a malformed value with a readable message', () => {
    vi.stubEnv('CASHFREE_ENV', 'staging');
    expect(() => env.CASHFREE_ENV).toThrow(/CASHFREE_ENV/);
  });

  it('only exposes the keys the package declared', () => {
    vi.stubEnv('RESEND_API_KEY', 're_123');
    expect((env as Record<string, unknown>).RESEND_API_KEY).toBeUndefined();
  });
});
