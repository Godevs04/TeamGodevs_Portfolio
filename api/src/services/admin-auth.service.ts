import crypto from 'node:crypto';
import { env } from '../config/env.js';
import { createSignedToken, verifySignedToken } from '../utils/signed-token.js';
import { HttpError } from '../utils/http-error.js';

export const ADMIN_COOKIE = 'tg_admin_session';
/** 12 hours — shared studio password; keep sessions short. */
const SESSION_TTL_SECONDS = 12 * 60 * 60;

export function isAdminConfigured(): boolean {
  return Boolean(env.adminPassword && env.adminSessionSecret);
}

function timingSafeEqualString(a: string, b: string): boolean {
  const left = Buffer.from(a);
  const right = Buffer.from(b);
  if (left.length !== right.length) {
    crypto.timingSafeEqual(left, left);
    return false;
  }
  return crypto.timingSafeEqual(left, right);
}

export function assertAdminPassword(password: string): void {
  if (!isAdminConfigured()) {
    throw new HttpError(503, 'Admin access is not configured yet.');
  }
  if (!timingSafeEqualString(password, env.adminPassword as string)) {
    throw new HttpError(401, 'Incorrect password.');
  }
}

export function createAdminSessionToken(): string {
  if (!env.adminSessionSecret) {
    throw new HttpError(503, 'Admin access is not configured yet.');
  }
  return createSignedToken({ role: 'admin' }, SESSION_TTL_SECONDS);
}

export function verifyAdminSessionToken(token: string | undefined): void {
  if (!token) throw new HttpError(401, 'Sign in required.');
  const data = verifySignedToken<{ role?: string }>(token);
  if (data.role !== 'admin') throw new HttpError(401, 'Sign in required.');
}

export function adminCookieOptions(maxAgeMs = SESSION_TTL_SECONDS * 1000) {
  return {
    httpOnly: true,
    secure: env.isProduction,
    sameSite: 'lax' as const,
    path: '/',
    maxAge: maxAgeMs,
  };
}

/** Must mirror set-cookie flags or browsers keep the session cookie. */
export function adminCookieClearOptions() {
  return {
    httpOnly: true,
    secure: env.isProduction,
    sameSite: 'lax' as const,
    path: '/',
  };
}

export function parseCookies(header: string | undefined): Record<string, string> {
  if (!header) return {};
  return Object.fromEntries(
    header
      .split(';')
      .map((part) => part.trim())
      .filter(Boolean)
      .map((part) => {
        const i = part.indexOf('=');
        if (i < 0) return [part, ''];
        return [decodeURIComponent(part.slice(0, i)), decodeURIComponent(part.slice(i + 1))];
      })
  );
}
