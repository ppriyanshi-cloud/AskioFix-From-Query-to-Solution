import crypto from 'node:crypto';
import type { NextFunction, Request, Response } from 'express';
import { dbGet } from './db.ts';
import type { User, UserRole } from '../src/types.ts';

const AUTH_SECRET = process.env.AUTH_SECRET || crypto.randomBytes(32).toString('hex');
export const SESSION_COOKIE_NAME = 'askiofix_session';

export interface AuthenticatedRequest extends Request {
  user?: User;
}

export function hashPassword(password: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(password, salt, 64).toString('hex');
  return `${salt}:${derived}`;
}

export function verifyPassword(password: string, storedHash: string): boolean {
  const parts = storedHash.split(':');
  if (parts.length !== 2) return false;
  const [salt, originalHex] = parts;
  const derived = crypto.scryptSync(password, salt, 64);
  const originalBuf = Buffer.from(originalHex, 'hex');
  if (derived.length !== originalBuf.length) return false;
  return crypto.timingSafeEqual(derived, originalBuf);
}

export type OtpPurpose = 'login' | 'register' | 'verify_email';

export function hashOtpCode(email: string, purpose: OtpPurpose, code: string): string {
  return crypto
    .createHmac('sha256', AUTH_SECRET)
    .update(`${email.trim().toLowerCase()}:${purpose}:${code.trim()}`)
    .digest('hex');
}

export function verifyOtpHash(email: string, purpose: OtpPurpose, code: string, storedHash: string): boolean {
  const expected = hashOtpCode(email, purpose, code);
  const a = Buffer.from(expected, 'hex');
  const b = Buffer.from(storedHash, 'hex');
  if (a.length !== b.length) return false;
  return crypto.timingSafeEqual(a, b);
}

interface TokenPayload {
  userId: string;
  role: UserRole;
  exp: number;
}

export function signSessionToken(userId: string, role: UserRole): string {
  const payload: TokenPayload = {
    userId,
    role,
    exp: Date.now() + 1000 * 60 * 60 * 24 * 7, // 7 days
  };
  const encoded = Buffer.from(JSON.stringify(payload), 'utf8').toString('base64url');
  const sig = crypto.createHmac('sha256', AUTH_SECRET).update(encoded).digest('base64url');
  return `${encoded}.${sig}`;
}

export function verifySessionToken(token: string): TokenPayload | null {
  try {
    const parts = token.split('.');
    if (parts.length !== 2) return null;
    const [encoded, sig] = parts;
    const expectedSig = crypto.createHmac('sha256', AUTH_SECRET).update(encoded).digest('base64url');
    const sigBuf = Buffer.from(sig);
    const expectedBuf = Buffer.from(expectedSig);
    if (sigBuf.length !== expectedBuf.length || !crypto.timingSafeEqual(sigBuf, expectedBuf)) {
      return null;
    }
    const parsed = JSON.parse(Buffer.from(encoded, 'base64url').toString('utf8')) as TokenPayload;
    if (!parsed.userId || !parsed.exp || Date.now() > parsed.exp) {
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}

export function parseCookies(cookieHeader: string | undefined): Record<string, string> {
  const result: Record<string, string> = {};
  if (!cookieHeader) return result;
  for (const part of cookieHeader.split(';')) {
    const eqIdx = part.indexOf('=');
    if (eqIdx > 0) {
      const key = part.slice(0, eqIdx).trim();
      const val = part.slice(eqIdx + 1).trim();
      result[key] = decodeURIComponent(val);
    }
  }
  return result;
}

export function setSessionCookie(res: Response, token: string) {
  res.cookie(SESSION_COOKIE_NAME, token, {
    httpOnly: true,
    secure: true,
    sameSite: 'none',
    partitioned: true,
    path: '/',
    maxAge: 1000 * 60 * 60 * 24 * 7,
  });
}

export function clearSessionCookie(res: Response) {
  res.clearCookie(SESSION_COOKIE_NAME, {
    httpOnly: true,
    secure: true,
    sameSite: 'none',
    partitioned: true,
    path: '/',
  });
}

export function extractTokenFromRequest(req: Request): string | null {
  const authHeader = req.headers.authorization;
  if (authHeader && authHeader.startsWith('Bearer ')) {
    return authHeader.slice(7).trim();
  }
  const cookies = parseCookies(req.headers.cookie);
  return cookies[SESSION_COOKIE_NAME] || null;
}

async function authenticateRequest(req: AuthenticatedRequest, res: Response): Promise<User | null> {
  // CSRF protection for cookie-authenticated mutations
  if (['POST', 'PUT', 'PATCH', 'DELETE'].includes(req.method)) {
    const origin = req.headers.origin;
    const host = (req.headers['x-forwarded-host'] as string) || req.headers.host;
    const hasCustomHeader = req.headers['x-requested-with'] === 'AskioFix';
    if (origin && host) {
      try {
        const originHost = new URL(origin).host;
        if (originHost !== host && !hasCustomHeader) {
          res.status(403).json({ error: 'Cross-origin request rejected.' });
          return null;
        }
      } catch {
        res.status(403).json({ error: 'Invalid origin header.' });
        return null;
      }
    } else if (!hasCustomHeader && !req.headers.authorization) {
      res.status(403).json({ error: 'Missing request verification header.' });
      return null;
    }
  }

  const token = extractTokenFromRequest(req);
  if (!token) {
    res.status(401).json({ error: 'Authentication required. Please sign in.' });
    return null;
  }
  const payload = verifySessionToken(token);
  if (!payload) {
    res.status(401).json({ error: 'Session expired or invalid. Please sign in again.' });
    return null;
  }

  const row = await dbGet<Omit<User, 'emailVerified'> & { emailVerified?: number }>(
    'SELECT userId, name, email, role, studentId, department, collegeName, phone, emailVerified, createdAt FROM users WHERE userId = ?',
    payload.userId
  );

  if (!row) {
    res.status(401).json({ error: 'Account no longer exists.' });
    return null;
  }

  const user: User = {
    ...row,
    emailVerified: Boolean(row.emailVerified),
  };
  req.user = user;
  return user;
}

export async function requireAuth(req: AuthenticatedRequest, res: Response, next: NextFunction) {
  try {
    const user = await authenticateRequest(req, res);
    if (!user) return;
    next();
  } catch (err) {
    next(err);
  }
}

export async function requireAdmin(req: AuthenticatedRequest, res: Response, next: NextFunction) {
  try {
    const user = await authenticateRequest(req, res);
    if (!user) return;
    if (user.role !== 'admin') {
      res.status(403).json({ error: 'Administrator access required.' });
      return;
    }
    next();
  } catch (err) {
    next(err);
  }
}
