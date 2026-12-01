// Every env var @udyamflow/api reads, typed and validated against the
// shared schemas in @udyamflow/env. Add a key here before reading it.
import { createPackageEnv } from '@udyamflow/env/package';

export const env = createPackageEnv([
  'BETTER_AUTH_SECRET',
  'CASHFREE_CLIENT_ID',
  'CASHFREE_CLIENT_SECRET',
  'CASHFREE_ENV',
  'CASHFREE_PLATFORM_FEE_PERCENT',
  'CASHFREE_REQUIRE_VENDOR',
  'ENCRYPTION_KEY',
  'ENCRYPTION_KEY_PREVIOUS',
  'EXPO_ACCESS_TOKEN',
  'FRESHBOOKS_CLIENT_ID',
  'FRESHBOOKS_CLIENT_SECRET',
  'GOOGLE_CLIENT_ID',
  'MSG91_AUTH_KEY',
  'MSG91_SMS_CANCEL_TEMPLATE_ID',
  'MSG91_SMS_REMINDER_TEMPLATE_ID',
  'NEXT_PUBLIC_APP_URL',
  'NODE_ENV',
  'RESEND_API_KEY',
  'STRIPE_SECRET_KEY',
  'TRUSTED_IP_HEADER',
  'UPSTASH_REDIS_REST_TOKEN',
  'UPSTASH_REDIS_REST_URL',
  'ZOHO_ACCOUNTS_URL',
  'ZOHO_CLIENT_ID',
  'ZOHO_CLIENT_SECRET',
]);
