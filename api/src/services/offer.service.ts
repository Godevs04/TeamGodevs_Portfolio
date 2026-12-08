import { isDatabaseReady } from '../config/db.js';
import { listPublicOffers, resolveReferral, type AppliedReferral } from '../constants/referrals.js';
import { ReferralOffer } from '../models/ReferralOffer.js';
import { HttpError } from '../utils/http-error.js';

export type OfferAvailability = {
  code: string;
  label: string;
  discount_inr: number;
  headline: string | null;
  limit: number;
  used: number;
  remaining: number;
  available: boolean;
};

async function ensureOffer(code: string, limit: number) {
  await ReferralOffer.updateOne(
    { code },
    { $setOnInsert: { code, limit, used: 0 } },
    { upsert: true }
  );
}

export async function getOfferAvailability(code: string): Promise<OfferAvailability | null> {
  const referral = resolveReferral(code);
  if (!referral?.limit) return null;

  if (!isDatabaseReady()) {
    return {
      code: referral.code,
      label: referral.label,
      discount_inr: referral.discountInr,
      headline: referral.headline,
      limit: referral.limit,
      used: 0,
      remaining: referral.limit,
      available: true,
    };
  }

  await ensureOffer(referral.code, referral.limit);
  const doc = await ReferralOffer.findOne({ code: referral.code }).lean();
  const used = Math.min(doc?.used ?? 0, referral.limit);
  const remaining = Math.max(0, referral.limit - used);

  return {
    code: referral.code,
    label: referral.label,
    discount_inr: referral.discountInr,
    headline: referral.headline,
    limit: referral.limit,
    used,
    remaining,
    available: remaining > 0,
  };
}

export async function getPublicOfferStatuses(): Promise<OfferAvailability[]> {
  const offers = listPublicOffers();
  const statuses: OfferAvailability[] = [];
  for (const offer of offers) {
    if (!offer.limit) continue;
    const status = await getOfferAvailability(offer.code);
    if (status) statuses.push(status);
  }
  return statuses;
}

/** Throws if a limited code is sold out. No-op for unlimited codes. */
export async function assertReferralAvailable(referral: AppliedReferral): Promise<void> {
  if (!referral.limit) return;

  const status = await getOfferAvailability(referral.code);
  if (!status?.available) {
    throw new HttpError(
      400,
      `The ${referral.code} offer was limited to the first ${referral.limit} students and is now fully claimed.`
    );
  }
}

/**
 * Atomically reserves one slot for a limited offer.
 * Must be called before creating the Razorpay order; call releaseReferralSlot if creation fails.
 */
export async function claimReferralSlot(referral: AppliedReferral): Promise<void> {
  if (!referral.limit) return;

  if (!isDatabaseReady()) {
    throw new HttpError(503, 'Limited offers need the database. Please try again in a moment.');
  }

  await ensureOffer(referral.code, referral.limit);

  const claimed = await ReferralOffer.findOneAndUpdate(
    { code: referral.code, used: { $lt: referral.limit } },
    { $inc: { used: 1 } },
    { returnDocument: 'after' }
  );

  if (!claimed) {
    throw new HttpError(
      400,
      `The ${referral.code} offer was limited to the first ${referral.limit} students and is now fully claimed.`
    );
  }
}

/** Returns a slot when checkout fails so abandoned attempts do not burn the first-5 quota. */
export async function releaseReferralSlot(code: string | null | undefined): Promise<void> {
  const referral = resolveReferral(code);
  if (!referral?.limit || !isDatabaseReady()) return;

  await ReferralOffer.updateOne({ code: referral.code, used: { $gt: 0 } }, { $inc: { used: -1 } });
}
