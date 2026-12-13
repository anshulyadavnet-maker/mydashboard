import type { APIRoute } from 'astro';
import { getDB, getUserByEmail, createPasswordReset } from '../../../lib/db';
import {
  parseJsonBody,
  jsonResponse,
  getClientIp,
  checkAndIncrementRateLimit,
  generateResetCode,
} from '../../../lib/security';

export const POST: APIRoute = async (context) => {
  const { request } = context;
  try {
    const body = await parseJsonBody<{ email?: string }>(request);
    if (!body) {
      return jsonResponse({ success: false, message: 'Invalid request payload.' }, 400);
    }

    const email = typeof body.email === 'string' ? body.email.trim().toLowerCase() : '';
    if (!email) {
      return jsonResponse({ success: false, message: 'Email is required.' }, 400);
    }

    const db = getDB(context);
    const ip = getClientIp(request);

    const ipLimit = await checkAndIncrementRateLimit(db, `forgot:ip:${ip}`, 5, 900);
    if (!ipLimit.allowed) {
      return jsonResponse(
        { success: false, message: 'Too many requests. Please try again later.' },
        429,
        { 'Retry-After': String(ipLimit.retryAfter) }
      );
    }

    const emailLimit = await checkAndIncrementRateLimit(db, `forgot:email:${email}`, 3, 900);
    if (!emailLimit.allowed) {
      return jsonResponse(
        { success: false, message: 'Too many reset requests for this email. Please wait 15 minutes.' },
        429,
        { 'Retry-After': String(emailLimit.retryAfter) }
      );
    }

    const user = await getUserByEmail(db, email);

    // Prevent account enumeration: respond identically when account does not exist in production
    if (!user) {
      return jsonResponse({
        success: true,
        message: 'If an account exists with this email, a password reset code has been sent.',
        emailSent: true,
      });
    }

    const token = generateResetCode();
    const expiresAt = new Date(Date.now() + 15 * 60 * 1000).toISOString();

    await createPasswordReset(db, user.email as string, token, expiresAt);

    const apiKey =
      (context as any)?.locals?.runtime?.env?.RESEND_API_KEY ||
      (context as any)?.runtime?.env?.RESEND_API_KEY ||
      (globalThis as any).RESEND_API_KEY ||
      (typeof process !== 'undefined' ? process.env?.RESEND_API_KEY : undefined);

    let emailSent = false;
    let emailError: string | null = null;

    if (apiKey) {
      try {
        const res = await fetch('https://api.resend.com/emails', {
          method: 'POST',
          headers: {
            'Authorization': `Bearer ${apiKey}`,
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({
            from: 'MYDASHBOARD <noreply@mydashboard.co.in>',
            to: [user.email as string],
            subject: 'Reset Your Password - MYDASHBOARD.CO.IN',
            html: `
              <div style="font-family: sans-serif; max-width: 500px; margin: 0 auto; padding: 20px; border: 1px solid #e5e7eb; border-radius: 8px; background-color: #ffffff;">
                <h2 style="color: #0f766e; margin-top: 0;">Password Reset Verification</h2>
                <p style="color: #374151; font-size: 1rem; line-height: 1.5;">You requested a password reset for your MYDASHBOARD.CO.IN account. Use the following 6-digit verification code to reset your password:</p>
                <div style="text-align: center; margin: 30px 0;">
                  <span style="font-size: 2rem; font-weight: bold; letter-spacing: 0.15em; color: #0d9488; background-color: #f0fdfa; padding: 12px 24px; border: 1px solid #ccfbf1; border-radius: 6px; display: inline-block;">
                    ${token}
                  </span>
                </div>
                <p style="color: #4b5563; font-size: 0.875rem; line-height: 1.5;">This verification code is valid for 15 minutes. If you did not make this request, you can safely ignore this email.</p>
                <hr style="border: 0; border-top: 1px solid #e5e7eb; margin: 20px 0;" />
                <p style="color: #9ca3af; font-size: 0.75rem; text-align: center; margin: 0;">MYDASHBOARD.CO.IN &mdash; Manage everything, one dashboard.</p>
              </div>
            `,
            text: `Password Reset Verification Code: ${token}\n\nThis verification code is valid for 15 minutes. If you did not make this request, you can safely ignore this email.\n\nMYDASHBOARD.CO.IN`,
          }),
        });

        if (res.ok) {
          emailSent = true;
        } else {
          const errBody = await res.json().catch(() => ({} as any));
          emailError = (errBody as any)?.message || `HTTP ${res.status}`;
          console.error('[AUTH] Resend API failed:', res.status);
        }
      } catch (err: any) {
        emailError = err?.message || 'Email request error';
        console.error('[AUTH] Error calling Resend API');
      }
    } else {
      console.warn('[AUTH] RESEND_API_KEY environment variable is not defined.');
    }

    const isDev = import.meta.env.DEV;
    if (isDev) {
      console.log(`[AUTH DEV] Password reset token for ${email}: ${token}`);
    }

    if (!emailSent && !isDev) {
      return jsonResponse(
        {
          success: false,
          message: 'Failed to send password reset email. Please try again later.',
        },
        500
      );
    }

    return jsonResponse({
      success: true,
      message: emailSent
        ? 'If an account exists with this email, a password reset code has been sent.'
        : 'Reset code generated (Local Dev Mode).',
      devCode: isDev && !emailSent ? token : undefined,
      emailSent,
      emailError: isDev ? emailError : undefined,
    });
  } catch (err) {
    console.error('Forgot password error:', err);
    return jsonResponse({ success: false, message: 'Unable to process request right now.' }, 500);
  }
};
