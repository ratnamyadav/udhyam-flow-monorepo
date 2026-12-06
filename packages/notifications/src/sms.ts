import { Effect } from 'effect';
import { errorForStatus, type ProviderCallError } from './effect/errors';
import { type HttpService, makeHttp } from './effect/http';
import type { Delivery } from './email';
import { env } from './env';

// MSG91 SMS sender. Uses MSG91's Flow API — the `flow_id` is the template id
// (templates must be DLT-approved in India). Falls back to console.log in dev
// when MSG91_AUTH_KEY is unset.
//
// Phone numbers are normalised to E.164 — anything starting with `+` is left
// alone; pure-digit Indian numbers (10 digits) get a `+91` prefix.
//
// MSG91 has no idempotency key, so a send is never retried at the HTTP
// level (a timeout may still have delivered it); the notification outbox
// decides whether to try again.

export type SendSmsArgs = {
  to: string; // E.164 ('+9198…') preferred
  body: string;
  // Variables that fill the DLT-approved template. Keys must match what's
  // configured in MSG91.
  variables?: Record<string, string | number>;
  // MSG91 Flow template to use. Defaults to MSG91_SMS_TEMPLATE_ID (the
  // booking-confirmation template) — pass another for other message kinds.
  templateId?: string;
};

function normalizePhone(raw: string): string {
  const digits = raw.replace(/[^\d+]/g, '');
  if (digits.startsWith('+')) return digits;
  if (digits.length === 10) return `+91${digits}`;
  if (digits.length === 12 && digits.startsWith('91')) return `+${digits}`;
  return digits;
}

export function smsEffect(
  http: HttpService,
  { to, body, variables, templateId }: SendSmsArgs,
): Effect.Effect<Delivery, ProviderCallError> {
  return Effect.suspend(() => {
    const authKey = env.MSG91_AUTH_KEY;
    const flowId = templateId ?? env.MSG91_SMS_TEMPLATE_ID;
    const sender = env.MSG91_SMS_SENDER;

    if (!authKey || !flowId) {
      return Effect.sync(() => {
        console.log('────── sms (no MSG91 config) ──────');
        console.log(`To:   ${to}`);
        console.log(`Body: ${body}`);
        if (variables) console.log('Vars:', variables);
        console.log('───────────────────────────────────');
        return 'logged' as const;
      });
    }

    const mobiles = normalizePhone(to).replace(/^\+/, '');
    return http
      .request({
        provider: 'msg91',
        method: 'POST',
        url: 'https://control.msg91.com/api/v5/flow/',
        headers: { authkey: authKey, 'Content-Type': 'application/json' },
        body: JSON.stringify({
          template_id: flowId,
          sender,
          recipients: [{ mobiles, ...variables }],
        }),
      })
      .pipe(
        Effect.flatMap((res) =>
          res.ok
            ? Effect.succeed('sent' as const)
            : Effect.fail(
                errorForStatus({
                  provider: 'msg91',
                  status: res.status,
                  message: `MSG91 SMS failed (${res.status}): ${res.text}`,
                  body: res.text,
                }),
              ),
        ),
      );
  });
}

export async function sendSMS(args: SendSmsArgs): Promise<void> {
  await Effect.runPromise(smsEffect(makeHttp(), args));
}
