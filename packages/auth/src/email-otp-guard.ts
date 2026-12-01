import type { Db } from '@udyamflow/db';
import { takeAuthRateLimit } from '@udyamflow/db';
import { APIError, createAuthMiddleware } from 'better-auth/api';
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

const unavailable = () =>
  new APIError('BAD_REQUEST', {
    message: 'Unable to continue. Try again later or request a new code.',
  });

export const normalizeAuthEmail = (email: string) => email.trim().toLowerCase();

export function emailOTPGuard(database: Db) {
  return createAuthMiddleware(async (ctx) => {
    const sending = ctx.path === SEND_PATH;
    const verifying = ctx.path === VERIFY_PATH;
    // Sign-in only needs these two endpoints; the plugin's other email-otp
    // routes (check code, verify email, password reset) would be a second
    // way to test codes, so they're closed.
    if (ctx.path.startsWith('/email-otp/') && !sending) throw unavailable();
    if (ctx.path === '/forget-password/email-otp') throw unavailable();
    if (!sending && !verifying) return;

    const body = (ctx.body ?? {}) as Record<string, unknown>;
    if (typeof body.email !== 'string') throw unavailable();
    const email = normalizeAuthEmail(body.email);
    if (email.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw unavailable();
    body.email = email;
    if (sending && body.type !== 'sign-in') throw unavailable();
    if (verifying && (typeof body.otp !== 'string' || !/^\d{6}$/.test(body.otp))) {
      throw unavailable();
    }

    const action = sending ? 'send' : 'verify';
    // Only trust the header the edge is configured to set; without one, all
    // callers share a single budget (fails closed instead of trusting XFF).
    const header = env.TRUSTED_IP_HEADER;
    const ip = header ? ctx.headers?.get(header)?.trim() : undefined;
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
