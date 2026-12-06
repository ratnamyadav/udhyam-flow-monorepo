import { Context, Effect, Layer } from 'effect';
import { type Delivery, emailEffect, type SendEmailArgs } from '../email';
import { type SendSmsArgs, smsEffect } from '../sms';
import { type SendWhatsAppArgs, whatsAppEffect, whatsAppTextEffect } from '../whatsapp';
import type { ProviderCallError } from './errors';
import { Http } from './http';

// Customer messaging as an Effect service. Each channel resolves to
// `sent` (provider accepted) or `logged` (no credentials: printed in dev),
// or fails with a typed provider error. Callers compose channels with
// `Effect.all(..., { concurrency, mode: 'result' })` and record the
// per-channel outcome (see packages/api/src/notify.ts and the outbox).

export type NotifierService = {
  readonly email: (args: SendEmailArgs) => Effect.Effect<Delivery, ProviderCallError>;
  readonly sms: (args: SendSmsArgs) => Effect.Effect<Delivery, ProviderCallError>;
  readonly whatsApp: (args: SendWhatsAppArgs) => Effect.Effect<Delivery, ProviderCallError>;
  readonly whatsAppText: (args: {
    to: string;
    text: string;
  }) => Effect.Effect<Delivery, ProviderCallError>;
};

export class Notifier extends Context.Service<Notifier, NotifierService>()('udyamflow/Notifier') {}

/** Real providers (Resend, MSG91) over the Http service. */
export const NotifierLive = Layer.effect(
  Notifier,
  Effect.gen(function* () {
    const http = yield* Http;
    return {
      email: (args) => emailEffect(http, args),
      sms: (args) => smsEffect(http, args),
      whatsApp: (args) => whatsAppEffect(http, args),
      whatsAppText: (args) => whatsAppTextEffect(http, args),
    } satisfies NotifierService;
  }),
);

export type SentMessage =
  | { channel: 'email'; args: SendEmailArgs }
  | { channel: 'sms'; args: SendSmsArgs }
  | { channel: 'whatsApp'; args: SendWhatsAppArgs }
  | { channel: 'whatsAppText'; args: { to: string; text: string } };

/**
 * Records every message in `sent` instead of calling a provider. `fail`
 * can return an error to simulate a provider failure for a message.
 */
export function makeTestNotifier(
  sent: SentMessage[],
  fail?: (message: SentMessage) => ProviderCallError | undefined,
): NotifierService {
  const send = (message: SentMessage) =>
    Effect.suspend(() => {
      const error = fail?.(message);
      if (error) return Effect.fail(error);
      sent.push(message);
      return Effect.succeed('sent' as const);
    });
  return {
    email: (args) => send({ channel: 'email', args }),
    sms: (args) => send({ channel: 'sms', args }),
    whatsApp: (args) => send({ channel: 'whatsApp', args }),
    whatsAppText: (args) => send({ channel: 'whatsAppText', args }),
  };
}

export const NotifierTest = (
  sent: SentMessage[],
  fail?: (message: SentMessage) => ProviderCallError | undefined,
) => Layer.succeed(Notifier, makeTestNotifier(sent, fail));
