import {
  type HttpCallLog,
  HttpLive,
  type MakeHttpOptions,
  makeHttp,
} from '@udyamflow/notifications/effect';
import { log } from '../lib/log';

// The Http service lives in @udyamflow/notifications (it needs it too);
// this module wires its per-call hook to the structured logger. Every
// provider call logs one `http.call` line (provider, method, path, status,
// attempts, duration) and runs inside an `http.<provider>` span.
export {
  Http,
  type HttpRequest,
  type HttpResponse,
  type HttpService,
  isIdempotent,
} from '@udyamflow/notifications/effect';

export function logHttpCall(entry: HttpCallLog) {
  if (entry.outcome === 'ok') log.info('http.call', entry);
  else log.warn('http.call', entry);
}

/** An Http service with logging; `fetch` overrides the global (tests). */
export const appHttp = (options: Omit<MakeHttpOptions, 'onCall'> = {}) =>
  makeHttp({ ...options, onCall: logHttpCall });

export const AppHttpLive = HttpLive({ onCall: logHttpCall });
