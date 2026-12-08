import { Schema, model, type InferSchemaType } from 'mongoose';

const referralOfferSchema = new Schema(
  {
    code: { type: String, required: true, unique: true, uppercase: true },
    limit: { type: Number, required: true, min: 1 },
    /** Slots claimed at order creation (released if payment fails). */
    used: { type: Number, required: true, default: 0, min: 0 },
  },
  { timestamps: true, collection: 'referral_offers' }
);

export type ReferralOfferDoc = InferSchemaType<typeof referralOfferSchema>;

export const ReferralOffer = model('ReferralOffer', referralOfferSchema);
