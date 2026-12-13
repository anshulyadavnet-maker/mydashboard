import type { APIRoute } from 'astro';
import {
  getDB,
  getUserById,
  incrementUserTokenVersion,
  updateUserPasswordById,
} from '../../../lib/db';
import {
  verifyPassword,
  hashPassword,
  createToken,
  createCookieHeader,
  clearCookieHeader,
  isHttpsRequest,
} from '../../../lib/auth';
import {
  parseJsonBody,
  jsonResponse,
  validatePasswordStrength,
} from '../../../lib/security';

export const POST: APIRoute = async (context) => {
  const { request, locals } = context;
  const user = (locals as any).user;
  if (!user) return jsonResponse({ success: false, message: 'Unauthorized.' }, 401);

  const data = await parseJsonBody(request);
  if (!data) return jsonResponse({ success: false, message: 'Invalid request payload.' }, 400);

  const action = String(data.action || '');
  const db = getDB(context);
  const isHttps = isHttpsRequest(context);

  try {
    if (action === 'change_password') {
      const currentPassword = typeof data.current_password === 'string' ? data.current_password : '';
      const newPassword = typeof data.new_password === 'string' ? data.new_password : '';

      if (!currentPassword || !newPassword) {
        return jsonResponse({ success: false, message: 'Current password and new password are required.' }, 400);
      }
      if (currentPassword === newPassword) {
        return jsonResponse({ success: false, message: 'New password must be different from your current password.' }, 400);
      }

      const passErr = validatePasswordStrength(newPassword);
      if (passErr) {
        return jsonResponse({ success: false, message: passErr }, 400);
      }

      const dbUser = (await getUserById(db, user.userId)) as any;
      if (!dbUser) {
        return jsonResponse({ success: false, message: 'Account not found.' }, 404);
      }

      const ok = await verifyPassword(currentPassword, String(dbUser.password_hash));
      if (!ok) {
        return jsonResponse({ success: false, message: 'Current password is incorrect.' }, 401);
      }

      const nextHash = await hashPassword(newPassword);
      const nextVersion = await updateUserPasswordById(db, user.userId, nextHash);

      const newToken = await createToken(
        {
          userId: dbUser.id as number,
          email: dbUser.email as string,
          name: dbUser.name as string,
          tokenVersion: nextVersion,
        },
        context
      );

      const cookie = createCookieHeader(newToken, undefined, isHttps);
      return jsonResponse(
        { success: true, message: 'Password updated and all other sessions signed out.' },
        200,
        { 'Set-Cookie': cookie }
      );
    }

    if (action === 'logout_all') {
      await incrementUserTokenVersion(db, user.userId);
      return jsonResponse(
        { success: true, message: 'All devices have been signed out.' },
        200,
        { 'Set-Cookie': clearCookieHeader(isHttps) }
      );
    }

    return jsonResponse({ success: false, message: 'Invalid action.' }, 400);
  } catch (err) {
    console.error('Account security API error:', err);
    return jsonResponse({ success: false, message: 'Unable to update security settings.' }, 500);
  }
};
