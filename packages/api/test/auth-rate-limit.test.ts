import { takeAuthRateLimit } from '@udyamflow/db';
import { beforeAll, describe, expect, it } from 'vitest';
import { createTestDb } from './helpers/harness';

let db: Awaited<ReturnType<typeof createTestDb>>;
beforeAll(async () => {
  db = await createTestDb();
});

describe('takeAuthRateLimit', () => {
  it('allows up to the limit inside a window, then refuses', async () => {
    const key = `otp:send:email:${Math.random()}@example.com`;
    const results = [];
    for (let i = 0; i < 4; i++) results.push(await takeAuthRateLimit(db, key, 3, 900));
    expect(results).toEqual([true, true, true, false]);
  });

  it('keeps separate budgets per key', async () => {
    const a = `otp:send:ip:a-${Math.random()}`;
    const b = `otp:send:ip:b-${Math.random()}`;
    expect(await takeAuthRateLimit(db, a, 1, 900)).toBe(true);
    expect(await takeAuthRateLimit(db, a, 1, 900)).toBe(false);
    expect(await takeAuthRateLimit(db, b, 1, 900)).toBe(true);
  });

  it('starts a fresh window once the old one has expired', async () => {
    const key = `otp:cooldown:${Math.random()}@example.com`;
    expect(await takeAuthRateLimit(db, key, 1, 1)).toBe(true);
    expect(await takeAuthRateLimit(db, key, 1, 1)).toBe(false);
    await new Promise((r) => setTimeout(r, 1100));
    expect(await takeAuthRateLimit(db, key, 1, 1)).toBe(true);
  });
});
