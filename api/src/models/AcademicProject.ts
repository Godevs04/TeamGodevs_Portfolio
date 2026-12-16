import { Schema, model, type InferSchemaType, Types } from 'mongoose';

export const ACADEMIC_PROJECT_STATUSES = [
  'awaiting_advance',
  'new',
  'topic_locked',
  'in_progress',
  'first_review',
  'second_review',
  'viva',
  'closed',
  'on_hold',
  'cancelled',
] as const;

export type AcademicProjectStatus = (typeof ACADEMIC_PROJECT_STATUSES)[number];

const abstractFileSchema = new Schema(
  {
    filename: { type: String, required: true },
    contentType: { type: String, required: true },
    size: { type: Number, required: true },
    /** Object storage key (Cloudinary public_id / local path). Prefer over legacy `data`. */
    storageKey: { type: String, default: null },
    storageProvider: {
      type: String,
      enum: ['cloudinary', 'local', 'mongo', 'r2'],
      default: null,
    },
    /** Cloudinary secure URL (when storageProvider is cloudinary). */
    storageUrl: { type: String, default: null },
    /** Legacy Mongo BSON buffer — kept for older rows only; new uploads leave this null. */
    data: { type: Buffer, default: null },
  },
  { _id: false }
);

const academicProjectSchema = new Schema(
  {
    status: {
      type: String,
      enum: ACADEMIC_PROJECT_STATUSES,
      default: 'awaiting_advance',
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
    internalNotes: { type: String, default: null, maxlength: 4000 },
    payment: {
      amountAgreedInr: { type: Number, default: 2500, min: 0 },
      advanceAgreedInr: { type: Number, default: 1000, min: 0 },
      amountReceivedInr: { type: Number, default: 0, min: 0 },
      paymentNotes: { type: String, default: null, maxlength: 1000 },
    },
    abstractFile: { type: abstractFileSchema, default: null },
    source: { type: String, default: 'college_intake' },
    enrollmentId: { type: Schema.Types.ObjectId, ref: 'Enrollment', default: null },
    orderId: { type: Schema.Types.ObjectId, ref: 'Order', default: null },
    razorpayOrderId: { type: String, default: null },
    receipt: { type: String, default: null },
    advancePaidAt: { type: Date, default: null },
    /** Legacy flag from the earlier paid-in-full email. Payment receipts no longer send that second email. */
    consolidatedInvoiceSentAt: { type: Date, default: null },
    ipAddress: { type: String, default: null },
    userAgent: { type: String, default: null },
  },
  { timestamps: true, collection: 'academic_projects' }
);

academicProjectSchema.index({ 'student.email': 1, createdAt: -1 });
academicProjectSchema.index({ 'student.phone': 1, createdAt: -1 });
academicProjectSchema.index({ 'student.registerNumber': 1 });
academicProjectSchema.index({ 'milestones.firstReviewAt': 1 });
academicProjectSchema.index({ 'milestones.secondReviewAt': 1 });
academicProjectSchema.index({ 'milestones.vivaAt': 1 });
academicProjectSchema.index({ status: 1, createdAt: -1 });

export type AcademicProjectDoc = InferSchemaType<typeof academicProjectSchema> & {
  _id: Types.ObjectId;
};

export const AcademicProject = model('AcademicProject', academicProjectSchema);
