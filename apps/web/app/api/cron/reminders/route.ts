import { deliverOutbox, expireStaleHolds, log, withLogContext } from '@udyamflow/api';
import { bearerToken, runReminders, secretsMatch } from '@udyamflow/api/whatsapp';
import { db } from '@udyamflow/db';
import { env } from '@udyamflow/env/next';
import type { NextRequest } from 'next/server';

// Hourly cron, triggered by .github/workflows/reminders.yml (any scheduler
// works) with `Authorization: Bearer ${CRON_SECRET}`; anything else gets a
// 401. Each run:
//   1. releases lapsed checkout holds across all tenants (request paths only
//      expire holds in their own scope);
//   2. sweeps the notification outbox (confirmations whose immediate
//      delivery failed or never ran);
//   3. sends WhatsApp (with Confirm / Cancel / Reschedule buttons) or SMS for
//      confirmed bookings starting in ~24h.
// Work stops being started at the deadline so the function returns before
// the platform kills it; whatever is left waits for the next run.

export const maxDuration = 60;
const DEADLINE_MARGIN_MS = 10_000;

export async function GET(req: NextRequest) {
  const secret = env.CRON_SECRET;
  if (!secret) {
    return new Response('CRON_SECRET not configured', { status: 503 });
  }
  if (!secretsMatch(bearerToken(req.headers.get('authorization')), secret)) {
    return new Response('Unauthorized', { status: 401 });
  }

  const runId = crypto.randomUUID();
  return withLogContext({ requestId: runId, job: 'cron.reminders' }, async () => {
    const deadline = new Date(Date.now() + maxDuration * 1000 - DEADLINE_MARGIN_MS);
    await expireStaleHolds(db);
    // Half the budget at most for the sweep; reminders are time-boxed too.
    const outbox = await deliverOutbox(db, {
      drain: true,
      deadline: new Date(Math.min(deadline.getTime(), Date.now() + (maxDuration * 1000) / 2)),
    });
    const result = await runReminders(db, {
      appUrl: env.NEXT_PUBLIC_APP_URL ?? req.nextUrl.origin,
      deadline,
    });
    log.info('cron.reminders.done', { ...result, outbox });
    return Response.json({ ok: true, ...result, outbox });
  });
}
