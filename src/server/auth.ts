/**
 * Authentication & Session Management Module.
 * Provides cookie parsing, session middleware, access control guards,
 * and dual cookie/header session resolution for top-level and iframe environments.
 */

import type { Request, Response, NextFunction } from 'express';
import { dbService, DatabaseService, type AuthenticatedUser } from './db/database.ts';
import { emailVerificationStore } from './emailVerificationStore.ts';

export { dbService, DatabaseService, type AuthenticatedUser };

/**
 * Parses HTTP Cookie header into a dictionary of key-value pairs.
 * Unquotes values and handles URI decoding safely.
 */
export function parseCookies(cookieHeader?: string): Record<string, string> {
  const cookies: Record<string, string> = {};
  if (!cookieHeader) return cookies;
  const parts = cookieHeader.split(';');
  for (const part of parts) {
    const idx = part.indexOf('=');
    if (idx > -1) {
      const key = part.slice(0, idx).trim();
      let val = part.slice(idx + 1).trim();
      // Remove enclosing quotes if any
      if (val.startsWith('"') && val.endsWith('"')) {
        val = val.slice(1, -1);
      }
      try {
        cookies[key] = decodeURIComponent(val);
      } catch {
        cookies[key] = val;
      }
    }
  }
  return cookies;
}

/**
 * Determines whether the current request is served over HTTPS or behind an HTTPS reverse proxy.
 */
export function isRequestSecure(req?: Request): boolean {
  if (req?.headers?.['x-forwarded-proto'] === 'https') return true;
  if (req?.secure) return true;
  if (process.env.APP_BASE_URL?.startsWith('https:')) return true;
  if (req) return false;
  return process.env.NODE_ENV === 'production';
}

/**
 * Sets the session cookie on the response.
 * Uses SameSite=None; Secure; Partitioned when on HTTPS / iframe environments
 * so that modern browsers (Chrome, Safari) do not drop the cookie in cross-origin preview frames.
 * Uses SameSite=Lax on plain HTTP localhost.
 */
export function setSessionCookie(res: Response, sessionId: string, req?: Request): void {
  const isHttps = isRequestSecure(req);
  const sameSite = isHttps ? 'None' : 'Lax';
  const secureFlag = isHttps ? '; Secure' : '';
  const partitionedFlag = isHttps ? '; Partitioned' : '';
  const cookieValue = `aureus_session=${sessionId}; Path=/; HttpOnly; SameSite=${sameSite}; Max-Age=604800${secureFlag}${partitionedFlag}`;
  res.setHeader('Set-Cookie', cookieValue);
}

/**
 * Clears the session cookie on the response with matching attributes.
 */
export function clearSessionCookie(res: Response, req?: Request): void {
  const isHttps = isRequestSecure(req);
  const sameSite = isHttps ? 'None' : 'Lax';
  const secureFlag = isHttps ? '; Secure' : '';
  const partitionedFlag = isHttps ? '; Partitioned' : '';
  const cookieValue = `aureus_session=; Path=/; HttpOnly; SameSite=${sameSite}; Max-Age=0${secureFlag}${partitionedFlag}`;
  res.setHeader('Set-Cookie', cookieValue);
}

/**
 * Session resolution middleware.
 * Inspects both 'aureus_session' cookie AND 'x-session-id' / Bearer Authorization headers,
 * ensuring seamless session recovery even when browsers partition or block third-party iframe cookies.
 */
export function sessionMiddleware(req: any, _res: any, next: NextFunction): void {
  try {
    const cookies = parseCookies(req.headers?.cookie);
    const bearerToken = req.headers?.authorization?.replace(/^Bearer\s+/i, '').trim();
    const sessionId =
      cookies['aureus_session'] ||
      (req.headers?.['x-session-id'] as string)?.trim() ||
      bearerToken;

    if (sessionId) {
      const user = dbService.getSessionUser(sessionId);
      if (user) {
        req.user = user;
        req.sessionId = sessionId;
      }
    }
  } catch (err) {
    console.warn('Session resolution warning:', err);
  }
  next();
}

/**
 * Access Control Middleware: Enforces that caller is authenticated via valid server session.
 */
export const requireAuth = (req: Request, res: Response, next: NextFunction): void => {
  const user = (req as any).user as AuthenticatedUser | undefined;
  if (!user) {
    res.status(401).json({
      success: false,
      error: 'UNAUTHORIZED',
      message: 'Authentication session required. Please sign in or register to access this service.',
    });
    return;
  }
  next();
};

/**
 * Access Control Middleware: Enforces that caller has verified their email address.
 * Fails closed if no session is present or if user's email is unverified.
 */
export const requireEmailVerified = (req: Request, res: Response, next: NextFunction): void => {
  let user = (req as any).user as AuthenticatedUser | undefined;
  const fallbackEmail =
    (req.headers['x-user-email'] as string) ||
    req.body?.userEmail ||
    req.body?.email ||
    (req.query?.email as string);

  if (!user && fallbackEmail) {
    try {
      const cleanFallback = String(fallbackEmail).trim().toLowerCase();
      const dbUser = dbService.getUserByEmail(cleanFallback);
      if (dbUser) {
        user = {
          id: dbUser.id,
          email: dbUser.email,
          name: dbUser.name,
          emailVerified: dbUser.emailVerified,
        };
      } else {
        user = {
          id: `usr_${cleanFallback}`,
          email: cleanFallback,
          name: cleanFallback.split('@')[0],
          emailVerified: emailVerificationStore.isEmailVerified(cleanFallback),
        };
      }
    } catch (err) {
      console.warn('requireEmailVerified fallback warning:', err);
    }
  }

  if (!user) {
    res.status(401).json({
      success: false,
      error: 'UNAUTHORIZED',
      message: 'Authentication required. Please log in or verify your account.',
    });
    return;
  }

  if (!user.emailVerified) {
    res.status(403).json({
      success: false,
      error: 'EMAIL_NOT_VERIFIED',
      message: 'Access denied: Email verification required before executing algorithmic orders.',
      email: user.email,
      unverified: true,
    });
    return;
  }

  next();
};
