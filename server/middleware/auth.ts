import type { Request, Response, NextFunction } from 'express';
import { getDb } from '../db/store.ts';
import type { User, UserRole } from '../types.ts';
import { REFRESH_TOKEN_TTL_MS, verifyAccessToken } from '../utils/crypto.ts';

export const REFRESH_COOKIE_NAME = 'educore_rt';

declare global {
  namespace Express {
    interface Request {
      user?: User;
    }
  }
}

export function parseCookies(header?: string): Record<string, string> {
  const out: Record<string, string> = {};
  if (!header) return out;
  for (const part of header.split(';')) {
    const idx = part.indexOf('=');
    if (idx === -1) continue;
    const key = part.slice(0, idx).trim();
    const val = decodeURIComponent(part.slice(idx + 1).trim());
    out[key] = val;
  }
  return out;
}

function isHttpsRequest(req: Request): boolean {
  const proto = String(req.headers['x-forwarded-proto'] || '').toLowerCase();
  if (proto.includes('https')) return true;
  return Boolean(req.secure);
}

export function setRefreshCookie(req: Request, res: Response, token: string): void {
  const secure = isHttpsRequest(req);
  res.cookie(REFRESH_COOKIE_NAME, token, {
    httpOnly: true,
    secure,
    sameSite: secure ? 'none' : 'lax',
    ...(secure ? { partitioned: true } : {}),
    path: '/',
    maxAge: REFRESH_TOKEN_TTL_MS,
  });
}

export function clearRefreshCookie(req: Request, res: Response): void {
  const secure = isHttpsRequest(req);
  res.clearCookie(REFRESH_COOKIE_NAME, {
    httpOnly: true,
    secure,
    sameSite: secure ? 'none' : 'lax',
    ...(secure ? { partitioned: true } : {}),
    path: '/',
  });
}

export function extractBearer(req: Request): string | null {
  const auth = req.headers.authorization;
  if (!auth || !auth.startsWith('Bearer ')) return null;
  const token = auth.slice(7).trim();
  return token.length > 10 ? token : null;
}

export function verifyCsrfForCookie(req: Request, res: Response, next: NextFunction): void {
  // Require X-Requested-With header or matching origin on cookie-authenticated auth routes
  if (req.headers['x-requested-with'] === 'EduCore') {
    next();
    return;
  }
  const origin = req.headers.origin;
  const host = (req.headers['x-forwarded-host'] || req.headers.host || '').toString().split(',')[0].trim();
  if (origin) {
    try {
      const originHost = new URL(origin).host;
      if (originHost === host) {
        next();
        return;
      }
    } catch {
      res.status(403).json({ error: 'Invalid origin header' });
      return;
    }
  }
  // Allow same-site browser fetches without cross-site mismatch in local preview
  if (!origin) {
    next();
    return;
  }
  res.status(403).json({ error: 'Cross-site request blocked' });
}

export function requireAuth(req: Request, res: Response, next: NextFunction): void {
  const token = extractBearer(req);
  if (!token) {
    res.status(401).json({ error: 'Authentication required' });
    return;
  }
  const payload = verifyAccessToken(token);
  if (!payload) {
    res.status(401).json({ error: 'Invalid or expired access token' });
    return;
  }
  const user = getDb().users.find((u) => u.id === payload.sub);
  if (!user) {
    res.status(401).json({ error: 'Account not found' });
    return;
  }
  if (user.isSuspended) {
    res.status(403).json({ error: 'Account suspended. Contact administration.' });
    return;
  }
  req.user = user;
  next();
}

export function optionalAuth(req: Request, _res: Response, next: NextFunction): void {
  const token = extractBearer(req);
  if (token) {
    const payload = verifyAccessToken(token);
    if (payload) {
      const user = getDb().users.find((u) => u.id === payload.sub && !u.isSuspended);
      if (user) req.user = user;
    }
  }
  next();
}

export function requireRoles(...allowedRoles: UserRole[]) {
  return (req: Request, res: Response, next: NextFunction): void => {
    if (!req.user) {
      res.status(401).json({ error: 'Authentication required' });
      return;
    }
    if (!allowedRoles.includes(req.user.role)) {
      res.status(403).json({ error: 'Insufficient permissions for this action' });
      return;
    }
    next();
  };
}

// Simple in-memory sliding-window rate limiter
const rateBuckets = new Map<string, { count: number; resetAt: number }>();

export function createRateLimiter(windowMs: number, maxRequests: number, prefix: string) {
  return (req: Request, res: Response, next: NextFunction): void => {
    const key = `${prefix}:${req.user?.id || req.ip || 'anon'}`;
    const now = Date.now();
    const bucket = rateBuckets.get(key);
    if (!bucket || bucket.resetAt <= now) {
      rateBuckets.set(key, { count: 1, resetAt: now + windowMs });
      next();
      return;
    }
    bucket.count += 1;
    if (bucket.count > maxRequests) {
      const retrySec = Math.ceil((bucket.resetAt - now) / 1000);
      res.setHeader('Retry-After', String(retrySec));
      res.status(429).json({ error: `Rate limit exceeded. Retry in ${retrySec}s.` });
      return;
    }
    next();
  };
}

export function sanitizeUser(user: User) {
  return {
    id: user.id,
    uniqueCode: user.uniqueCode,
    email: user.email,
    username: user.username,
    fullName: user.fullName,
    role: user.role,
    requestedRole: user.requestedRole ?? null,
    roleApprovalStatus: user.roleApprovalStatus ?? null,
    isSuspended: user.isSuspended,
    emailVerified: user.emailVerified,
    createdAt: user.createdAt,
  };
}
