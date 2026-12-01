// Browser auth client used by apps/web and apps/admin.

import { emailOTPClient, organizationClient } from 'better-auth/client/plugins';
import { createAuthClient } from 'better-auth/react';
import { env } from './env';

export const authClient = createAuthClient({
  baseURL: typeof window === 'undefined' ? env.NEXT_PUBLIC_AUTH_URL : window.location.origin,
  plugins: [organizationClient(), emailOTPClient()],
});

export const { signIn, signOut, useSession, organization, useListOrganizations, emailOtp } =
  authClient;
