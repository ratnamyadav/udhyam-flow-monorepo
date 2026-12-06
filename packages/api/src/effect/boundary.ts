import { TRPCError } from '@trpc/server';
import { Cause, type Effect, Exit, Option } from 'effect';
import { log } from '../lib/log';
import type { Conflict, NotFound, ProviderError } from './errors';
import { type AppServices, appRuntime } from './runtime';

// Where Effect programs meet the rest of the app.
//
// - `runProcedure` (tRPC procedures): runs on the app runtime and turns the
//   typed failure into a TRPCError. Defects — including a TRPCError thrown
//   by plain code inside the program — are rethrown unchanged, so existing
//   error handling and messages keep working.
// - `runBackground` (webhooks, cron, `after()` work): never throws; returns
//   the Exit so the caller decides what to log or answer.

export type BoundaryError = ProviderError | NotFound | Conflict;

/** Exhaustive mapping from typed failures to tRPC errors. */
export function toTRPCError(error: BoundaryError): TRPCError {
  switch (error._tag) {
    case 'ProviderRejected':
      // 401/403: our credentials or account setup, not the caller's input.
      return new TRPCError({
        code: error.status === 401 || error.status === 403 ? 'PRECONDITION_FAILED' : 'BAD_REQUEST',
        message: error.message,
        cause: error,
      });
    case 'ProviderConflict':
      return new TRPCError({ code: 'CONFLICT', message: error.message, cause: error });
    case 'ProviderUnavailable':
      return new TRPCError({
        code: 'BAD_GATEWAY',
        message: `${error.provider} is not responding. Please try again.`,
        cause: error,
      });
    case 'ProviderNotConfigured':
      return new TRPCError({ code: 'PRECONDITION_FAILED', message: error.message, cause: error });
    case 'NotFound':
      return new TRPCError({ code: 'NOT_FOUND', message: error.message, cause: error });
    case 'Conflict':
      return new TRPCError({ code: 'CONFLICT', message: error.message, cause: error });
    default: {
      const unreachable: never = error;
      return unreachable;
    }
  }
}

/** The thrown value for a failed Exit: mapped typed error, or the defect itself. */
export function rethrowable<E extends BoundaryError>(cause: Cause.Cause<E>): unknown {
  const error = Cause.findErrorOption(cause);
  if (Option.isSome(error)) return toTRPCError(error.value);
  return Cause.squash(cause);
}

export async function runProcedure<A, E extends BoundaryError>(
  effect: Effect.Effect<A, E, AppServices>,
): Promise<A> {
  const exit = await appRuntime().runPromiseExit(effect);
  if (Exit.isSuccess(exit)) return exit.value;
  throw rethrowable(exit.cause);
}

export async function runBackground<A, E>(
  effect: Effect.Effect<A, E, AppServices>,
  label?: string,
): Promise<Exit.Exit<A, E>> {
  const exit = await appRuntime().runPromiseExit(effect);
  if (label && Exit.isFailure(exit)) {
    log.error('background.failed', { label, cause: Cause.pretty(exit.cause) });
  }
  return exit;
}
