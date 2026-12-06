import { AsyncLocalStorage } from 'node:async_hooks';

// One-line JSON logs, so the host's log drain can filter by `event` and
// `requestId`. Fields set with `withLogContext` (the request id, a cron
// run id) are added to every line logged inside it, including from code
// that knows nothing about the request.
//
//   log.error('refund.submit_failed', { bookingId, err });
//
// `err` (or any Error value) is serialised with its name, message, code
// and stack instead of collapsing to `{}`.

export type LogFields = Record<string, unknown>;
type Level = 'info' | 'warn' | 'error';

const context = new AsyncLocalStorage<LogFields>();

export function withLogContext<T>(fields: LogFields, fn: () => T): T {
  return context.run({ ...context.getStore(), ...fields }, fn);
}

export function logContext(): LogFields {
  return context.getStore() ?? {};
}

function serializeError(err: Error): LogFields {
  const code = (err as { code?: unknown }).code;
  const tag = (err as { _tag?: unknown })._tag;
  return {
    name: err.name,
    message: err.message,
    ...(typeof tag === 'string' ? { tag } : {}),
    ...(code !== undefined ? { code } : {}),
    ...(err.stack ? { stack: err.stack.split('\n').slice(0, 8).join('\n') } : {}),
    ...(err.cause instanceof Error ? { cause: serializeError(err.cause) } : {}),
  };
}

function replacer() {
  const seen = new WeakSet<object>();
  return (_key: string, value: unknown) => {
    if (value instanceof Error) return serializeError(value);
    if (typeof value === 'bigint') return value.toString();
    if (value && typeof value === 'object') {
      if (seen.has(value)) return '[circular]';
      seen.add(value);
    }
    return value;
  };
}

function emit(level: Level, event: string, fields?: LogFields) {
  let line: string;
  try {
    line = JSON.stringify(
      { level, time: new Date().toISOString(), event, ...context.getStore(), ...fields },
      replacer(),
    );
  } catch {
    line = JSON.stringify({ level, time: new Date().toISOString(), event, unserializable: true });
  }
  if (level === 'error') console.error(line);
  else if (level === 'warn') console.warn(line);
  else console.log(line);
}

export const log = {
  info: (event: string, fields?: LogFields) => emit('info', event, fields),
  warn: (event: string, fields?: LogFields) => emit('warn', event, fields),
  error: (event: string, fields?: LogFields) => emit('error', event, fields),
};
