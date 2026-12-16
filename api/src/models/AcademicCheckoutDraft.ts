import { Schema, model, type InferSchemaType, Types } from 'mongoose';

const abstractFileSchema = new Schema(
  {
    filename: { type: String, required: true },
    contentType: { type: String, required: true },
    size: { type: Number, required: true },
    storageKey: { type: String, default: null },
    storageProvider: {
      type: String,
      enum: ['cloudinary', 'local', 'mongo', 'r2'],
      default: null,
    },
    storageUrl: { type: String, default: null },
    data: { type: Buffer, default: null },
  },
  { _id: false }
);

/**
 * Pending college intake held until the advance is captured.
 * The academic project row is created only after payment succeeds.
 */
const academicCheckoutDraftSchema = new Schema(
  {
    status: {
      type: String,
      enum: ['pending', 'fulfilling', 'paid'],
      default: 'pending',
      index: true,
    },
    checkoutKey: { type: String, required: true, unique: true, index: true },
    student: {
      name: { type: String, required: true, trim: true, maxlength: 120 },
      phone: { type: String, required: true, trim: true },
      email: { type: String, required: true, lowercase: true, trim: true, maxlength: 254 },
      registerNumber: { type: String, required: true, trim: true, maxlength: 80 },
      college: { type: String, required: true, trim: true, maxlength: 200 },
      course: { type: String, default: null, maxlength: 120 },
      yearOrSemester: { type: String, default: null, maxlength: 60 },
    },
    project: {
      title: { type: String, required: true, trim: true, maxlength: 240 },
      guideName: { type: String, required: true, trim: true, maxlength: 120 },
      techStack: { type: String, default: null, maxlength: 300 },
      topicFinalized: { type: Boolean, default: false },
      techFinalized: { type: Boolean, default: false },
      guideAuthorized: { type: Boolean, default: false },
    },
    milestones: {
      firstReviewAt: { type: Date, default: null },
      secondReviewAt: { type: Date, default: null },
      vivaAt: { type: Date, default: null },
    },
    notes: { type: String, default: null, maxlength: 2000 },
    payment: {
      amountAgreedInr: { type: Number, default: 2500, min: 0 },
      advanceAgreedInr: { type: Number, default: 1000, min: 0 },
    },
    abstractFile: { type: abstractFileSchema, default: null },
    academicProjectId: { type: Schema.Types.ObjectId, ref: 'AcademicProject', default: null },
    orderId: { type: Schema.Types.ObjectId, ref: 'Order', default: null },
    razorpayOrderId: { type: String, default: null },
    receipt: { type: String, default: null },
    expiresAt: { type: Date, required: true },
    ipAddress: { type: String, default: null },
    userAgent: { type: String, default: null },
  },
  { timestamps: true, collection: 'academic_checkout_drafts' }
);

academicCheckoutDraftSchema.index({ 'student.email': 1, 'student.registerNumber': 1, createdAt: -1 });
academicCheckoutDraftSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 });

export type AcademicCheckoutDraftDoc = InferSchemaType<typeof academicCheckoutDraftSchema> & {
  _id: Types.ObjectId;
};

export const AcademicCheckoutDraft = model('AcademicCheckoutDraft', academicCheckoutDraftSchema);
