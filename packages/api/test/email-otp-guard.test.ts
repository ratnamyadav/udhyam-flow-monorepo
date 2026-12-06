import { createAppAuth } from '@udyamflow/auth/server';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { createTestDb, uid } from './helpers/harness';

// Sign-in code limits (packages/auth/src/email-otp-guard.ts) through the
// real BetterAuth handler.

const ORIGIN = 'http://localhost:3000';
let auth: ReturnType<typeof createAppAuth>;
const sent: string[] = [];
const codes = new Map<string, string>();

beforeAll(async () => {
  vi.stubEnv('BETTER_AUTH_SECRET', 'email-otp-guard-test-secret-at-least-32-chars');
  // No TRUSTED_IP_HEADER: the guard must still tell clients apart.
  vi.stubEnv('TRUSTED_IP_HEADER', '');
  const db = await createTestDb();
  auth = createAppAuth(db, async (email, otp) => {
    sent.push(email);
    codes.set(email, otp);
  });
});
afterAll(() => vi.unstubAllEnvs());

function post(path: string, body: unknown, ip: string, cookie?: string) {
  return auth.handler(
    new Request(`${ORIGIN}/api/auth${path}`, {
      method: 'POST',
      headers: {
        origin: ORIGIN,
        'content-type': 'application/json',
        'x-real-ip': ip,
        ...(cookie ? { cookie } : {}),
      },
      body: JSON.stringify(body),
    }),
  );
}

async function signIn(email: string, ip: string): Promise<string> {
  expect((await sendCode(email, ip)).status).toBe(200);
  const res = await post('/sign-in/email-otp', { email, otp: codes.get(email) }, ip);
  expect(res.status).toBe(200);
  return res.headers
    .getSetCookie()
    .map((c) => c.split(';')[0])
    .join('; ');
}

const sendCode = (email: string, ip: string) =>
  post('/email-otp/send-verification-otp', { email, type: 'sign-in' }, ip);

describe('sign-in code limits', () => {
  it('gives each client IP its own budget, even without TRUSTED_IP_HEADER', async () => {
    const busy = `10.1.${Math.floor(Math.random() * 200)}.1`;
    const statuses: number[] = [];
    for (let i = 0; i < 21; i++)
      statuses.push((await sendCode(`${uid('a')}@example.test`, busy)).status);
    expect(statuses.slice(0, 20).every((s) => s === 200)).toBe(true);
    expect(statuses[20]).toBe(400);

    // Someone else on another network is unaffected.
    const other = await sendCode(
      `${uid('b')}@example.test`,
      `10.2.${Math.floor(Math.random() * 200)}.2`,
    );
    expect(other.status).toBe(200);
  });

  it('allows one code per email every 30 seconds', async () => {
    const email = `${uid('c')}@example.test`;
    expect((await sendCode(email, '10.3.0.1')).status).toBe(200);
    expect((await sendCode(email, '10.3.0.2')).status).toBe(400);
  });

  it('closes the email-otp endpoints sign-in does not use', async () => {
    const res = await post(
      '/email-otp/check-verification-otp',
      { email: `${uid('d')}@example.test`, type: 'sign-in', otp: '123456' },
      '10.4.0.1',
    );
    expect(res.status).toBe(400);
  });
});

describe('changing the sign-in email', () => {
  it('moves the account to a new address after the code sent there is entered', async () => {
    const ip = `10.5.${Math.floor(Math.random() * 200)}.1`;
    const oldEmail = `${uid('old')}@example.test`;
    const newEmail = `${uid('new')}@example.test`;
    const cookie = await signIn(oldEmail, ip);

    const asked = await post('/email-otp/request-email-change', { newEmail }, ip, cookie);
    expect(asked.status).toBe(200);
    const code = codes.get(newEmail);
    expect(code).toMatch(/^\d{6}$/);

    const wrong = code === '000000' ? '111111' : '000000';
    expect(
      (await post('/email-otp/change-email', { newEmail, otp: wrong }, ip, cookie)).status,
    ).toBe(400);
    const done = await post('/email-otp/change-email', { newEmail, otp: code }, ip, cookie);
    expect(done.status).toBe(200);

    const session = await auth.api.getSession({ headers: new Headers({ cookie }) });
    expect(session?.user.email).toBe(newEmail);
  });

  it('needs a session and rate-limits codes to the new address', async () => {
    const ip = `10.6.${Math.floor(Math.random() * 200)}.1`;
    const newEmail = `${uid('x')}@example.test`;
    expect((await post('/email-otp/request-email-change', { newEmail }, ip)).status).toBe(401);

    const cookie = await signIn(`${uid('y')}@example.test`, ip);
    expect((await post('/email-otp/request-email-change', { newEmail }, ip, cookie)).status).toBe(
      200,
    );
    // Second request inside the resend cooldown is refused.
    expect((await post('/email-otp/request-email-change', { newEmail }, ip, cookie)).status).toBe(
      400,
    );
  });
});
