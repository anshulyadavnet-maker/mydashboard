import { SignJWT, jwtVerify } from 'jose';
import bcrypt from 'bcryptjs';

function getSecretKey(context?: any): Uint8Array {
  const secret: string | undefined =
    context?.locals?.runtime?.env?.JWT_SECRET ||
    context?.runtime?.env?.JWT_SECRET ||
    (globalThis as any).JWT_SECRET ||
    (typeof process !== 'undefined' ? process.env?.JWT_SECRET : undefined);

  if (secret) {
    return new TextEncoder().encode(secret);
  }

  if (import.meta.env.DEV) {
    return new TextEncoder().encode('dev-secret-change-me-in-production-abc123xyz');
  }

  throw new Error('JWT_SECRET environment variable is not configured.');
}

const COOKIE_NAME = 'milk_token';
const JWT_EXPIRY = '14d';
const COOKIE_MAX_AGE = 60 * 60 * 24 * 14; // 14 days

export interface UserPayload {
  userId: number;
  email: string;
  name?: string;
  tokenVersion?: number;
}

export function isHttpsRequest(context?: any): boolean {
  try {
    const req: Request | undefined = context?.request;
    if (req) {
      const proto = req.headers.get('x-forwarded-proto');
      if (proto) return proto.split(',')[0].trim() === 'https';
      if (new URL(req.url).protocol === 'https:') return true;
    }
  } catch {}
  return !import.meta.env.DEV;
}

export async function hashPassword(password: string): Promise<string> {
  return bcrypt.hash(password, 10);
}

export async function verifyPassword(password: string, hash: string): Promise<boolean> {
  return bcrypt.compare(password, hash);
}

export async function createToken(payload: UserPayload, context?: any): Promise<string> {
  return new SignJWT({ ...payload })
    .setProtectedHeader({ alg: 'HS256' })
    .setIssuedAt()
    .setExpirationTime(JWT_EXPIRY)
    .sign(getSecretKey(context));
}

export async function verifyToken(token: string, context?: any): Promise<UserPayload | null> {
  try {
    const { payload } = await jwtVerify(token, getSecretKey(context));
    return payload as unknown as UserPayload;
  } catch {
    return null;
  }
}

export function getTokenFromCookies(cookieHeader: string | null): string | null {
  if (!cookieHeader) return null;
  const cookies = cookieHeader.split(';').map(c => c.trim());
  for (const cookie of cookies) {
    const [name, ...rest] = cookie.split('=');
    if (name === COOKIE_NAME) return rest.join('=');
  }
  return null;
}

export function createCookieHeader(
  token: string,
  maxAge: number = COOKIE_MAX_AGE,
  isSecure: boolean = true
): string {
  const secureAttr = isSecure ? '; Secure' : '';
  return `${COOKIE_NAME}=${token}; HttpOnly${secureAttr}; Path=/; Max-Age=${maxAge}; SameSite=Lax`;
}

export function clearCookieHeader(isSecure: boolean = true): string {
  const secureAttr = isSecure ? '; Secure' : '';
  return `${COOKIE_NAME}=; HttpOnly${secureAttr}; Path=/; Max-Age=0; SameSite=Lax`;
}

export { COOKIE_NAME };
