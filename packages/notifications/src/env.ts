// Every env var @udyamflow/notifications reads, typed and validated against the
// shared schemas in @udyamflow/env. Add a key here before reading it.
import { createPackageEnv } from '@udyamflow/env/package';

export const env = createPackageEnv([
  'EMAIL_FROM',
  'MSG91_AUTH_KEY',
  'MSG91_SMS_SENDER',
  'MSG91_SMS_TEMPLATE_ID',
  'MSG91_WHATSAPP_INTEGRATED_NUMBER',
  'RESEND_API_KEY',
]);
