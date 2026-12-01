// Every env var @udyamflow/auth reads, typed and validated against the
// shared schemas in @udyamflow/env. Add a key here before reading it.
import { createPackageEnv } from '@udyamflow/env/package';

export const env = createPackageEnv([
  'ADMIN_APP_URL',
  'BETTER_AUTH_SECRET',
  'BETTER_AUTH_URL',
  'GOOGLE_CLIENT_ID',
  'GOOGLE_CLIENT_SECRET',
  'NEXT_PUBLIC_APP_URL',
  'NEXT_PUBLIC_AUTH_URL',
  'NODE_ENV',
  'TRUSTED_IP_HEADER',
  'RESEND_API_KEY',
  'REVIEW_LOGIN_CODE',
  'REVIEW_LOGIN_EMAIL',
  'TRUSTED_ORIGINS',
]);
