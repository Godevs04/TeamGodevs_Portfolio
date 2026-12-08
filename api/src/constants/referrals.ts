/**
 * Instant-discount referral codes for checkout.
 * Amounts are INR (rupees). Keep this list private to the server — never ship it to the web bundle.
 * Codes with `limit` are first-N-orders only; usage is tracked in MongoDB.
 */
export const REFERRAL_CODES = {
  GODEVS299: { discountInr: 299, label: 'GoDevs welcome offer' },
  TEAMGO399: { discountInr: 399, label: 'TeamGoDevs partner code' },
  GOBUILD449: { discountInr: 449, label: 'Build with GoDevs' },
  GOCODE349: { discountInr: 349, label: 'GoDevs campus code' },
  GOSTUDY499: { discountInr: 499, label: 'GoDevs student special' },
  /** First 5 paid checkout attempts only — ₹500 off (Erode Arts collab). */
  GODEVSERODEARTS: {
    discountInr: 500,
    label: 'Erode Arts × GoDevs — ₹500 off',
    limit: 5,
    headline: 'First 5 students only',
    public: true,
  },
} as const;

export type ReferralCode = keyof typeof REFERRAL_CODES;

export type ReferralDefinition = (typeof REFERRAL_CODES)[ReferralCode];

export type AppliedReferral = {
  code: ReferralCode;
  discountInr: number;
  discountPaise: number;
  label: string;
  limit: number | null;
  headline: string | null;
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

  const limited = 'limit' in entry ? entry.limit : null;
  const headline = 'headline' in entry ? entry.headline : null;

  return {
    code: code as ReferralCode,
    discountInr: entry.discountInr,
    discountPaise: entry.discountInr * 100,
    label: entry.label,
    limit: limited ?? null,
    headline: headline ?? null,
  };
}

/** Public launch offers shown on the payment page (code is intentional for campaign share). */
export function listPublicOffers() {
  return (Object.entries(REFERRAL_CODES) as [ReferralCode, ReferralDefinition][])
    .filter(([, def]) => 'public' in def && def.public)
    .map(([code, def]) => ({
      code,
      discountInr: def.discountInr,
      label: def.label,
      limit: 'limit' in def ? def.limit : null,
      headline: 'headline' in def ? def.headline : null,
    }));
}
