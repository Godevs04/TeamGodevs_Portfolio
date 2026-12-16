import { z } from 'zod';

export const adminBulkIdsSchema = z.object({
  ids: z
    .array(z.string().trim().min(1).max(40))
    .min(1, 'Select at least one record to delete.')
    .max(200, 'Delete at most 200 records at a time.'),
});

export type AdminBulkIdsInput = z.infer<typeof adminBulkIdsSchema>;

export const adminBulkCodesSchema = z.object({
  codes: z
    .array(z.string().trim().min(1).max(40))
    .min(1, 'Select at least one referral code to delete.')
    .max(200, 'Delete at most 200 referral codes at a time.'),
});

export type AdminBulkCodesInput = z.infer<typeof adminBulkCodesSchema>;
