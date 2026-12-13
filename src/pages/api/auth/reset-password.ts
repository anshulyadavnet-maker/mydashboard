import type { APIRoute } from 'astro';
import { getDB, getPasswordReset, deletePasswordReset, updateUserPassword } from '../../../lib/db';
import { hashPassword } from '../../../lib/auth';
import {
  parseJsonBody,
  jsonResponse,
  getClientIp,
  checkAndIncrementRateLimit,
  clearRateLimit,
  validatePasswordStrength,
} from '../../../lib/security';

export const POST: APIRoute = async (context) => {
  const { request } = context;
  try {
    const body = await parseJsonBody<{ email?: string; token?: string; password?: string }>(request);
    if (!body) {
      return jsonResponse({ success: false, message: 'Invalid request payload.' }, 400);
    }

    const email = typeof body.email === 'string' ? body.email.trim().toLowerCase() : '';
    const token = typeof body.token === 'string' ? body.token.trim() : '';
    const password = typeof body.password === 'string' ? body.password : '';

    if (!email || !token || !password) {
      return jsonResponse({ success: false, message: 'Email, code, and new password are required.' }, 400);
    }

    const passError = validatePasswordStrength(password);
    if (passError) {
      return jsonResponse({ success: false, message: passError }, 400);
    }

    const db = getDB(context);
    const ip = getClientIp(request);

    const ipLimit = await checkAndIncrementRateLimit(db, `reset:ip:${ip}`, 10, 900);
    if (!ipLimit.allowed) {
      return jsonResponse(
        { success: false, message: 'Too many reset attempts. Please try again later.' },
        429,
        { 'Retry-After': String(ipLimit.retryAfter) }
      );
    }

    const emailLimit = await checkAndIncrementRateLimit(db, `reset:email:${email}`, 5, 900);
    if (!emailLimit.allowed) {
      // Invalidate active code after 5 failed attempts to prevent 6-digit brute force
      await deletePasswordReset(db, email);
      return jsonResponse(
        { success: false, message: 'Too many invalid attempts. Please request a new reset code.' },
        429,
        { 'Retry-After': String(emailLimit.retryAfter) }
      );
    }

    const resetRequest = await getPasswordReset(db, email, token);
    if (!resetRequest) {
      return jsonResponse({ success: false, message: 'Invalid or expired reset code.' }, 400);
    }

    const expiresAt = new Date(resetRequest.expires_at as string);
    if (new Date() > expiresAt) {
      await deletePasswordReset(db, email);
      return jsonResponse({ success: false, message: 'Reset code has expired. Please request a new one.' }, 400);
    }

    const passwordHash = await hashPassword(password);
    const updated = await updateUserPassword(db, email, passwordHash);

    if (updated === 0) {
      return jsonResponse({ success: false, message: 'Failed to update password.' }, 500);
    }

    await Promise.all([
      deletePasswordReset(db, email),
      clearRateLimit(db, `reset:email:${email}`),
      clearRateLimit(db, `login:email:${email}`),
    ]);

    return jsonResponse({
      success: true,
      message: 'Password has been reset successfully. Redirecting to login...',
    });
  } catch (err) {
    console.error('Reset password error:', err);
    return jsonResponse({ success: false, message: 'Unable to reset password right now.' }, 500);
  }
};
