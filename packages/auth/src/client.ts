// Browser auth client used by apps/web and apps/admin.

import { oauthProviderClient } from '@better-auth/oauth-provider/client';
import { emailOTPClient, organizationClient } from 'better-auth/client/plugins';
import { createAuthClient } from 'better-auth/react';
import { env } from './env';

export const authClient = createAuthClient({
  baseURL: typeof window === 'undefined' ? env.NEXT_PUBLIC_AUTH_URL : window.location.origin,
  // oauthProviderClient: continues an AI assistant's OAuth sign-in (MCP)
  // after the owner signs in, and drives the consent / workspace pages.
  plugins: [organizationClient(), emailOTPClient(), oauthProviderClient()],
});

export const { signIn, signOut, useSession, organization, useListOrganizations, emailOtp } =
  authClient;
