import crypto from 'node:crypto';
import { isDatabaseReady } from '../config/db.js';
import { STUDENT_PROJECT_PRICE_TIERS, findStudentProject } from '../constants/catalog.js';
import { Enrollment, type EnrollmentDoc, type EnrollmentStatus } from '../models/Enrollment.js';
import { HttpError } from '../utils/http-error.js';
import type { VisitorMeta } from '../utils/request-meta.js';
import type {
  CreateEnrollmentInput,
  ResumeEnrollmentInput,
  UpdateEnrollmentAdminInput,
} from '../validators/enrollment.schema.js';

function mintCheckoutKey(): string {
  return `enr_${crypto.randomBytes(18).toString('base64url')}`;
}

function assertDb() {
  if (!isDatabaseReady()) {
    throw new HttpError(503, 'Enrollment is temporarily unavailable. Please try again shortly.');
  }
}

function publicEnrollment(doc: EnrollmentDoc) {
  const student = doc.student!;
  const project = doc.project!;
  const amountPaise =
    doc.amountPaise ??
    (project.tier != null
      ? STUDENT_PROJECT_PRICE_TIERS[project.tier as keyof typeof STUDENT_PROJECT_PRICE_TIERS] * 100
      : null);

  return {
    enrollment_id: String(doc._id),
    checkout_key: doc.checkoutKey,
    status: doc.status,
    student: {
      name: student.name,
      email: student.email,
      phone: student.phone,
      college: student.college,
      course: student.course,
      year_or_semester: student.yearOrSemester,
      roll_number: student.rollNumber,
    },
    project: {
      id: project.id,
      name: project.name,
      code: project.code,
      tier: project.tier,
      level: project.level,
    },
    team_size: doc.teamSize,
    deadline: doc.deadline,
    deliverables: doc.deliverables ?? [],
    customizations: doc.customizations,
    notes: doc.notes,
    amount_paise: amountPaise,
    razorpay_order_id: doc.razorpayOrderId,
    receipt: doc.receipt,
    paid_at: doc.paidAt,
    created_at: (doc as EnrollmentDoc & { createdAt?: Date }).createdAt ?? null,
  };
}

export async function createEnrollment(input: CreateEnrollmentInput, meta: VisitorMeta) {
  assertDb();

  const project = findStudentProject(input.projectId);
  if (!project) {
    throw new HttpError(400, 'Invalid project selected. Please reopen the project and try again.');
  }

  const amountPaise = STUDENT_PROJECT_PRICE_TIERS[project.tier] * 100;
  const doc = await Enrollment.create({
    checkoutKey: mintCheckoutKey(),
    status: 'awaiting_payment',
    student: {
      name: input.student.name,
      email: input.student.email,
      phone: input.student.phone,
      college: input.student.college,
      course: input.student.course ?? null,
      yearOrSemester: input.student.yearOrSemester ?? null,
      rollNumber: input.student.rollNumber ?? null,
    },
    project: {
      id: input.projectId,
      name: project.title,
      code: project.code,
      tier: project.tier,
      level: input.projectLevel ?? null,
    },
    teamSize: input.teamSize,
    deadline: input.deadline ?? null,
    deliverables: input.deliverables,
    customizations: input.customizations ?? null,
    notes: input.notes ?? null,
    amountPaise,
    ipAddress: meta.ipAddress,
    userAgent: meta.userAgent,
  });

  return publicEnrollment(doc.toObject() as EnrollmentDoc);
}

export async function getEnrollmentForCheckout(enrollmentId: string, checkoutKey: string) {
  assertDb();

  const doc = await Enrollment.findById(enrollmentId).lean();
  if (!doc || doc.checkoutKey !== checkoutKey) {
    throw new HttpError(404, 'Enrollment not found.');
  }

  return publicEnrollment(doc as EnrollmentDoc);
}

export async function resumeEnrollment(input: ResumeEnrollmentInput) {
  assertDb();

  const filter: Record<string, unknown> = {
    'student.email': input.email.trim().toLowerCase(),
    'student.phone': input.phone.trim(),
    status: { $in: ['intake_submitted', 'awaiting_payment'] },
  };
  if (input.projectId) filter['project.id'] = input.projectId;

  const doc = await Enrollment.findOne(filter).sort({ createdAt: -1 }).lean();
  if (!doc) {
    throw new HttpError(404, 'No open enrollment found for that email and phone.');
  }

  return publicEnrollment(doc as EnrollmentDoc);
}

export async function requireEnrollmentForPayment(enrollmentId: string, checkoutKey: string) {
  assertDb();
  const doc = await Enrollment.findById(enrollmentId);
  if (!doc || doc.checkoutKey !== checkoutKey) {
    throw new HttpError(404, 'Enrollment not found.');
  }
  if (doc.status === 'paid' || doc.status === 'delivered' || doc.status === 'in_delivery') {
    throw new HttpError(409, 'This enrollment is already paid. Open your invoice from the success page.');
  }
  if (doc.status === 'cancelled') {
    throw new HttpError(400, 'This enrollment was cancelled. Please start a new intake form.');
  }
  return doc;
}

export async function listEnrollmentsAdmin(params: {
  q?: string;
  status?: EnrollmentStatus | 'all';
  limit?: number;
  skip?: number;
}) {
  assertDb();
  const filter: Record<string, unknown> = {};
  if (params.status && params.status !== 'all') filter.status = params.status;
  if (params.q?.trim()) {
    const q = params.q.trim();
    filter.$or = [
      { 'student.name': new RegExp(q, 'i') },
      { 'student.email': new RegExp(q, 'i') },
      { 'student.phone': new RegExp(q, 'i') },
      { 'student.college': new RegExp(q, 'i') },
      { 'project.name': new RegExp(q, 'i') },
      { 'project.code': new RegExp(q, 'i') },
      { receipt: new RegExp(q, 'i') },
    ];
  }

  const limit = Math.min(Math.max(params.limit ?? 50, 1), 200);
  const skip = Math.max(params.skip ?? 0, 0);

  const [items, total] = await Promise.all([
    Enrollment.find(filter).sort({ createdAt: -1 }).skip(skip).limit(limit).lean(),
    Enrollment.countDocuments(filter),
  ]);

  return {
    total,
    items: items.map((doc) => ({
      ...publicEnrollment(doc as EnrollmentDoc),
      internal_notes: doc.internalNotes ?? null,
      order_id: doc.orderId ? String(doc.orderId) : null,
    })),
  };
}

export async function getEnrollmentAdmin(id: string) {
  assertDb();
  const doc = await Enrollment.findById(id).lean();
  if (!doc) throw new HttpError(404, 'Enrollment not found.');
  return {
    ...publicEnrollment(doc as EnrollmentDoc),
    internal_notes: doc.internalNotes ?? null,
    order_id: doc.orderId ? String(doc.orderId) : null,
    ip_address: doc.ipAddress,
  };
}

export async function updateEnrollmentAdmin(id: string, input: UpdateEnrollmentAdminInput) {
  assertDb();
  const updates: Record<string, unknown> = {};
  if (input.status !== undefined) updates.status = input.status;
  if (input.internalNotes !== undefined) updates.internalNotes = input.internalNotes;

  const doc = await Enrollment.findByIdAndUpdate(id, { $set: updates }, { returnDocument: 'after' }).lean();
  if (!doc) throw new HttpError(404, 'Enrollment not found.');
  return {
    ...publicEnrollment(doc as EnrollmentDoc),
    internal_notes: doc.internalNotes ?? null,
    order_id: doc.orderId ? String(doc.orderId) : null,
  };
}

export async function getAdminDashboardStats() {
  assertDb();
  const startOfMonth = new Date();
  startOfMonth.setDate(1);
  startOfMonth.setHours(0, 0, 0, 0);

  const startOfToday = new Date();
  startOfToday.setHours(0, 0, 0, 0);

  const { AcademicProject } = await import('../models/AcademicProject.js');

  const [
    total,
    awaiting,
    paid,
    inDelivery,
    delivered,
    cancelled,
    revenueMtdAgg,
    revenueAllAgg,
    todayCount,
    recent,
    academicTotal,
    academicAwaitingAdvance,
    academicActive,
    academicAdvancesPaise,
  ] = await Promise.all([
    Enrollment.countDocuments(),
    Enrollment.countDocuments({ status: 'awaiting_payment' }),
    Enrollment.countDocuments({ status: 'paid' }),
    Enrollment.countDocuments({ status: 'in_delivery' }),
    Enrollment.countDocuments({ status: 'delivered' }),
    Enrollment.countDocuments({ status: 'cancelled' }),
    Enrollment.aggregate<{ total: number }>([
      { $match: { status: { $in: ['paid', 'in_delivery', 'delivered'] }, paidAt: { $gte: startOfMonth } } },
      { $group: { _id: null, total: { $sum: '$amountPaise' } } },
    ]),
    Enrollment.aggregate<{ total: number }>([
      { $match: { status: { $in: ['paid', 'in_delivery', 'delivered'] } } },
      { $group: { _id: null, total: { $sum: '$amountPaise' } } },
    ]),
    Enrollment.countDocuments({ createdAt: { $gte: startOfToday } }),
    Enrollment.find().sort({ createdAt: -1 }).limit(8).lean(),
    AcademicProject.countDocuments(),
    AcademicProject.countDocuments({ status: 'awaiting_advance' }),
    AcademicProject.countDocuments({
      status: { $in: ['new', 'topic_locked', 'in_progress', 'first_review', 'second_review', 'viva'] },
    }),
    AcademicProject.aggregate<{ total: number }>([
      { $match: { advancePaidAt: { $ne: null } } },
      {
        $group: {
          _id: null,
          total: {
            $sum: {
              $multiply: [{ $ifNull: ['$payment.amountReceivedInr', 0] }, 100],
            },
          },
        },
      },
    ]),
  ]);

  const converted = paid + inDelivery + delivered;
  const conversionRate = total > 0 ? Math.round((converted / total) * 1000) / 10 : 0;
  const academicAdvancePaise = academicAdvancesPaise[0]?.total ?? 0;

  return {
    total_students: total,
    awaiting_payment: awaiting,
    paid,
    in_delivery: inDelivery,
    delivered,
    cancelled,
    today_intakes: todayCount,
    conversion_rate: conversionRate,
    revenue_mtd_paise: revenueMtdAgg[0]?.total ?? 0,
    revenue_all_paise: (revenueAllAgg[0]?.total ?? 0) + academicAdvancePaise,
    academic_total: academicTotal,
    academic_awaiting_advance: academicAwaitingAdvance,
    academic_active: academicActive,
    academic_advance_paise: academicAdvancePaise,
    recent: recent.map((doc) => ({
      ...publicEnrollment(doc as EnrollmentDoc),
      internal_notes: doc.internalNotes ?? null,
      order_id: doc.orderId ? String(doc.orderId) : null,
    })),
  };
}

export function enrollmentsToCsv(
  items: Array<{
    enrollment_id: string;
    status: string;
    student: {
      name: string;
      email: string;
      phone: string;
      college: string;
      course: string | null | undefined;
      year_or_semester: string | null | undefined;
      roll_number: string | null | undefined;
    };
    project: { name: string; code: string | null | undefined };
    amount_paise: number | null;
    receipt: string | null | undefined;
    paid_at: Date | null | undefined;
    created_at: Date | null;
  }>
): string {
  const escape = (value: unknown) => {
    const text = value == null ? '' : String(value);
    if (/[",\n]/.test(text)) return `"${text.replace(/"/g, '""')}"`;
    return text;
  };

  const header = [
    'enrollment_id',
    'status',
    'name',
    'email',
    'phone',
    'college',
    'course',
    'year',
    'roll',
    'project',
    'code',
    'amount_inr',
    'receipt',
    'paid_at',
    'created_at',
  ];

  const rows = items.map((item) =>
    [
      item.enrollment_id,
      item.status,
      item.student.name,
      item.student.email,
      item.student.phone,
      item.student.college,
      item.student.course ?? '',
      item.student.year_or_semester ?? '',
      item.student.roll_number ?? '',
      item.project.name,
      item.project.code ?? '',
      item.amount_paise != null ? (item.amount_paise / 100).toFixed(0) : '',
      item.receipt ?? '',
      item.paid_at ? new Date(item.paid_at).toISOString() : '',
      item.created_at ? new Date(item.created_at).toISOString() : '',
    ]
      .map(escape)
      .join(',')
  );

  return [header.join(','), ...rows].join('\n');
}
