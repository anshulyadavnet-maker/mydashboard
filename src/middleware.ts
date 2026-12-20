import { defineMiddleware } from 'astro:middleware';
import { verifyToken, getTokenFromCookies, isHttpsRequest, clearCookieHeader } from './lib/auth';
import { getDB, getUserSecurityState } from './lib/db';

const CSP_POLICY = [
  "default-src 'self'",
  "script-src 'self' 'unsafe-inline' https://www.googletagmanager.com",
  "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com",
  "font-src 'self' https://fonts.gstatic.com",
  "img-src 'self' data: https://www.google-analytics.com https://www.googletagmanager.com",
  "connect-src 'self' https://*.google-analytics.com https://*.analytics.google.com https://*.googletagmanager.com",
  "manifest-src 'self'",
  "worker-src 'self'",
  "frame-ancestors 'none'",
  "base-uri 'self'",
  "form-action 'self'",
].join('; ');

function applySecurityHeaders(response: Response, isHttps: boolean, noStore: boolean): Response {
  const headers = new Headers(response.headers);
  headers.set('X-Content-Type-Options', 'nosniff');
  headers.set('X-Frame-Options', 'DENY');
  headers.set('Referrer-Policy', 'strict-origin-when-cross-origin');
  headers.set('Permissions-Policy', 'camera=(), microphone=(), geolocation=()');
  headers.set('Cross-Origin-Opener-Policy', 'same-origin');
  headers.set('Content-Security-Policy', CSP_POLICY);
  if (isHttps) {
    headers.set('Strict-Transport-Security', 'max-age=31536000; includeSubDomains');
  }
  if (noStore) {
    headers.set('Cache-Control', 'no-store');
  }
  return new Response(response.body, {
    status: response.status,
    statusText: response.statusText,
    headers,
  });
}

export const onRequest = defineMiddleware(async (context, next) => {
  const { pathname } = context.url;

  // Normalize pathname (remove trailing slash except for root)
  const normalizedPath = pathname.length > 1 && pathname.endsWith('/')
    ? pathname.slice(0, -1)
    : pathname;

  // Skip middleware for static assets
  if (
    normalizedPath.startsWith('/_astro') ||
    normalizedPath.startsWith('/favicon') ||
    normalizedPath.match(/\.(css|js|svg|png|jpg|ico|webmanifest)$/)
  ) {
    return next();
  }

  const isHttps = isHttpsRequest(context);
  const token = getTokenFromCookies(context.request.headers.get('cookie'));
  let user = null;
  let clearStaleCookie = false;

  if (token) {
    const verified = await verifyToken(token, context);
    if (verified) {
      try {
        const db = getDB(context);
        const secState = (await getUserSecurityState(db, verified.userId)) as any;
        const dbVersion = Number(secState?.token_version ?? 1);
        const jwtVersion = Number(verified.tokenVersion ?? 1);
        if (secState && dbVersion === jwtVersion) {
          user = verified;
          context.locals.user = user;
        } else {
          clearStaleCookie = true;
        }
      } catch (err) {
        console.error('Session revocation check error:', err);
        clearStaleCookie = true;
      }
    } else {
      clearStaleCookie = true;
    }
  }

  // Define public routes
  const isHome = normalizedPath === '/';
  const isAuthRoute =
    normalizedPath === '/login' ||
    normalizedPath === '/register' ||
    normalizedPath === '/forgot-password' ||
    normalizedPath === '/reset-password';
  const isAuthApi = normalizedPath.startsWith('/api/auth/');
  const isViewerPing = normalizedPath === '/api/viewer-ping';
  const isApiRoute = normalizedPath.startsWith('/api/');
  const isPublicTool =
    normalizedPath === '/calculator' ||
    normalizedPath === '/age-calculator' ||
    normalizedPath === '/milk' ||
    normalizedPath === '/expenses' ||
    normalizedPath === '/notes' ||
    normalizedPath === '/passwords' ||
    normalizedPath === '/cylinder' ||
    normalizedPath === '/newspaper' ||
    normalizedPath === '/tuition' ||
    normalizedPath === '/rent' ||
    normalizedPath === '/subscriptions' ||
    normalizedPath === '/habits' ||
    normalizedPath === '/vehicles' ||
    normalizedPath === '/udhar' ||
    normalizedPath === '/warranty';

  const isPublic = isHome || isAuthRoute || isAuthApi || isViewerPing || isPublicTool;

  const attachClearCookie = (resp: Response) => {
    if (clearStaleCookie) {
      const h = new Headers(resp.headers);
      h.append('Set-Cookie', clearCookieHeader(isHttps));
      return new Response(resp.body, {
        status: resp.status,
        statusText: resp.statusText,
        headers: h,
      });
    }
    return resp;
  };

  // Return clean 401 JSON for unauthenticated API calls instead of HTML redirect
  if (isApiRoute && !isAuthApi && !isViewerPing && !user) {
    return attachClearCookie(
      applySecurityHeaders(
        new Response(JSON.stringify({ success: false, message: 'Unauthorized.' }), {
          status: 401,
          headers: { 'Content-Type': 'application/json' },
        }),
        isHttps,
        true
      )
    );
  }

  // If not a public route and user not authenticated, redirect to login
  if (!isPublic && !user) {
    return attachClearCookie(applySecurityHeaders(context.redirect('/login'), isHttps, true));
  }

  // If user is already logged in and tries to access login/register, redirect to home
  if (user && isAuthRoute) {
    return applySecurityHeaders(context.redirect('/'), isHttps, true);
  }

  const response = await next();
  const shouldNoStore = isApiRoute || isAuthRoute || !!user;
  return attachClearCookie(applySecurityHeaders(response, isHttps, shouldNoStore));
});
