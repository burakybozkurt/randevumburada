import type { NextFunction, Request, Response } from 'express';
import type { DatabaseSync } from 'node:sqlite';
import { ENV } from '../config/env.js';
import { generateRandomToken, sha256Hex, timingSafeHexEqual } from './crypto.js';

export const CUSTOMER_COOKIE = 'rb_customer_sid';
export const ADMIN_COOKIE = 'rb_admin_sid';
export const CSRF_COOKIE = 'rb_csrf';

export interface AuthenticatedRequest extends Request {
  cookiesMap?: Record<string, string>;
  customerSession?: {
    phoneHash: string;
    phoneMasked: string;
  };
  adminSession?: {
    authenticated: true;
  };
}

export function parseCookieHeader(header: string | undefined): Record<string, string> {
  const result: Record<string, string> = {};
  if (!header) return result;
  for (const part of header.split(';')) {
    const idx = part.indexOf('=');
    if (idx <= 0) continue;
    const key = part.slice(0, idx).trim();
    const val = part.slice(idx + 1).trim();
    try {
      result[key] = decodeURIComponent(val);
    } catch {
      result[key] = val;
    }
  }
  return result;
}

export function attachCookies(req: AuthenticatedRequest, _res: Response, next: NextFunction): void {
  req.cookiesMap = parseCookieHeader(req.headers.cookie);
  next();
}

export function securityHeaders(_req: Request, res: Response, next: NextFunction): void {
  res.removeHeader('X-Powered-By');
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('X-Frame-Options', 'DENY');
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  res.setHeader('Permissions-Policy', 'camera=(), microphone=(), geolocation=()');
  res.setHeader('Cross-Origin-Opener-Policy', 'same-origin');
  res.setHeader('Cross-Origin-Resource-Policy', 'same-origin');

  const cspDirectives = [
    "default-src 'self'",
    "script-src 'self'",
    "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com",
    "font-src 'self' https://fonts.gstatic.com data:",
    "img-src 'self' data: blob:",
    "connect-src 'self'",
    "frame-ancestors 'none'",
    "base-uri 'self'",
    "form-action 'self'",
  ];

  // Vite dev uses inline HMR scripts in development; keep strict CSP in production and clean headers in dev
  if (ENV.IS_PROD) {
    res.setHeader('Content-Security-Policy', cspDirectives.join('; '));
    res.setHeader('Strict-Transport-Security', 'max-age=31536000; includeSubDomains');
  } else {
    res.setHeader(
      'Content-Security-Policy',
      cspDirectives.map((d) => (d.startsWith('script-src') ? "script-src 'self' 'unsafe-inline'" : d)).join('; ')
    );
  }
  next();
}

export function issueCsrfCookie(req: AuthenticatedRequest, res: Response): string {
  const existing = req.cookiesMap?.[CSRF_COOKIE];
  if (existing && /^[a-f0-9]{64}$/.test(existing)) {
    return existing;
  }
  const token = generateRandomToken(32);
  res.cookie(CSRF_COOKIE, token, {
    httpOnly: false, // Read by frontend JS for double-submit X-CSRF-Token header
    sameSite: 'strict',
    secure: ENV.IS_PROD,
    path: '/',
    maxAge: 24 * 60 * 60 * 1000,
  });
  return token;
}

export function csrfProtection(req: AuthenticatedRequest, res: Response, next: NextFunction): void {
  const method = req.method.toUpperCase();
  if (method === 'GET' || method === 'HEAD' || method === 'OPTIONS') {
    next();
    return;
  }

  // Validate Origin / Referer against allowed local/configured hosts when present
  const origin = req.headers.origin;
  if (origin) {
    const allowedOrigins = new Set([
      ENV.APP_ORIGIN,
      `http://localhost:${ENV.PORT}`,
      `http://127.0.0.1:${ENV.PORT}`,
      'http://localhost:5173',
      'http://127.0.0.1:5173',
    ]);
    if (!allowedOrigins.has(origin)) {
      res.status(403).json({ error: 'Geçersiz istek kaynağı (Origin doğrulaması başarısız).' });
      return;
    }
  }

  const cookieToken = req.cookiesMap?.[CSRF_COOKIE];
  const headerToken = req.headers['x-csrf-token'];
  if (
    typeof cookieToken !== 'string' ||
    typeof headerToken !== 'string' ||
    !/^[a-f0-9]{64}$/.test(cookieToken) ||
    !/^[a-f0-9]{64}$/.test(headerToken) ||
    !timingSafeHexEqual(cookieToken, headerToken)
  ) {
    res.status(403).json({ error: 'Güvenlik doğrulaması (CSRF) başarısız. Sayfayı yenileyin.' });
    return;
  }

  next();
}

export function getClientIp(req: Request): string {
  const forwarded = req.headers['x-forwarded-for'];
  if (typeof forwarded === 'string' && forwarded.length > 0) {
    return forwarded.split(',')[0].trim().slice(0, 64);
  }
  return (req.socket.remoteAddress || 'unknown').slice(0, 64);
}

/**
 * Persistent SQLite-backed sliding-window rate limiter.
 */
export function checkRateLimit(
  db: DatabaseSync,
  bucketKey: string,
  maxHits: number,
  windowMs: number
): { allowed: boolean; retryAfterSec: number } {
  const now = Date.now();
  const row = db
    .prepare('SELECT window_start, hit_count FROM rate_limits WHERE bucket_key = ?')
    .get(bucketKey) as { window_start: number; hit_count: number } | undefined;

  if (!row || now - row.window_start >= windowMs) {
    db.prepare(
      `INSERT INTO rate_limits (bucket_key, window_start, hit_count)
       VALUES (?, ?, 1)
       ON CONFLICT(bucket_key) DO UPDATE SET window_start = excluded.window_start, hit_count = 1`
    ).run(bucketKey, now);
    return { allowed: true, retryAfterSec: 0 };
  }

  if (row.hit_count >= maxHits) {
    const retryAfterSec = Math.max(1, Math.ceil((row.window_start + windowMs - now) / 1000));
    return { allowed: false, retryAfterSec };
  }

  db.prepare('UPDATE rate_limits SET hit_count = hit_count + 1 WHERE bucket_key = ?').run(bucketKey);
  return { allowed: true, retryAfterSec: 0 };
}

export function createSession(
  db: DatabaseSync,
  res: Response,
  role: 'customer' | 'admin',
  phoneHash?: string,
  phoneMasked?: string
): void {
  const rawToken = generateRandomToken(32);
  const tokenHash = sha256Hex(rawToken);
  const ttlMs = role === 'admin' ? 12 * 60 * 60 * 1000 : 7 * 24 * 60 * 60 * 1000;
  const now = Date.now();

  db.prepare(
    `INSERT INTO sessions (token_hash, role, phone_hash, phone_masked, expires_at, created_at)
     VALUES (?, ?, ?, ?, ?, ?)`
  ).run(tokenHash, role, phoneHash ?? null, phoneMasked ?? null, now + ttlMs, now);

  // Opportunistic cleanup of expired sessions
  db.prepare('DELETE FROM sessions WHERE expires_at < ?').run(now);

  res.cookie(role === 'admin' ? ADMIN_COOKIE : CUSTOMER_COOKIE, rawToken, {
    httpOnly: true,
    sameSite: 'strict',
    secure: ENV.IS_PROD,
    path: '/',
    maxAge: ttlMs,
  });
}

export function clearSession(
  db: DatabaseSync,
  req: AuthenticatedRequest,
  res: Response,
  role: 'customer' | 'admin'
): void {
  const cookieName = role === 'admin' ? ADMIN_COOKIE : CUSTOMER_COOKIE;
  const rawToken = req.cookiesMap?.[cookieName];
  if (rawToken) {
    db.prepare('DELETE FROM sessions WHERE token_hash = ?').run(sha256Hex(rawToken));
  }
  res.clearCookie(cookieName, {
    httpOnly: true,
    sameSite: 'strict',
    secure: ENV.IS_PROD,
    path: '/',
  });
}

export function resolveCustomerSession(
  db: DatabaseSync,
  req: AuthenticatedRequest
): { phoneHash: string; phoneMasked: string } | null {
  const rawToken = req.cookiesMap?.[CUSTOMER_COOKIE];
  if (!rawToken) return null;
  const tokenHash = sha256Hex(rawToken);
  const row = db
    .prepare(
      `SELECT phone_hash, phone_masked, expires_at FROM sessions
       WHERE token_hash = ? AND role = 'customer'`
    )
    .get(tokenHash) as
    | { phone_hash: string; phone_masked: string; expires_at: number }
    | undefined;

  if (!row || row.expires_at < Date.now()) {
    return null;
  }
  return { phoneHash: row.phone_hash, phoneMasked: row.phone_masked };
}

export function requireCustomerAuth(db: DatabaseSync) {
  return (req: AuthenticatedRequest, res: Response, next: NextFunction): void => {
    const sess = resolveCustomerSession(db, req);
    if (!sess) {
      res.status(401).json({ error: 'Bu işlem için telefon numaranızla doğrulama yapmanız gerekiyor.' });
      return;
    }
    req.customerSession = sess;
    next();
  };
}

export function resolveAdminSession(db: DatabaseSync, req: AuthenticatedRequest): boolean {
  const rawToken = req.cookiesMap?.[ADMIN_COOKIE];
  if (!rawToken) return false;
  const tokenHash = sha256Hex(rawToken);
  const row = db
    .prepare(`SELECT expires_at FROM sessions WHERE token_hash = ? AND role = 'admin'`)
    .get(tokenHash) as { expires_at: number } | undefined;

  return Boolean(row && row.expires_at >= Date.now());
}

export function requireAdminAuth(db: DatabaseSync) {
  return (req: AuthenticatedRequest, res: Response, next: NextFunction): void => {
    if (!resolveAdminSession(db, req)) {
      res.status(401).json({ error: 'Yönetici oturumu gerekli.' });
      return;
    }
    req.adminSession = { authenticated: true };
    next();
  };
}
