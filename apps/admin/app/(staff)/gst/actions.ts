'use server';

import { formatLakh } from '@udyamflow/api/gst';
import { db, schema } from '@udyamflow/db';
import { eq } from 'drizzle-orm';
import { revalidatePath } from 'next/cache';
import { requireAdmin, rupeesToPaise } from '@/lib/admin';
import type { LimitFormState } from './limit-state';

// Server actions for /gst, used with useActionState so each form shows its
// own pending, error and success state. Each one re-checks the admin role:
// actions are public POST endpoints regardless of which page renders them.

const MIN_LIMIT_CENTS = 1_00_000_00; // ₹1 lakh — guards against typos

function parseLimit(
  form: FormData,
): { ok: true; cents: number | null } | { ok: false; error: string } {
  let cents: number | null;
  try {
    cents = rupeesToPaise(form.get('limit'));
  } catch {
    return { ok: false, error: 'Enter an amount in rupees, like 2000000 for ₹20 lakh.' };
  }
  if (cents !== null && cents < MIN_LIMIT_CENTS)
    return { ok: false, error: 'The limit must be at least ₹1 lakh (100000).' };
  return { ok: true, cents };
}

function failed(form: FormData, error: string): LimitFormState {
  return { status: 'error', error, value: String(form.get('limit') ?? ''), at: Date.now() };
}

// Platform default GST registration limit. Empty = statutory ₹20 lakh.
export async function setPlatformTurnoverLimit(
  _prev: LimitFormState,
  form: FormData,
): Promise<LimitFormState> {
  const admin = await requireAdmin();
  const parsed = parseLimit(form);
  if (!parsed.ok) return failed(form, parsed.error);
  const values = {
    gstTurnoverLimitCents: parsed.cents,
    updatedByUserId: admin.id,
    updatedAt: new Date(),
  };
  try {
    await db
      .insert(schema.platformSettings)
      .values({ id: schema.PLATFORM_SETTINGS_ID, ...values })
      .onConflictDoUpdate({ target: schema.platformSettings.id, set: values });
  } catch (err) {
    console.error('setPlatformTurnoverLimit', err);
    return failed(form, "Couldn't save the default. Try again in a moment.");
  }
  revalidatePath('/gst');
  return {
    status: 'saved',
    message: parsed.cents
      ? `Default limit set to ${formatLakh(parsed.cents)}`
      : 'Default limit back to the statutory ₹20 lakh',
    at: Date.now(),
  };
}

// Per-store limit. Empty = back to the default (state rule / platform).
export async function setStoreTurnoverLimit(
  _prev: LimitFormState,
  form: FormData,
): Promise<LimitFormState> {
  await requireAdmin();
  const organizationId = String(form.get('organizationId') ?? '');
  const [org] = organizationId
    ? await db
        .select({ id: schema.organization.id, name: schema.organization.name })
        .from(schema.organization)
        .where(eq(schema.organization.id, organizationId))
    : [];
  if (!org) return failed(form, 'This store no longer exists. Reload the page.');
  const parsed = parseLimit(form);
  if (!parsed.ok) return failed(form, parsed.error);
  try {
    await db
      .insert(schema.tenantSettings)
      .values({ organizationId, gstTurnoverLimitCents: parsed.cents })
      .onConflictDoUpdate({
        target: schema.tenantSettings.organizationId,
        set: { gstTurnoverLimitCents: parsed.cents, updatedAt: new Date() },
      });
  } catch (err) {
    console.error('setStoreTurnoverLimit', err);
    return failed(form, "Couldn't save the limit. Try again in a moment.");
  }
  revalidatePath('/gst');
  return {
    status: 'saved',
    message: parsed.cents
      ? `${org.name}: limit set to ${formatLakh(parsed.cents)}`
      : `${org.name}: back to the default limit`,
    at: Date.now(),
  };
}
