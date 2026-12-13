import type { APIRoute } from 'astro';
import { getDB, getUserByEmail, createUser } from '../../../lib/db';
import { hashPassword, createToken, createCookieHeader, isHttpsRequest } from '../../../lib/auth';
import {
  parseJsonBody,
  jsonResponse,
  getClientIp,
  checkAndIncrementRateLimit,
  validatePasswordStrength,
} from '../../../lib/security';

export const POST: APIRoute = async (context) => {
  const { request } = context;
  try {
    const body = await parseJsonBody<{ email?: string; password?: string; name?: string }>(request);
    if (!body) {
      return jsonResponse({ success: false, message: 'Invalid request payload.' }, 400);
    }

    const email = typeof body.email === 'string' ? body.email.trim().toLowerCase() : '';
    const password = typeof body.password === 'string' ? body.password : '';
    const name = typeof body.name === 'string' ? body.name.trim().slice(0, 100) : '';

    if (!email || !password) {
      return jsonResponse({ success: false, message: 'Email and password are required.' }, 400);
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || email.length > 254) {
      return jsonResponse({ success: false, message: 'Please enter a valid email address.' }, 400);
    }
    const passError = validatePasswordStrength(password);
    if (passError) {
      return jsonResponse({ success: false, message: passError }, 400);
    }

    const db = getDB(context);
    const ip = getClientIp(request);

    const ipLimit = await checkAndIncrementRateLimit(db, `register:ip:${ip}`, 5, 3600);
    if (!ipLimit.allowed) {
      return jsonResponse(
        { success: false, message: 'Too many registration attempts. Please try again later.' },
        429,
        { 'Retry-After': String(ipLimit.retryAfter) }
      );
    }

    const existing = await getUserByEmail(db, email);
    if (existing) {
      // Generic message to prevent email enumeration
      return jsonResponse(
        {
          success: false,
          message: 'Unable to complete registration with these details. Please sign in if you already have an account.',
        },
        400
      );
    }

    const passwordHash = await hashPassword(password);
    const userId = await createUser(db, email, passwordHash, name);
    if (!userId) {
      return jsonResponse({ success: false, message: 'Failed to create account.' }, 500);
    }

    const token = await createToken(
      {
        userId: userId as number,
        email,
        name,
        tokenVersion: 1,
      },
      context
    );
    const cookie = createCookieHeader(token, undefined, isHttpsRequest(context));
    return jsonResponse({ success: true }, 201, { 'Set-Cookie': cookie });
  } catch (err) {
    console.error('Register error:', err);
    return jsonResponse({ success: false, message: 'Unable to create account right now. Please try again.' }, 500);
  }
};
