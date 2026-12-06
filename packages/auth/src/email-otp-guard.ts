import type { Db } from '@udyamflow/db';
import { takeAuthRateLimit } from '@udyamflow/db';
import { APIError, createAuthMiddleware, getSessionFromCtx } from 'better-auth/api';
import { env } from './env';

// Abuse limits for email sign-in codes, shared by every server process
// (stored as rows in the `verification` table, so restarts and multiple
// instances don't reset them). Ported from the feat/agent-mcp hardening.
//
//   per IP     20 sends / 60 checks per 15 min  (checked first, so a flood
//              can't create a stored counter for every made-up address)
//   per email   3 sends / 15 checks per 15 min, and one send per 30 s
//
// 30 s matches the "Resend code" timer in the web and mobile forms.
export const OTP_RESEND_COOLDOWN_SECONDS = 30;

const SEND_PATH = '/email-otp/send-verification-otp';
const VERIFY_PATH = '/sign-in/email-otp';
// Changing a signed-in user's email: a code goes to the new address, then
// the user enters it. Both need a session; limits are keyed on the new email.
const CHANGE_SEND_PATH = '/email-otp/request-email-change';
const CHANGE_VERIFY_PATH = '/email-otp/change-email';

const validEmail = (e: string) => e.length <= 254 && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(e);

const unavailable = () =>
  new APIError('BAD_REQUEST', {
    message: 'Unable to continue. Try again later or request a new code.',
  });

// Same rule as ipKeyFromHeaders in packages/api/src/rate-limit.ts (which
// can't be imported here: api depends on auth). TRUSTED_IP_HEADER if set;
// otherwise x-real-ip, then the LAST x-forwarded-for hop (appended by the
// nearest proxy; the first hop is whatever the client claimed). The feat/
// agent-mcp version ignored both without TRUSTED_IP_HEADER, which put every
// sign-in on the platform into one 20-per-15-minutes budget.
function clientIp(headers: Headers): string | undefined {
  const trusted = env.TRUSTED_IP_HEADER?.toLowerCase();
  if (trusted) return headers.get(trusted)?.split(',').pop()?.trim() || undefined;
  const realIp = headers.get('x-real-ip')?.trim();
  if (realIp) return realIp;
  return headers.get('x-forwarded-for')?.split(',').pop()?.trim() || undefined;
}

export const normalizeAuthEmail = (email: string) => email.trim().toLowerCase();

export function emailOTPGuard(database: Db) {
  return createAuthMiddleware(async (ctx) => {
    const changeSending = ctx.path === CHANGE_SEND_PATH;
    const changeVerifying = ctx.path === CHANGE_VERIFY_PATH;
    if (changeSending || changeVerifying) return guardEmailChange(database, ctx, changeSending);

    const sending = ctx.path === SEND_PATH;
    const verifying = ctx.path === VERIFY_PATH;
    // Sign-in only needs these two endpoints (plus email change above); the
    // plugin's other email-otp routes (check code, verify email, password
    // reset) would be a second way to test codes, so they're closed.
    if (ctx.path.startsWith('/email-otp/') && !sending) throw unavailable();
    if (ctx.path === '/forget-password/email-otp') throw unavailable();
    if (!sending && !verifying) return;

    const body = (ctx.body ?? {}) as Record<string, unknown>;
    if (typeof body.email !== 'string') throw unavailable();
    const email = normalizeAuthEmail(body.email);
    if (!validEmail(email)) throw unavailable();
    body.email = email;
    if (sending && body.type !== 'sign-in') throw unavailable();
    if (verifying && (typeof body.otp !== 'string' || !/^\d{6}$/.test(body.otp))) {
      throw unavailable();
    }

    const action = sending ? 'send' : 'verify';
    const ip = ctx.headers ? clientIp(ctx.headers) : undefined;
    const bucket = ip && ip.length <= 128 ? ip : 'unattributed';
    if (
      !(await takeAuthRateLimit(database, `otp:${action}:ip:${bucket}`, sending ? 20 : 60, 900))
    ) {
      throw unavailable();
    }
    if (
      !(await takeAuthRateLimit(database, `otp:${action}:email:${email}`, sending ? 3 : 15, 900))
    ) {
      throw unavailable();
    }
    if (sending) {
      const cooled = await takeAuthRateLimit(
        database,
        `otp:cooldown:${email}`,
        1,
        OTP_RESEND_COOLDOWN_SECONDS,
      );
      if (!cooled) throw unavailable();
      // A new code invalidates every earlier one, not just the newest.
      await ctx.context.internalAdapter.deleteVerificationByIdentifier(`sign-in-otp-${email}`);
    }
  });
}

type GuardCtx = Parameters<Parameters<typeof createAuthMiddleware>[0]>[0];

async function guardEmailChange(database: Db, ctx: GuardCtx, sending: boolean) {
  // Check the session before counting anything, so someone signed out can't
  // burn another user's budget for an address.
  if (!(await getSessionFromCtx(ctx))) throw new APIError('UNAUTHORIZED');
  const body = (ctx.body ?? {}) as Record<string, unknown>;
  if (typeof body.newEmail !== 'string') throw unavailable();
  const newEmail = normalizeAuthEmail(body.newEmail);
  if (!validEmail(newEmail)) throw unavailable();
  body.newEmail = newEmail;
  if (!sending && (typeof body.otp !== 'string' || !/^\d{6}$/.test(body.otp))) {
    throw unavailable();
  }
  const action = sending ? 'change-send' : 'change-verify';
  const ip = ctx.headers ? clientIp(ctx.headers) : undefined;
  const bucket = ip && ip.length <= 128 ? ip : 'unattributed';
  if (!(await takeAuthRateLimit(database, `otp:${action}:ip:${bucket}`, sending ? 20 : 60, 900))) {
    throw unavailable();
  }
  if (
    !(await takeAuthRateLimit(database, `otp:${action}:email:${newEmail}`, sending ? 3 : 15, 900))
  ) {
    throw unavailable();
  }
  if (sending) {
    const cooled = await takeAuthRateLimit(
      database,
      `otp:change-cooldown:${newEmail}`,
      1,
      OTP_RESEND_COOLDOWN_SECONDS,
    );
    if (!cooled) throw unavailable();
  }
}
