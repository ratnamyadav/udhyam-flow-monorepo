import { Data } from 'effect';

// Provider failures are shared with @udyamflow/notifications (the lowest
// package that calls a provider); see its src/effect/errors.ts for what
// each one means. Domain failures used by Effect code in this package are
// declared here.
export {
  errorForStatus,
  isProviderError,
  type ProviderCallError,
  ProviderConflict,
  type ProviderError,
  ProviderNotConfigured,
  ProviderRejected,
  ProviderUnavailable,
} from '@udyamflow/notifications/effect';

export class NotFound extends Data.TaggedError('NotFound')<{
  readonly entity: string;
  readonly message: string;
}> {}

export class Conflict extends Data.TaggedError('Conflict')<{
  readonly message: string;
}> {}
