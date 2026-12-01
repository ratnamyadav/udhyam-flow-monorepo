// Server-side pieces the web app needs to protect its MCP endpoint with the
// OAuth provider: token verification and the discovery documents clients
// (Claude, ChatGPT, ...) fetch before signing in. Ported from feat/agent-mcp
// onto @better-auth/oauth-provider 1.6.9 (verifyAccessToken instead of 1.7's
// verifyAccessTokenRequest).

import { oauthProviderAuthServerMetadata } from '@better-auth/oauth-provider';
import { oauthProviderResourceClient } from '@better-auth/oauth-provider/resource-client';
import { db } from '@udyamflow/db';
import type { Auth } from 'better-auth/types';
import { AUTH_ISSUER, auth, MCP_RESOURCE, MCP_SCOPES } from './server';

// The resource client only reads the auth instance's options (issuer, JWKS);
// the cast bridges a variance mismatch between our plugin-specific Auth type
// and the library's generic one.
const resourceClient = oauthProviderResourceClient(auth as unknown as Auth).getActions();
const resourceUrl = new URL(MCP_RESOURCE);
const metadataUrl = `${resourceUrl.origin}/.well-known/oauth-protected-resource${resourceUrl.pathname}`;

export type McpIdentity = {
  userId: string;
  organizationId: string;
  scopes: string[];
  clientId: string;
};

// 401 with the RFC 9728 challenge that tells the client where to sign in.
function unauthorized(message: string, error = 'invalid_token'): Response {
  return Response.json(
    { error, message },
    {
      status: 401,
      headers: {
        'WWW-Authenticate': `Bearer error="${error}", resource_metadata="${metadataUrl}"`,
      },
    },
  );
}

function bearerToken(req: Request): string | undefined {
  const header = req.headers.get('authorization') ?? '';
  const match = /^Bearer\s+(.+)$/i.exec(header.trim());
  return match?.[1];
}

type Verify = (token: string | undefined) => Promise<Record<string, unknown>>;
type Database = Pick<typeof db, 'query'>;

/** Checks an access token's signature (issuer JWKS), issuer and audience. */
export function verifierFor(authInstance: { options: unknown }): Verify {
  const client =
    authInstance === (auth as unknown)
      ? resourceClient
      : oauthProviderResourceClient(authInstance as unknown as Auth).getActions();
  return (token) =>
    client.verifyAccessToken(token, {
      verifyOptions: { audience: MCP_RESOURCE, issuer: AUTH_ISSUER },
      jwksUrl: `${AUTH_ISSUER}/jwks`,
    }) as Promise<Record<string, unknown>>;
}

/**
 * The caller's identity from its OAuth access token, or the 401 response
 * whose challenge sends the client to sign in. Tests pass their own verifier
 * and database.
 */
export function createMcpVerifier(verify: Verify = verifierFor(auth), database: Database = db) {
  return async (req: Request): Promise<McpIdentity | Response> => {
    const token = bearerToken(req);
    if (!token) return unauthorized('Sign in to connect this assistant.', 'invalid_request');

    let payload: Record<string, unknown>;
    try {
      payload = await verify(token);
    } catch {
      // Expired, wrong audience/issuer, bad signature: all mean "sign in again".
      return unauthorized('The access token is invalid or expired.');
    }
    if (typeof payload.sub !== 'string' || typeof payload.org !== 'string') {
      return unauthorized('Reconnect and pick a workspace.');
    }
    const identity: McpIdentity = {
      userId: payload.sub,
      organizationId: payload.org,
      scopes: typeof payload.scope === 'string' ? payload.scope.split(' ').filter(Boolean) : [],
      clientId: String(payload.azp ?? payload.client_id ?? ''),
    };

    // Access tokens are stateless JWTs (valid for an hour), so check on every
    // call that the owner hasn't disconnected the assistant...
    const consent = await database.query.oauthConsent.findFirst({
      columns: { id: true },
      where: (c, { and, eq }) =>
        and(
          eq(c.clientId, identity.clientId),
          eq(c.userId, identity.userId),
          eq(c.referenceId, identity.organizationId),
        ),
    });
    if (!consent) return unauthorized('This assistant was disconnected.');

    // ...and that they still belong to the workspace (removed from the team
    // = the assistant loses access at once, not when the token expires).
    const membership = await database.query.member.findFirst({
      columns: { id: true },
      where: (m, { and, eq }) =>
        and(eq(m.userId, identity.userId), eq(m.organizationId, identity.organizationId)),
    });
    if (!membership) return unauthorized('You are no longer part of this workspace.');

    return identity;
  };
}

export const verifyMcpRequest = createMcpVerifier();

// RFC 9728 document for the MCP endpoint.
export async function mcpProtectedResourceMetadata(): Promise<Response> {
  const metadata = await resourceClient.getProtectedResourceMetadata({
    resource: MCP_RESOURCE,
    authorization_servers: [AUTH_ISSUER],
    scopes_supported: ['offline_access', ...MCP_SCOPES],
    resource_name: 'UdyamFlow',
  });
  return Response.json(metadata, {
    headers: { 'access-control-allow-origin': '*', 'cache-control': 'public, max-age=300' },
  });
}

// RFC 8414 document for the issuer (served at the site root, since the
// issuer has the /api/auth path).
export const authServerMetadata = oauthProviderAuthServerMetadata(auth, {
  headers: { 'access-control-allow-origin': '*' },
});
