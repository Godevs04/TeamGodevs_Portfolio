/**
 * Instant-discount referral codes for checkout.
 * Amounts are INR (rupees). Keep this list private to the server — never ship it to the web bundle.
 * Tell us when you need more codes; we can extend this list without a frontend change.
 */
export const REFERRAL_CODES = {
  GODEVS299: { discountInr: 299, label: 'GoDevs welcome offer' },
  TEAMGO399: { discountInr: 399, label: 'TeamGoDevs partner code' },
  GOBUILD449: { discountInr: 449, label: 'Build with GoDevs' },
  GOCODE349: { discountInr: 349, label: 'GoDevs campus code' },
  GOSTUDY499: { discountInr: 499, label: 'GoDevs student special' },
} as const;

export type ReferralCode = keyof typeof REFERRAL_CODES;

export type AppliedReferral = {
  code: ReferralCode;
  discountInr: number;
  discountPaise: number;
  label: string;
};

export function normalizeReferralCode(raw: string | undefined | null): string {
  return (raw ?? '').trim().toUpperCase().replace(/\s+/g, '');
}

export function resolveReferral(raw: string | undefined | null): AppliedReferral | null {
  const code = normalizeReferralCode(raw);
  if (!code) return null;

  const entry = Object.hasOwn(REFERRAL_CODES, code)
    ? REFERRAL_CODES[code as ReferralCode]
    : undefined;
  if (!entry) return null;

  return {
    code: code as ReferralCode,
    discountInr: entry.discountInr,
    discountPaise: entry.discountInr * 100,
    label: entry.label,
  };
}
