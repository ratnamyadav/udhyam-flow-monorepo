import { type Db, schema } from '@udyamflow/db';
import { beforeAll, expect, it } from 'vitest';
import { createTestDb, publicCaller, seedOrg, uid, userCaller } from './helpers/harness';

let db: Db;
beforeAll(async () => {
  db = await createTestDb();
});

async function signedIn() {
  const userId = uid('usr');
  await db
    .insert(schema.user)
    .values({ id: userId, name: 'Owner', email: `${userId}@example.com` })
    .onConflictDoNothing();
  return userCaller(db, userId, null);
}

it('reports a free booking link as available', async () => {
  const caller = await signedIn();
  const res = await caller.onboarding.slugAvailable({
    slug: `free-${uid('s').replace(/_/g, '-')}`,
  });
  expect(res).toEqual({ available: true, suggestion: null });
});

it('reports a taken booking link and suggests a free alternative', async () => {
  const f = await seedOrg(db);
  const caller = await signedIn();
  const res = await caller.onboarding.slugAvailable({ slug: f.slug });
  expect(res.available).toBe(false);
  expect(res.suggestion).toBe(`${f.slug}-in`);
});

it('skips suggestions that are also taken', async () => {
  const f = await seedOrg(db);
  await db
    .insert(schema.organization)
    .values({ id: uid('org'), name: 'Clash', slug: `${f.slug}-in` });
  const caller = await signedIn();
  const res = await caller.onboarding.slugAvailable({ slug: f.slug });
  expect(res).toEqual({ available: false, suggestion: `${f.slug}-online` });
});

it('agrees with createOrganization about what is taken', async () => {
  const caller = await signedIn();
  const slug = `race-${uid('s').replace(/_/g, '-')}`;
  expect((await caller.onboarding.slugAvailable({ slug })).available).toBe(true);
  await caller.onboarding.createOrganization({ name: 'Race Clinic', slug, templateId: 'doctor' });
  expect((await caller.onboarding.slugAvailable({ slug })).available).toBe(false);
});

it('rejects links that break the booking-link rule', async () => {
  const caller = await signedIn();
  await expect(caller.onboarding.slugAvailable({ slug: 'Bad Slug' })).rejects.toThrow();
  await expect(caller.onboarding.slugAvailable({ slug: '-a' })).rejects.toThrow();
});

it('requires a signed-in user', async () => {
  await expect(publicCaller(db).onboarding.slugAvailable({ slug: 'any-clinic' })).rejects.toThrow();
});
