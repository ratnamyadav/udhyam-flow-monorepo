import { Effect } from 'effect';
import { errorForStatus, type ProviderCallError } from './effect/errors';
import { type HttpService, makeHttp } from './effect/http';
import { env } from './env';

// Email sender via Resend. Falls back to console logs when RESEND_API_KEY is
// unset — keeps local dev quiet (no account required) but obvious enough to
// notice in the terminal.

export type SendEmailArgs = {
  to: string;
  subject: string;
  html: string;
  /**
   * Resend `Idempotency-Key`: a retry with the same key never sends twice
   * (Resend remembers keys for 24h), which also lets the HTTP layer retry
   * timeouts and 5xx safely.
   */
  idempotencyKey?: string;
};

/** `sent`: the provider accepted it. `logged`: no credentials, printed in dev instead. */
export type Delivery = 'sent' | 'logged';

export function emailEffect(
  http: HttpService,
  { to, subject, html, idempotencyKey }: SendEmailArgs,
): Effect.Effect<Delivery, ProviderCallError> {
  return Effect.suspend(() => {
    const apiKey = env.RESEND_API_KEY;
    const from = env.EMAIL_FROM ?? 'UdyamFlow <noreply@udyamflow.com>';

    if (!apiKey) {
      return Effect.sync(() => {
        console.log('────── email (no RESEND_API_KEY) ──────');
        console.log(`To:      ${to}`);
        console.log(`From:    ${from}`);
        console.log(`Subject: ${subject}`);
        console.log(html);
        console.log('────────────────────────────────────────');
        return 'logged' as const;
      });
    }

    return http
      .request({
        provider: 'resend',
        method: 'POST',
        url: 'https://api.resend.com/emails',
        headers: {
          Authorization: `Bearer ${apiKey}`,
          'Content-Type': 'application/json',
          ...(idempotencyKey ? { 'Idempotency-Key': idempotencyKey.slice(0, 256) } : {}),
        },
        body: JSON.stringify({ from, to, subject, html }),
        idempotencyKey,
      })
      .pipe(
        Effect.flatMap((res) =>
          res.ok
            ? Effect.succeed('sent' as const)
            : Effect.fail(
                errorForStatus({
                  provider: 'resend',
                  status: res.status,
                  message: `Resend send failed (${res.status}): ${res.text}`,
                  body: res.text,
                }),
              ),
        ),
      );
  });
}

export async function sendEmail(args: SendEmailArgs): Promise<void> {
  await Effect.runPromise(emailEffect(makeHttp(), args));
}
