// Shared BetterAuth server. The Next.js apps re-export the handler at
// `app/api/auth/[...all]/route.ts`; the Expo app talks to it over HTTP.

import { expo } from '@better-auth/expo';
import { oauthProvider } from '@better-auth/oauth-provider';
import { type Db, db } from '@udyamflow/db';
import * as schema from '@udyamflow/db/schema';
import { sendEmail } from '@udyamflow/notifications';
import { betterAuth } from 'better-auth';
import { drizzleAdapter } from 'better-auth/adapters/drizzle';
import { APIError } from 'better-auth/api';
import { emailOTP } from 'better-auth/plugins/email-otp';
import { jwt } from 'better-auth/plugins/jwt';
import { organization } from 'better-auth/plugins/organization';
import { emailOTPGuard } from './email-otp-guard';
import { env } from './env';
import {
  changeEmailCodeEmail,
  emailChangedNotice,
  OTP_EXPIRES_IN_SECONDS,
  OTP_LENGTH,
  signInCodeEmail,
} from './otp-email';
import { reviewLoginCode } from './review-login';

const baseURL = env.BETTER_AUTH_URL ?? 'http://localhost:3000';

// Origins allowed to call the auth endpoints (CSRF / origin check). Built
// from env so production domains work: the web app, the admin app, any
// extra comma-separated TRUSTED_ORIGINS, and the mobile deep-link scheme.
const trustedOrigins = [
  baseURL,
  env.NEXT_PUBLIC_APP_URL,
  env.ADMIN_APP_URL,
  ...(env.TRUSTED_ORIGINS ?? '').split(','),
  'udyamflow://',
  ...(env.NODE_ENV === 'production' ? [] : ['http://localhost:3000', 'http://localhost:3001']),
]
  .map((o) => o?.trim())
  .filter((o): o is string => !!o);

// Old email per in-flight change-email request (see emailVerification).
const changingFrom = new WeakMap<Request, string>();

// AI assistants (Claude, ChatGPT, ...) connect to the MCP endpoint with
// OAuth 2.1: they register themselves (dynamic client registration), the
// owner signs in, picks a workspace and approves, and the access token is a
// JWT for this resource carrying the workspace id in `org`.
// Ported from feat/agent-mcp onto @better-auth/oauth-provider 1.6.9.
export const MCP_RESOURCE = `${(env.NEXT_PUBLIC_APP_URL ?? baseURL).replace(/\/+$/, '')}/api/mcp`;
export const MCP_SCOPES = ['workspace:read', 'workspace:write'] as const;
// BetterAuth's handler lives at /api/auth, which is also the OAuth issuer.
export const AUTH_ISSUER = `${baseURL.replace(/\/+$/, '')}/api/auth`;

const escapeHtml = (s: string) => s.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

/**
 * The BetterAuth server. `createAppAuth` exists so tests can run the real
 * configuration (OTP guard, OAuth provider, ...) against their own database
 * and capture sign-in codes instead of emailing them.
 */
export function createAppAuth(
  database: Db,
  deliverCode?: (email: string, otp: string) => Promise<void>,
) {
  return betterAuth({
    baseURL,
    secret: env.BETTER_AUTH_SECRET,
    database: drizzleAdapter(database, {
      provider: 'pg',
      schema: {
        user: schema.user,
        session: schema.session,
        account: schema.account,
        verification: schema.verification,
        organization: schema.organization,
        member: schema.member,
        invitation: schema.invitation,
        jwks: schema.jwks,
        oauthClient: schema.oauthClient,
        oauthRefreshToken: schema.oauthRefreshToken,
        oauthAccessToken: schema.oauthAccessToken,
        oauthConsent: schema.oauthConsent,
      },
    }),
    // The jwt plugin's own /token would mint a JWT for any signed-in session;
    // only the OAuth provider (scoped, consented, audience-bound) issues tokens.
    disabledPaths: ['/token'],
    // No passwords: people sign in with a one-time code sent to their email
    // (the emailOTP plugin below) or with Google. Accounts created with a
    // password before the switch sign in with a code too — same email, same
    // account.
    emailAndPassword: { enabled: false },
    // Google sign-in renders only when both client id + secret are set.
    socialProviders: env.GOOGLE_CLIENT_ID
      ? {
          google: {
            clientId: env.GOOGLE_CLIENT_ID,
            clientSecret: env.GOOGLE_CLIENT_SECRET ?? '',
          },
        }
      : undefined,
    user: {
      additionalFields: {
        role: { type: 'string', defaultValue: 'user', input: false },
      },
    },
    trustedOrigins,
    emailVerification: {
      // An email change calls these with the old address first, then the
      // updated user. Tell the old address, so a hijack doesn't go unnoticed.
      beforeEmailVerification: async (user, request) => {
        if (request?.url.endsWith('/email-otp/change-email')) {
          changingFrom.set(request, user.email);
        }
      },
      afterEmailVerification: async (user, request) => {
        const from = request ? changingFrom.get(request) : undefined;
        if (!from || from === user.email) return;
        await sendEmail(emailChangedNotice(from, user.email)).catch(() => {});
      },
    },
    // Persistent per-IP / per-email limits on sign-in codes (email-otp-guard.ts).
    hooks: { before: emailOTPGuard(database) },
    databaseHooks: {
      user: {
        create: {
          // Someone who signs in with a code before ever signing up gets an
          // account with no name; start them with their email's local part.
          before: async (user) => ({
            data: { ...user, name: user.name?.trim() || user.email.split('@')[0] || 'there' },
          }),
        },
      },
      session: {
        create: {
          // New sessions start in the user's oldest workspace, so tenant
          // calls work straight after sign-in on any device (the org plugin
          // otherwise leaves activeOrganizationId empty).
          before: async (session) => {
            if (session.activeOrganizationId) return { data: session };
            const membership = await database.query.member.findFirst({
              columns: { organizationId: true },
              where: (m, { eq }) => eq(m.userId, session.userId),
              orderBy: (m, { asc }) => [asc(m.createdAt)],
            });
            return {
              data: { ...session, activeOrganizationId: membership?.organizationId ?? null },
            };
          },
        },
      },
    },
    plugins: [
      organization({
        sendInvitationEmail: async (data) => {
          const url = `${baseURL}/accept-invitation/${data.id}`;
          const orgName = escapeHtml(data.organization.name);
          const role = escapeHtml(data.role);
          await sendEmail({
            to: data.email,
            subject: `You've been invited to join ${data.organization.name} on UdyamFlow`,
            html: `
              <div style="font-family:Inter,system-ui,sans-serif;max-width:520px;margin:auto;padding:24px;">
                <h2 style="margin:0 0 12px 0;font-weight:500;color:#1a1815;">
                  Join ${orgName} on UdyamFlow
                </h2>
                <p style="color:#5e5b54;line-height:1.6;">
                  You've been invited as <strong>${role}</strong>. Click below to accept and access the dashboard.
                </p>
                <p style="margin:24px 0;">
                  <a href="${url}" style="background:#1a1815;color:#fff;padding:10px 20px;border-radius:8px;text-decoration:none;font-weight:500;display:inline-block;">
                    Accept invitation
                  </a>
                </p>
                <p style="color:#9a978f;font-size:12px;">
                  Or paste this link into your browser: ${url}
                </p>
              </div>
            `.trim(),
          });
        },
      }),
      emailOTP({
        otpLength: OTP_LENGTH,
        expiresIn: OTP_EXPIRES_IN_SECONDS,
        // Three wrong guesses burn the code; a new one must be requested.
        allowedAttempts: 3,
        // Only a hash is kept, so a database leak doesn't hand out live codes.
        storeOTP: 'hashed',
        // The App Store / Play reviewer can't read our inbox: a fixed code for
        // one configured demo account (see review-login.ts). Everyone else
        // gets a random code.
        generateOTP: ({ email, type }) =>
          type === 'sign-in' ? (reviewLoginCode(email) ?? undefined) : undefined,
        // Signed-in users can move their account to a new address; the code
        // goes to the new address (the session already proves the old one).
        changeEmail: { enabled: true },
        sendVerificationOTP: async ({ email, otp, type }) => {
          if (type === 'change-email') {
            await (deliverCode
              ? deliverCode(email, otp)
              : sendEmail(changeEmailCodeEmail(email, otp)));
            return;
          }
          if (type !== 'sign-in') return;
          if (reviewLoginCode(email)) return; // nothing to send
          if (!env.RESEND_API_KEY && env.NODE_ENV === 'production') {
            // sendEmail would print the code to the server log instead.
            throw new APIError('SERVICE_UNAVAILABLE', {
              message: 'Email sign-in is not available right now. Please try again later.',
            });
          }
          await (deliverCode ? deliverCode(email, otp) : sendEmail(signInCodeEmail(email, otp)));
        },
      }),
      expo(),
      jwt({ jwt: { issuer: AUTH_ISSUER } }),
      oauthProvider({
        loginPage: '/sign-in',
        consentPage: '/oauth/consent',
        scopes: ['openid', 'profile', 'email', 'offline_access', ...MCP_SCOPES],
        // MCP clients register themselves; an owner still has to sign in and
        // approve on the consent page before a client gets any access.
        allowDynamicClientRegistration: true,
        allowUnauthenticatedClientRegistration: true,
        clientRegistrationDefaultScopes: ['offline_access', ...MCP_SCOPES],
        // Tokens are only valid for the MCP endpoint.
        validAudiences: [MCP_RESOURCE],
        // We serve /.well-known/oauth-authorization-server; OpenID discovery
        // isn't needed for MCP.
        silenceWarnings: { oauthAuthServerConfig: true, openidConfig: true },
        postLogin: {
          // People in several workspaces choose which one the assistant gets.
          page: '/oauth/workspace',
          shouldRedirect: async ({ user }) => {
            const memberships = await database.query.member.findMany({
              columns: { id: true },
              where: (m, { eq }) => eq(m.userId, user.id),
              limit: 2,
            });
            return memberships.length > 1;
          },
          // The consent (and every token from it) is tied to one workspace.
          consentReferenceId: async ({ user, session }) => {
            const orgId = (session as { activeOrganizationId?: string | null })
              .activeOrganizationId;
            const membership =
              orgId &&
              (await database.query.member.findFirst({
                columns: { id: true },
                where: (m, { and, eq }) => and(eq(m.userId, user.id), eq(m.organizationId, orgId)),
              }));
            if (!orgId || !membership) {
              throw new APIError('BAD_REQUEST', {
                message: 'Set up your workspace in UdyamFlow before connecting an assistant.',
              });
            }
            return orgId;
          },
        },
        customAccessTokenClaims: ({ referenceId }) => (referenceId ? { org: referenceId } : {}),
      }),
    ],
  });
}

export const auth = createAppAuth(db);

export type Auth = typeof auth;
export type Session = Auth['$Infer']['Session'];

// Helper for the sign-in / sign-up pages to know whether to render the
// "Continue with Google" button.
export const socialProvidersConfigured = {
  google: !!env.GOOGLE_CLIENT_ID,
};
