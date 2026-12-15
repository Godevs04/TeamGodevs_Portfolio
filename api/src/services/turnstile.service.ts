import { env } from '../config/env.js';
import { HttpError } from '../utils/http-error.js';

type SiteverifyResult = {
  success?: boolean;
  action?: string;
  hostname?: string;
  'error-codes'?: string[];
};

export function isTurnstileConfigured(): boolean {
  return Boolean(env.turnstileSecret && env.turnstileHostnames.length > 0);
}

/**
 * Verify a Cloudflare Turnstile token. Fail closed on network / shape errors.
 * When Turnstile is not configured, no-ops outside production; production requires config.
 */
export async function assertTurnstileToken(params: {
  token: unknown;
  expectedAction: string;
  remoteIp?: string | null;
}): Promise<void> {
  if (!isTurnstileConfigured()) {
    if (env.isProduction) {
      throw new HttpError(503, 'Bot protection is not configured. Please try again later.');
    }
    return;
  }

  const token = typeof params.token === 'string' ? params.token.trim() : '';
  if (!token || token.length > 2048) {
    throw new HttpError(403, 'Please complete the security check and try again.');
  }

  const expectedHostnames = new Set(env.turnstileHostnames);
  let result: SiteverifyResult;
  try {
    const response = await fetch('https://challenges.cloudflare.com/turnstile/v0/siteverify', {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      signal: AbortSignal.timeout(10_000),
      body: new URLSearchParams({
        secret: env.turnstileSecret as string,
        response: token,
        ...(params.remoteIp ? { remoteip: params.remoteIp } : {}),
      }),
    });
    if (!response.ok) {
      throw new Error(`siteverify ${response.status}`);
    }
    result = (await response.json()) as SiteverifyResult;
  } catch (error) {
    console.error('Turnstile siteverify failed:', error);
    throw new HttpError(403, 'Security check failed. Please refresh and try again.');
  }

  if (
    !result.success ||
    result.action !== params.expectedAction ||
    !result.hostname ||
    !expectedHostnames.has(result.hostname)
  ) {
    console.warn('Turnstile rejected', {
      success: result.success,
      action: result.action,
      hostname: result.hostname,
      errors: result['error-codes'],
    });
    throw new HttpError(403, 'Security check failed. Please refresh and try again.');
  }
}
