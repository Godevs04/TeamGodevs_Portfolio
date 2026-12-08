import { z } from 'zod';

export const upsertReferralAdminSchema = z.object({
  code: z
    .string()
    .trim()
    .min(3, 'Code must be at least 3 characters')
    .max(40)
    .transform((value) => value.toUpperCase().replace(/\s+/g, '')),
  discountInr: z.coerce.number().int().min(1).max(100_000),
  label: z.string().trim().min(1).max(200),
  limit: z.coerce.number().int().min(1).max(100_000).nullable().optional(),
  headline: z.string().trim().max(200).nullable().optional(),
  public: z.boolean().optional(),
  active: z.boolean().optional(),
});

export type UpsertReferralAdminInput = z.infer<typeof upsertReferralAdminSchema>;

export const patchReferralAdminSchema = z.object({
  discountInr: z.coerce.number().int().min(1).max(100_000).optional(),
  label: z.string().trim().min(1).max(200).optional(),
  limit: z.coerce.number().int().min(1).max(100_000).nullable().optional(),
  headline: z.string().trim().max(200).nullable().optional(),
  public: z.boolean().optional(),
  active: z.boolean().optional(),
  used: z.coerce.number().int().min(0).max(100_000).optional(),
});

export type PatchReferralAdminInput = z.infer<typeof patchReferralAdminSchema>;
