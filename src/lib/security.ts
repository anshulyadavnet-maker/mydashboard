import type { D1Database } from '@cloudflare/workers-types';

/**
 * Safely parse a JSON request body; returns null on malformed JSON or non-object payloads.
 */
export async function parseJsonBody<T = Record<string, any>>(request: Request): Promise<T | null> {
  try {
    const parsed = await request.json();
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
      return null;
    }
    return parsed as T;
  } catch {
    return null;
  }
}

/**
 * Standard JSON response helper with no-store cache protection.
 */
export function jsonResponse(
  data: Record<string, any>,
  status: number = 200,
  extraHeaders: Record<string, string> = {}
): Response {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      'Content-Type': 'application/json',
      'Cache-Control': 'no-store',
      ...extraHeaders,
    },
  });
}

/**
 * Extract client IP address from Cloudflare / proxy headers.
 */
export function getClientIp(request: Request): string {
  return (
    request.headers.get('cf-connecting-ip') ||
    request.headers.get('x-forwarded-for')?.split(',')[0]?.trim() ||
    'unknown'
  );
}

/**
 * D1-backed sliding/fixed window rate limiter.
 */
export async function checkAndIncrementRateLimit(
  db: D1Database,
  key: string,
  maxRequests: number,
  windowSeconds: number
): Promise<{ allowed: boolean; retryAfter: number }> {
  const nowSec = Math.floor(Date.now() / 1000);
  try {
    const existing = await db
      .prepare('SELECT count, reset_at FROM rate_limits WHERE key = ?')
      .bind(key)
      .first<{ count: number; reset_at: number }>();

    if (!existing || nowSec >= existing.reset_at) {
      const nextReset = nowSec + windowSeconds;
      await db
        .prepare(
          'INSERT INTO rate_limits (key, count, reset_at) VALUES (?, 1, ?) ON CONFLICT(key) DO UPDATE SET count = 1, reset_at = ?'
        )
        .bind(key, nextReset, nextReset)
        .run();
      return { allowed: true, retryAfter: 0 };
    }

    if (existing.count >= maxRequests) {
      return { allowed: false, retryAfter: Math.max(1, existing.reset_at - nowSec) };
    }

    await db
      .prepare('UPDATE rate_limits SET count = count + 1 WHERE key = ?')
      .bind(key)
      .run();

    return { allowed: true, retryAfter: 0 };
  } catch (err) {
    // Ensure table exists in local/fresh DBs without failing open on future calls
    try {
      await db
        .prepare('CREATE TABLE IF NOT EXISTS rate_limits (key TEXT PRIMARY KEY, count INTEGER NOT NULL, reset_at INTEGER NOT NULL)')
        .run();
    } catch {}
    console.error('Rate limit check error:', err);
    return { allowed: true, retryAfter: 0 };
  }
}

export async function clearRateLimit(db: D1Database, key: string): Promise<void> {
  try {
    await db.prepare('DELETE FROM rate_limits WHERE key = ?').bind(key).run();
  } catch {}
}

/**
 * Generate a cryptographically random 6-digit verification code.
 */
export function generateResetCode(): string {
  const arr = new Uint32Array(1);
  crypto.getRandomValues(arr);
  return String(100000 + (arr[0] % 900000));
}
