import { NotifierLive } from '@udyamflow/notifications/effect';
import { Layer, ManagedRuntime } from 'effect';
import { CashfreeLive } from './cashfree';
import { AppHttpLive } from './http';

// The services every Effect program in this package may use. Built once
// per server instance on first use and never disposed: the services hold no
// resources (fetch is stateless), and serverless instances are torn down
// by the platform.
export const AppLayer = Layer.mergeAll(CashfreeLive, NotifierLive).pipe(
  Layer.provideMerge(AppHttpLive),
);

export type AppServices = Layer.Success<typeof AppLayer>;

let runtime: ManagedRuntime.ManagedRuntime<AppServices, never> | null = null;

export function appRuntime(): ManagedRuntime.ManagedRuntime<AppServices, never> {
  runtime ??= ManagedRuntime.make(AppLayer);
  return runtime;
}
