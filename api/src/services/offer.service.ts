import { isDatabaseReady } from '../config/db.js';
import {
  DEFAULT_REFERRAL_SEEDS,
  normalizeReferralCode,
  seedToApplied,
  type AppliedReferral,
} from '../constants/referrals.js';
import { ReferralOffer } from '../models/ReferralOffer.js';
import { HttpError } from '../utils/http-error.js';
import type {
  PatchReferralAdminInput,
  UpsertReferralAdminInput,
} from '../validators/referral-admin.schema.js';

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

export type AdminReferral = {
  code: string;
  label: string;
  discount_inr: number;
  headline: string | null;
  limit: number | null;
  used: number;
  remaining: number | null;
  public: boolean;
  active: boolean;
  available: boolean;
  created_at: Date | null;
  updated_at: Date | null;
};

type CatalogEntry = {
  code: string;
  discountInr: number;
  label: string;
  limit: number | null;
  used: number;
  headline: string | null;
  public: boolean;
  active: boolean;
};

let cache: Map<string, CatalogEntry> | null = null;
let cacheLoadedAt = 0;
const CACHE_TTL_MS = 15_000;

function toApplied(entry: CatalogEntry): AppliedReferral {
  return {
    code: entry.code,
    discountInr: entry.discountInr,
    discountPaise: entry.discountInr * 100,
    label: entry.label,
    limit: entry.limit,
    headline: entry.headline,
  };
}

function toAdmin(entry: CatalogEntry, createdAt: Date | null = null, updatedAt: Date | null = null): AdminReferral {
  const remaining = entry.limit == null ? null : Math.max(0, entry.limit - entry.used);
  return {
    code: entry.code,
    label: entry.label,
    discount_inr: entry.discountInr,
    headline: entry.headline,
    limit: entry.limit,
    used: entry.used,
    remaining,
    public: entry.public,
    active: entry.active,
    available: entry.active && (entry.limit == null || (remaining ?? 0) > 0),
    created_at: createdAt,
    updated_at: updatedAt,
  };
}

async function seedDefaults(): Promise<void> {
  if (!isDatabaseReady()) return;

  for (const seed of DEFAULT_REFERRAL_SEEDS) {
    const code = normalizeReferralCode(seed.code);
    await ReferralOffer.updateOne(
      { code },
      {
        $setOnInsert: {
          code,
          used: 0,
          discountInr: seed.discountInr,
          label: seed.label,
          limit: seed.limit ?? null,
          headline: seed.headline ?? null,
          public: seed.public ?? false,
          active: seed.active ?? true,
        },
      },
      { upsert: true }
    );

    // Legacy rows may only have code/limit/used — fill definition once without clobbering admin edits.
    await ReferralOffer.updateOne(
      {
        code,
        $or: [{ discountInr: { $exists: false } }, { discountInr: null }, { label: { $exists: false } }, { label: null }],
      },
      {
        $set: {
          discountInr: seed.discountInr,
          label: seed.label,
          limit: seed.limit ?? null,
          headline: seed.headline ?? null,
          public: seed.public ?? false,
          active: seed.active ?? true,
        },
      }
    );

    // Keep seed `public: false` in sync so checkout banners stay off until re-enabled in admin.
    if (!(seed.public ?? false)) {
      await ReferralOffer.updateOne({ code }, { $set: { public: false } });
    }
  }
}

export async function refreshReferralCache(force = false): Promise<void> {
  if (!force && cache && Date.now() - cacheLoadedAt < CACHE_TTL_MS) return;

  if (!isDatabaseReady()) {
    cache = new Map(
      DEFAULT_REFERRAL_SEEDS.map((seed) => {
        const applied = seedToApplied(seed);
        return [
          applied.code,
          {
            code: applied.code,
            discountInr: applied.discountInr,
            label: applied.label,
            limit: applied.limit,
            used: 0,
            headline: applied.headline,
            public: seed.public ?? false,
            active: seed.active ?? true,
          } satisfies CatalogEntry,
        ];
      })
    );
    cacheLoadedAt = Date.now();
    return;
  }

  await seedDefaults();
  const docs = await ReferralOffer.find().lean();
  cache = new Map();
  for (const doc of docs) {
    const code = normalizeReferralCode(doc.code);
    // Skip broken legacy rows until an admin saves a proper definition.
    if (typeof doc.discountInr !== 'number' || !doc.label) continue;
    cache.set(code, {
      code,
      discountInr: doc.discountInr,
      label: doc.label,
      limit: doc.limit ?? null,
      used: doc.used ?? 0,
      headline: doc.headline ?? null,
      public: Boolean(doc.public),
      active: doc.active !== false,
    });
  }
  cacheLoadedAt = Date.now();
}

async function ensureCache(): Promise<Map<string, CatalogEntry>> {
  await refreshReferralCache();
  return cache ?? new Map();
}

/** Resolves an active referral definition (DB-backed, seeded from defaults). */
export async function resolveReferral(raw: string | undefined | null): Promise<AppliedReferral | null> {
  const code = normalizeReferralCode(raw);
  if (!code) return null;
  const catalog = await ensureCache();
  const entry = catalog.get(code);
  if (!entry || !entry.active) return null;
  return toApplied(entry);
}

export async function getOfferAvailability(code: string): Promise<OfferAvailability | null> {
  const referral = await resolveReferral(code);
  if (!referral?.limit) return null;

  const catalog = await ensureCache();
  const entry = catalog.get(referral.code);
  const used = Math.min(entry?.used ?? 0, referral.limit);
  const remaining = Math.max(0, referral.limit - used);

  return {
    code: referral.code,
    label: referral.label,
    discount_inr: referral.discountInr,
    headline: referral.headline,
    limit: referral.limit,
    used,
    remaining,
    available: remaining > 0 && (entry?.active ?? true),
  };
}

export async function getPublicOfferStatuses(): Promise<OfferAvailability[]> {
  const catalog = await ensureCache();
  const statuses: OfferAvailability[] = [];
  for (const entry of catalog.values()) {
    if (!entry.public || !entry.active || entry.limit == null) continue;
    const used = Math.min(entry.used, entry.limit);
    const remaining = Math.max(0, entry.limit - used);
    statuses.push({
      code: entry.code,
      label: entry.label,
      discount_inr: entry.discountInr,
      headline: entry.headline,
      limit: entry.limit,
      used,
      remaining,
      available: remaining > 0,
    });
  }
  return statuses;
}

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

export async function claimReferralSlot(referral: AppliedReferral): Promise<void> {
  if (!referral.limit) return;

  if (!isDatabaseReady()) {
    throw new HttpError(503, 'Limited offers need the database. Please try again in a moment.');
  }

  const claimed = await ReferralOffer.findOneAndUpdate(
    { code: referral.code, active: { $ne: false }, used: { $lt: referral.limit } },
    { $inc: { used: 1 } },
    { returnDocument: 'after' }
  );

  if (!claimed) {
    throw new HttpError(
      400,
      `The ${referral.code} offer was limited to the first ${referral.limit} students and is now fully claimed.`
    );
  }

  await refreshReferralCache(true);
}

export async function releaseReferralSlot(code: string | null | undefined): Promise<void> {
  const referral = await resolveReferral(code);
  if (!referral?.limit || !isDatabaseReady()) return;

  await ReferralOffer.updateOne({ code: referral.code, used: { $gt: 0 } }, { $inc: { used: -1 } });
  await refreshReferralCache(true);
}

export async function listReferralsAdmin(): Promise<AdminReferral[]> {
  if (!isDatabaseReady()) {
    throw new HttpError(503, 'Referral management needs the database.');
  }
  await seedDefaults();
  const docs = await ReferralOffer.find().sort({ updatedAt: -1 }).lean();
  return docs
    .filter((doc) => typeof doc.discountInr === 'number' && doc.label)
    .map((doc) =>
      toAdmin(
        {
          code: normalizeReferralCode(doc.code),
          discountInr: doc.discountInr,
          label: doc.label,
          limit: doc.limit ?? null,
          used: doc.used ?? 0,
          headline: doc.headline ?? null,
          public: Boolean(doc.public),
          active: doc.active !== false,
        },
        (doc as { createdAt?: Date }).createdAt ?? null,
        (doc as { updatedAt?: Date }).updatedAt ?? null
      )
    );
}

export async function createReferralAdmin(input: UpsertReferralAdminInput): Promise<AdminReferral> {
  if (!isDatabaseReady()) {
    throw new HttpError(503, 'Referral management needs the database.');
  }

  const code = normalizeReferralCode(input.code);
  const existing = await ReferralOffer.findOne({ code }).lean();
  if (existing) {
    throw new HttpError(409, `Referral code ${code} already exists.`);
  }

  const doc = await ReferralOffer.create({
    code,
    discountInr: input.discountInr,
    label: input.label,
    limit: input.limit ?? null,
    headline: input.headline ?? null,
    public: input.public ?? false,
    active: input.active ?? true,
    used: 0,
  });

  await refreshReferralCache(true);
  return toAdmin(
    {
      code: doc.code,
      discountInr: doc.discountInr,
      label: doc.label,
      limit: doc.limit ?? null,
      used: doc.used,
      headline: doc.headline ?? null,
      public: Boolean(doc.public),
      active: doc.active !== false,
    },
    doc.get('createdAt') ?? null,
    doc.get('updatedAt') ?? null
  );
}

export async function updateReferralAdmin(codeRaw: string, input: PatchReferralAdminInput): Promise<AdminReferral> {
  if (!isDatabaseReady()) {
    throw new HttpError(503, 'Referral management needs the database.');
  }

  const code = normalizeReferralCode(codeRaw);
  const updates: Record<string, unknown> = {};
  if (input.discountInr !== undefined) updates.discountInr = input.discountInr;
  if (input.label !== undefined) updates.label = input.label;
  if (input.limit !== undefined) updates.limit = input.limit;
  if (input.headline !== undefined) updates.headline = input.headline;
  if (input.public !== undefined) updates.public = input.public;
  if (input.active !== undefined) updates.active = input.active;
  if (input.used !== undefined) updates.used = input.used;

  const doc = await ReferralOffer.findOneAndUpdate({ code }, { $set: updates }, { returnDocument: 'after' });
  if (!doc) throw new HttpError(404, 'Referral code not found.');

  // Keep used within limit when a limit is set.
  if (doc.limit != null && doc.used > doc.limit) {
    doc.used = doc.limit;
    await doc.save();
  }

  await refreshReferralCache(true);
  return toAdmin(
    {
      code: doc.code,
      discountInr: doc.discountInr,
      label: doc.label,
      limit: doc.limit ?? null,
      used: doc.used,
      headline: doc.headline ?? null,
      public: Boolean(doc.public),
      active: doc.active !== false,
    },
    doc.get('createdAt') ?? null,
    doc.get('updatedAt') ?? null
  );
}

export async function deleteReferralAdmin(codeRaw: string): Promise<void> {
  if (!isDatabaseReady()) {
    throw new HttpError(503, 'Referral management needs the database.');
  }
  const code = normalizeReferralCode(codeRaw);
  const result = await ReferralOffer.deleteOne({ code });
  if (result.deletedCount === 0) throw new HttpError(404, 'Referral code not found.');
  await refreshReferralCache(true);
}
