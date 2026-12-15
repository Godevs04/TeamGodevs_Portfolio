import crypto from 'node:crypto';
import { env } from '../config/env.js';
import { HttpError } from './http-error.js';

function secret(): string {
  const value = env.tokenSigningSecret ?? env.adminSessionSecret;
  if (!value) {
    throw new HttpError(503, 'TOKEN_SIGNING_SECRET (or ADMIN_SESSION_SECRET) is not configured.');
  }
  return value;
}

function sign(payload: string): string {
  return crypto.createHmac('sha256', secret()).update(payload).digest('base64url');
}

export function createSignedToken(data: Record<string, string | number>, ttlSeconds: number): string {
  const body = Buffer.from(
    JSON.stringify({ ...data, exp: Math.floor(Date.now() / 1000) + ttlSeconds }),
    'utf8'
  ).toString('base64url');
  return `${body}.${sign(body)}`;
}

export function verifySignedToken<T extends Record<string, unknown>>(token: string): T {
  const [body, signature] = token.split('.');
  if (!body || !signature) {
    throw new HttpError(401, 'Invalid token.');
  }

  const expected = sign(body);
  const a = Buffer.from(signature);
  const b = Buffer.from(expected);
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) {
    throw new HttpError(401, 'Invalid token.');
  }

  let parsed: T & { exp?: number };
  try {
    parsed = JSON.parse(Buffer.from(body, 'base64url').toString('utf8')) as T & { exp?: number };
  } catch {
    throw new HttpError(401, 'Invalid token.');
  }

  if (typeof parsed.exp !== 'number' || parsed.exp < Math.floor(Date.now() / 1000)) {
    throw new HttpError(401, 'Token expired.');
  }

  return parsed;
}

/** Invoice download tokens stay valid for 7 days. */
export function createInvoiceDownloadToken(orderId: string): string {
  return createSignedToken({ purpose: 'invoice', orderId }, 7 * 24 * 60 * 60);
}

export function verifyInvoiceDownloadToken(token: string): string {
  const data = verifySignedToken<{ purpose?: string; orderId?: string }>(token);
  if (data.purpose !== 'invoice' || typeof data.orderId !== 'string' || !data.orderId) {
    throw new HttpError(401, 'Invalid invoice token.');
  }
  return data.orderId;
}
