import type { APIRoute } from 'astro';
import { getDB, getUserByEmail } from '../../../lib/db';
import { verifyPassword, createToken, createCookieHeader, isHttpsRequest } from '../../../lib/auth';
import {
  parseJsonBody,
  jsonResponse,
  getClientIp,
  checkAndIncrementRateLimit,
  clearRateLimit,
} from '../../../lib/security';

export const POST: APIRoute = async (context) => {
  const { request } = context;
  try {
    const body = await parseJsonBody<{ email?: string; password?: string }>(request);
    if (!body) {
      return jsonResponse({ success: false, message: 'Invalid request payload.' }, 400);
    }

    const email = typeof body.email === 'string' ? body.email.trim().toLowerCase() : '';
    const password = typeof body.password === 'string' ? body.password : '';
    if (!email || !password) {
      return jsonResponse({ success: false, message: 'Email and password are required.' }, 400);
    }

    const db = getDB(context);
    const ip = getClientIp(request);

    // Rate-limit both by IP and by target email
    const ipLimit = await checkAndIncrementRateLimit(db, `login:ip:${ip}`, 20, 900);
    if (!ipLimit.allowed) {
      return jsonResponse(
        { success: false, message: 'Too many login attempts. Please try again later.' },
        429,
        { 'Retry-After': String(ipLimit.retryAfter) }
      );
    }

    const emailLimit = await checkAndIncrementRateLimit(db, `login:email:${email}`, 5, 900);
    if (!emailLimit.allowed) {
      return jsonResponse(
        { success: false, message: 'Too many failed login attempts for this account. Please wait 15 minutes.' },
        429,
        { 'Retry-After': String(emailLimit.retryAfter) }
      );
    }

    const user = await getUserByEmail(db, email);
    if (!user) {
      return jsonResponse({ success: false, message: 'Invalid email or password.' }, 401);
    }

    const valid = await verifyPassword(password, user.password_hash as string);
    if (!valid) {
      return jsonResponse({ success: false, message: 'Invalid email or password.' }, 401);
    }

    // Reset per-email failed-login counter on success
    await clearRateLimit(db, `login:email:${email}`);

    const token = await createToken(
      {
        userId: user.id as number,
        email: user.email as string,
        name: user.name as string,
        tokenVersion: Number((user as any).token_version ?? 1),
      },
      context
    );
    const cookie = createCookieHeader(token, undefined, isHttpsRequest(context));
    return jsonResponse({ success: true }, 200, { 'Set-Cookie': cookie });
  } catch (err) {
    console.error('Login error:', err);
    return jsonResponse({ success: false, message: 'Unable to sign in right now. Please try again.' }, 500);
  }
};
