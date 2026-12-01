// Every env var @udyamflow/db reads, typed and validated against the
// shared schemas in @udyamflow/env. Add a key here before reading it.
import { createPackageEnv } from '@udyamflow/env/package';

export const env = createPackageEnv([
  'DATABASE_URL',
  'NEON_HTTP_ENDPOINT',
  'REVIEW_LOGIN_CODE',
  'REVIEW_LOGIN_EMAIL',
]);
