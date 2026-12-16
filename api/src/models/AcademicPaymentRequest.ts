import { Schema, model, type InferSchemaType, Types } from 'mongoose';

export const ACADEMIC_PAYMENT_REQUEST_STATUSES = ['open', 'paid', 'cancelled'] as const;
export type AcademicPaymentRequestStatus = (typeof ACADEMIC_PAYMENT_REQUEST_STATUSES)[number];

const academicPaymentRequestSchema = new Schema(
  {
    academicProjectId: {
      type: Schema.Types.ObjectId,
      ref: 'AcademicProject',
      required: true,
      index: true,
    },
    amountInr: { type: Number, required: true, min: 1 },
    /** SHA-256 of the public pay token. The raw token is kept so admin can copy the same link again. */
    tokenHash: { type: String, required: true, unique: true, index: true },
    token: { type: String, required: true },
    status: {
      type: String,
      enum: ACADEMIC_PAYMENT_REQUEST_STATUSES,
      default: 'open',
      index: true,
    },
    orderId: { type: Schema.Types.ObjectId, ref: 'Order', default: null },
    razorpayOrderId: { type: String, default: null },
    paidAt: { type: Date, default: null },
    emailSentAt: { type: Date, default: null },
  },
  { timestamps: true, collection: 'academic_payment_requests' }
);

academicPaymentRequestSchema.index({ academicProjectId: 1, status: 1, createdAt: -1 });

export type AcademicPaymentRequestDoc = InferSchemaType<typeof academicPaymentRequestSchema> & {
  _id: Types.ObjectId;
};

export const AcademicPaymentRequest = model('AcademicPaymentRequest', academicPaymentRequestSchema);
