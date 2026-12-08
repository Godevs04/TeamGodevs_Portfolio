import { Schema, model, type InferSchemaType } from 'mongoose';

const referralOfferSchema = new Schema(
  {
    code: { type: String, required: true, unique: true, uppercase: true, trim: true },
    discountInr: { type: Number, required: true, min: 1 },
    label: { type: String, required: true, trim: true },
    /** null / missing = unlimited uses. */
    limit: { type: Number, default: null, min: 1 },
    /** Slots claimed at order creation (released if payment fails). */
    used: { type: Number, required: true, default: 0, min: 0 },
    headline: { type: String, default: null },
    /** Shown on the public payment page as a launch campaign. */
    public: { type: Boolean, default: false },
    /** When false, code cannot be applied at checkout. */
    active: { type: Boolean, default: true, index: true },
  },
  { timestamps: true, collection: 'referral_offers' }
);

export type ReferralOfferDoc = InferSchemaType<typeof referralOfferSchema>;

export const ReferralOffer = model('ReferralOffer', referralOfferSchema);
