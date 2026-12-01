// Every env var @udyamflow/storage reads, typed and validated against the
// shared schemas in @udyamflow/env. Add a key here before reading it.
import { createPackageEnv } from '@udyamflow/env/package';

export const env = createPackageEnv([
  'R2_ACCESS_KEY_ID',
  'R2_ACCOUNT_ID',
  'R2_BUCKET',
  'R2_PUBLIC_URL',
  'R2_SECRET_ACCESS_KEY',
  'STORAGE_ACCESS_KEY_ID',
  'STORAGE_BUCKET',
  'STORAGE_ENDPOINT',
  'STORAGE_FORCE_PATH_STYLE',
  'STORAGE_PUBLIC_URL',
  'STORAGE_REGION',
  'STORAGE_SECRET_ACCESS_KEY',
]);
