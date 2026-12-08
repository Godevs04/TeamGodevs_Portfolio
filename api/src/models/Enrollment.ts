import { Schema, model, type InferSchemaType, Types } from 'mongoose';

export const ENROLLMENT_STATUSES = [
  'intake_submitted',
  'awaiting_payment',
  'paid',
  'in_delivery',
  'delivered',
  'cancelled',
] as const;
export type EnrollmentStatus = (typeof ENROLLMENT_STATUSES)[number];

export const PROJECT_LEVELS = ['mini', 'final'] as const;
export type ProjectLevel = (typeof PROJECT_LEVELS)[number];

export const DELIVERABLE_OPTIONS = [
  'abstract',
  'documentation',
  'source',
  'ppt',
  'viva_support',
  'setup_help',
] as const;

const enrollmentSchema = new Schema(
  {
    checkoutKey: { type: String, required: true, unique: true, index: true },
    status: {
      type: String,
      enum: ENROLLMENT_STATUSES,
      default: 'intake_submitted',
      index: true,
    },
    student: {
      name: { type: String, required: true },
      email: { type: String, required: true, lowercase: true, index: true },
      phone: { type: String, required: true },
      college: { type: String, required: true },
      course: { type: String, default: null },
      yearOrSemester: { type: String, default: null },
      rollNumber: { type: String, default: null },
    },
    project: {
      id: { type: String, required: true, index: true },
      name: { type: String, required: true },
      code: { type: String, default: null },
      tier: { type: Number, default: null },
      level: { type: String, enum: PROJECT_LEVELS, default: null },
    },
    teamSize: { type: Number, default: 1, min: 1, max: 10 },
    deadline: { type: String, default: null },
    deliverables: { type: [String], default: [] },
    customizations: { type: String, default: null },
    notes: { type: String, default: null },
    internalNotes: { type: String, default: null },

    orderId: { type: Schema.Types.ObjectId, ref: 'Order', default: null },
    razorpayOrderId: { type: String, default: null, index: true },
    amountPaise: { type: Number, default: null },
    receipt: { type: String, default: null },
    paidAt: { type: Date, default: null },

    ipAddress: { type: String, default: null },
    userAgent: { type: String, default: null },
  },
  { timestamps: true, collection: 'enrollments' }
);

enrollmentSchema.index({ 'student.email': 1, 'student.phone': 1, createdAt: -1 });
enrollmentSchema.index({ status: 1, createdAt: -1 });

export type EnrollmentDoc = InferSchemaType<typeof enrollmentSchema> & {
  _id: Types.ObjectId;
};

export const Enrollment = model('Enrollment', enrollmentSchema);
