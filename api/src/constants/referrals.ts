/**
 * Seed catalog for referral codes (bootstrapped into Mongo on first use).
 * Runtime source of truth is the `referral_offers` collection — edit via /admin/offers.
 */

export type AppliedReferral = {
  code: string;
  discountInr: number;
  discountPaise: number;
  label: string;
  limit: number | null;
  headline: string | null;
};

export type ReferralSeed = {
  code: string;
  discountInr: number;
  label: string;
  limit?: number | null;
  headline?: string | null;
  public?: boolean;
  active?: boolean;
};

export const DEFAULT_REFERRAL_SEEDS: ReferralSeed[] = [
  { code: 'GODEVS299', discountInr: 299, label: 'GoDevs welcome offer', active: true },
  { code: 'TEAMGO399', discountInr: 399, label: 'TeamGoDevs partner code', active: true },
  { code: 'GOBUILD449', discountInr: 449, label: 'Build with GoDevs', active: true },
  { code: 'GOCODE349', discountInr: 349, label: 'GoDevs campus code', active: true },
  { code: 'GOSTUDY499', discountInr: 499, label: 'GoDevs student special', active: true },
  {
    code: 'GODEVSERODEARTS',
    discountInr: 500,
    label: 'Erode Arts × GoDevs — ₹500 off',
    limit: 5,
    headline: 'First 5 students only',
    /** Hidden on checkout until shared privately — apply via referral field only. */
    public: false,
    active: true,
  },
];

export function normalizeReferralCode(raw: string | undefined | null): string {
  return (raw ?? '').trim().toUpperCase().replace(/\s+/g, '');
}

export function seedToApplied(seed: ReferralSeed): AppliedReferral {
  return {
    code: normalizeReferralCode(seed.code),
    discountInr: seed.discountInr,
    discountPaise: seed.discountInr * 100,
    label: seed.label,
    limit: seed.limit ?? null,
    headline: seed.headline ?? null,
  };
}
