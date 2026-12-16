import crypto from 'node:crypto';
import { Types } from 'mongoose';
import { env } from '../config/env.js';
import { isDatabaseReady } from '../config/db.js';
import { COLLEGE_ADVANCE_INR, COLLEGE_PACKAGE_INR } from '../constants/college-pricing.js';
import {
  AcademicProject,
  ACADEMIC_PROJECT_STATUSES,
  type AcademicProjectDoc,
  type AcademicProjectStatus,
} from '../models/AcademicProject.js';
import {
  buildAcademicConfirmationEmailHtml,
  buildAcademicTeamEmailHtml,
} from '../templates/academic-emails.js';
import { checkBotSubmission } from '../utils/bot-guard.js';
import { HttpError } from '../utils/http-error.js';
import type { VisitorMeta } from '../utils/request-meta.js';
import {
  ACADEMIC_STATUS_LABELS,
  createAcademicProjectSchema,
  type CreateAcademicProjectInput,
  type UpdateAcademicProjectAdminInput,
} from '../validators/academic-project.schema.js';
import { sendEmails } from './email.service.js';
import { getAbstractObject, putAbstractObject } from './object-storage.service.js';
import { checkAcademicRateLimit } from './rate-limit.service.js';
import { assertTurnstileToken } from './turnstile.service.js';

export const ABSTRACT_MAX_BYTES = 5 * 1024 * 1024;

function mintCheckoutKey(): string {
  return `acd_${crypto.randomBytes(18).toString('base64url')}`;
}

export type AbstractUpload = {
  filename: string;
  contentType: string;
  size: number;
  buffer: Buffer;
};

export type StoredAbstractMeta = {
  filename: string;
  contentType: string;
  size: number;
  storageKey: string | null;
  storageProvider: 'cloudinary' | 'local' | 'mongo' | null;
  storageUrl: string | null;
  data: Buffer | null;
};

export type AcademicProjectPublicView = {
  id: string;
  checkout_key: string | null;
  status: AcademicProjectStatus;
  student: {
    name: string;
    phone: string;
    email: string;
    register_number: string;
    college: string;
    course: string | null;
    year_or_semester: string | null;
  };
  project: {
    title: string;
    guide_name: string;
    tech_stack: string | null;
    topic_finalized: boolean;
    tech_finalized: boolean;
    guide_authorized: boolean;
  };
  milestones: {
    first_review_at: string | null;
    second_review_at: string | null;
    viva_at: string | null;
  };
  notes: string | null;
  has_abstract: boolean;
  created_at: string | null;
  payment: {
    amount_agreed_inr: number | null;
    advance_agreed_inr: number | null;
    amount_received_inr: number;
    balance_inr: number | null;
    advance_paise: number;
    advance_paid: boolean;
  };
  razorpay_order_id: string | null;
  receipt: string | null;
  advance_paid_at: string | null;
};

export type AcademicProjectAdminView = AcademicProjectPublicView & {
  internal_notes: string | null;
  payment: AcademicProjectPublicView['payment'] & {
    payment_status: 'unpaid' | 'partial' | 'paid';
    payment_notes: string | null;
  };
  abstract_filename: string | null;
  next_milestone_at: string | null;
  next_milestone_label: string | null;
  updated_at: string | null;
  enrollment_id: string | null;
  order_id: string | null;
};

function iso(value: Date | null | undefined): string | null {
  if (!value) return null;
  const date = value instanceof Date ? value : new Date(value);
  return Number.isNaN(date.getTime()) ? null : date.toISOString();
}

function paymentStatus(
  agreed: number | null | undefined,
  received: number | null | undefined
): 'unpaid' | 'partial' | 'paid' {
  const got = received ?? 0;
  if (!agreed || agreed <= 0) return got > 0 ? 'partial' : 'unpaid';
  if (got <= 0) return 'unpaid';
  if (got >= agreed) return 'paid';
  return 'partial';
}

function nextMilestone(doc: AcademicProjectDoc): { at: string | null; label: string | null } {
  const now = Date.now();
  const candidates: { label: string; at: Date }[] = [];
  if (doc.milestones?.firstReviewAt) {
    candidates.push({ label: '1st review', at: new Date(doc.milestones.firstReviewAt) });
  }
  if (doc.milestones?.secondReviewAt) {
    candidates.push({ label: '2nd review', at: new Date(doc.milestones.secondReviewAt) });
  }
  if (doc.milestones?.vivaAt) {
    candidates.push({ label: 'Viva', at: new Date(doc.milestones.vivaAt) });
  }
  const upcoming = candidates
    .filter((item) => !Number.isNaN(item.at.getTime()) && item.at.getTime() >= now - 12 * 60 * 60 * 1000)
    .sort((a, b) => a.at.getTime() - b.at.getTime());
  if (upcoming[0]) {
    return { at: upcoming[0].at.toISOString(), label: upcoming[0].label };
  }
  return { at: null, label: null };
}

function paymentSnapshot(doc: AcademicProjectDoc) {
  const agreed = doc.payment?.amountAgreedInr ?? COLLEGE_PACKAGE_INR;
  const advance = doc.payment?.advanceAgreedInr ?? COLLEGE_ADVANCE_INR;
  const received = doc.payment?.amountReceivedInr ?? 0;
  const advancePaid = Boolean(doc.advancePaidAt) || received >= advance;
  return {
    amount_agreed_inr: agreed,
    advance_agreed_inr: advance,
    amount_received_inr: received,
    balance_inr: Math.max(0, agreed - received),
    advance_paise: Math.round(advance * 100),
    advance_paid: advancePaid,
  };
}

export function toPublicView(doc: AcademicProjectDoc): AcademicProjectPublicView {
  const student = doc.student!;
  const project = doc.project!;
  return {
    id: String(doc._id),
    checkout_key: doc.checkoutKey ?? null,
    status: doc.status as AcademicProjectStatus,
    student: {
      name: student.name,
      phone: student.phone,
      email: student.email,
      register_number: student.registerNumber,
      college: student.college,
      course: student.course ?? null,
      year_or_semester: student.yearOrSemester ?? null,
    },
    project: {
      title: project.title,
      guide_name: project.guideName,
      tech_stack: project.techStack ?? null,
      topic_finalized: Boolean(project.topicFinalized),
      tech_finalized: Boolean(project.techFinalized),
      guide_authorized: Boolean(project.guideAuthorized),
    },
    milestones: {
      first_review_at: iso(doc.milestones?.firstReviewAt ?? null),
      second_review_at: iso(doc.milestones?.secondReviewAt ?? null),
      viva_at: iso(doc.milestones?.vivaAt ?? null),
    },
    notes: doc.notes ?? null,
    has_abstract: Boolean(
      doc.abstractFile?.filename ||
        doc.abstractFile?.storageKey ||
        (doc.abstractFile as { data?: unknown } | null | undefined)?.data
    ),
    created_at: iso((doc as { createdAt?: Date }).createdAt ?? null),
    payment: paymentSnapshot(doc),
    razorpay_order_id: doc.razorpayOrderId ?? null,
    receipt: doc.receipt ?? null,
    advance_paid_at: iso(doc.advancePaidAt ?? null),
  };
}

function toAdminView(doc: AcademicProjectDoc): AcademicProjectAdminView {
  const base = toPublicView(doc);
  const next = nextMilestone(doc);
  return {
    ...base,
    internal_notes: doc.internalNotes ?? null,
    payment: {
      ...base.payment,
      payment_status: paymentStatus(base.payment.amount_agreed_inr, base.payment.amount_received_inr),
      payment_notes: doc.payment?.paymentNotes ?? null,
    },
    abstract_filename: doc.abstractFile?.filename ?? null,
    next_milestone_at: next.at,
    next_milestone_label: next.label,
    updated_at: iso((doc as { updatedAt?: Date }).updatedAt ?? null),
    enrollment_id: doc.enrollmentId ? String(doc.enrollmentId) : null,
    order_id: doc.orderId ? String(doc.orderId) : null,
  };
}

function validateAbstract(file: AbstractUpload | null | undefined): AbstractUpload | null {
  if (!file) return null;
  if (file.contentType !== 'application/pdf' && !file.filename.toLowerCase().endsWith('.pdf')) {
    throw new HttpError(400, 'Abstract must be a PDF file.');
  }
  if (file.size <= 0 || file.buffer.length <= 0) {
    throw new HttpError(400, 'Abstract PDF is empty.');
  }
  if (file.size > ABSTRACT_MAX_BYTES || file.buffer.length > ABSTRACT_MAX_BYTES) {
    throw new HttpError(400, 'Abstract PDF must be 5 MB or smaller.');
  }
  const header = file.buffer.subarray(0, 5).toString('utf8');
  if (header !== '%PDF-') {
    throw new HttpError(400, 'Abstract must be a valid PDF file.');
  }
  return file;
}

/** Validate and persist an optional abstract PDF for intake / checkout drafts. */
export async function storeAcademicAbstract(
  abstract: AbstractUpload | null | undefined
): Promise<StoredAbstractMeta | null> {
  const abstractFile = validateAbstract(abstract);
  if (!abstractFile) return null;

  const stored = await putAbstractObject({
    filename: abstractFile.filename,
    contentType: 'application/pdf',
    buffer: abstractFile.buffer,
  });
  const keepInMongo = stored.provider === 'mongo';
  return {
    filename: stored.filename.slice(0, 180),
    contentType: stored.contentType,
    size: stored.size,
    // Mongo fallback is read from `data`; a storage key would skip that path.
    storageKey: keepInMongo ? null : stored.key,
    storageProvider: stored.provider,
    storageUrl: keepInMongo ? null : stored.url ?? null,
    data: keepInMongo ? stored.buffer ?? abstractFile.buffer : null,
  };
}

export async function createAcademicProject(
  body: unknown,
  meta: VisitorMeta,
  abstract: AbstractUpload | null
): Promise<AcademicProjectPublicView> {
  const parsed = createAcademicProjectSchema.safeParse(body);
  if (!parsed.success) {
    throw new HttpError(400, parsed.error.issues[0]?.message ?? 'Invalid form data.');
  }

  const botCheck = checkBotSubmission(parsed.data);
  if (!botCheck.allowed) {
    console.info(`Academic intake blocked (${botCheck.reason}).`);
    return {
      id: 'blocked',
      checkout_key: null,
      status: 'awaiting_advance',
      student: {
        name: parsed.data.studentName,
        phone: parsed.data.phone,
        email: parsed.data.email,
        register_number: parsed.data.registerNumber,
        college: parsed.data.college,
        course: parsed.data.course || null,
        year_or_semester: parsed.data.yearOrSemester || null,
      },
      project: {
        title: parsed.data.projectTitle,
        guide_name: parsed.data.guideName,
        tech_stack: parsed.data.techStack || null,
        topic_finalized: parsed.data.topicFinalized,
        tech_finalized: parsed.data.techFinalized,
        guide_authorized: parsed.data.guideAuthorized,
      },
      milestones: {
        first_review_at: parsed.data.firstReviewAt?.toISOString() ?? null,
        second_review_at: parsed.data.secondReviewAt?.toISOString() ?? null,
        viva_at: parsed.data.vivaAt?.toISOString() ?? null,
      },
      notes: parsed.data.notes || null,
      has_abstract: Boolean(abstract),
      created_at: new Date().toISOString(),
      payment: {
        amount_agreed_inr: COLLEGE_PACKAGE_INR,
        advance_agreed_inr: COLLEGE_ADVANCE_INR,
        amount_received_inr: 0,
        balance_inr: COLLEGE_PACKAGE_INR,
        advance_paise: COLLEGE_ADVANCE_INR * 100,
        advance_paid: false,
      },
      razorpay_order_id: null,
      receipt: null,
      advance_paid_at: null,
    };
  }

  await assertTurnstileToken({
    token: parsed.data.turnstileToken,
    expectedAction: 'college_intake',
    remoteIp: meta.ipAddress,
  });

  const input: CreateAcademicProjectInput = parsed.data;
  const rateLimit = await checkAcademicRateLimit(meta.ipAddress, input.email);
  if (!rateLimit.allowed) {
    throw new HttpError(429, rateLimit.message);
  }

  if (!isDatabaseReady()) {
    throw new HttpError(503, 'Intake is temporarily unavailable. Please try again shortly.');
  }

  const abstractMeta = await storeAcademicAbstract(abstract);

  const created = await AcademicProject.create({
    status: 'awaiting_advance',
    checkoutKey: mintCheckoutKey(),
    student: {
      name: input.studentName,
      phone: input.phone,
      email: input.email.toLowerCase(),
      registerNumber: input.registerNumber,
      college: input.college,
      course: input.course || null,
      yearOrSemester: input.yearOrSemester || null,
    },
    project: {
      title: input.projectTitle,
      guideName: input.guideName,
      techStack: input.techStack || null,
      topicFinalized: input.topicFinalized,
      techFinalized: input.techFinalized,
      guideAuthorized: input.guideAuthorized,
    },
    milestones: {
      firstReviewAt: input.firstReviewAt,
      secondReviewAt: input.secondReviewAt,
      vivaAt: input.vivaAt,
    },
    notes: input.notes || null,
    payment: {
      amountAgreedInr: COLLEGE_PACKAGE_INR,
      advanceAgreedInr: COLLEGE_ADVANCE_INR,
      amountReceivedInr: 0,
      paymentNotes: null,
    },
    abstractFile: abstractMeta,
    source: 'college_intake',
    ipAddress: meta.ipAddress,
    userAgent: meta.userAgent,
  });

  const view = toPublicView(created.toObject() as AcademicProjectDoc);
  if (!view.checkout_key) {
    // Defensive: never return a create success without a pay URL key.
    view.checkout_key = created.checkoutKey ?? mintCheckoutKey();
  }

  if (env.resendApiKey) {
    await sendAcademicIntakeEmails(view);
  }

  return view;
}

export async function listAcademicProjectsAdmin(params: {
  q?: string;
  status?: AcademicProjectStatus | 'all';
  payment?: 'all' | 'unpaid' | 'partial' | 'paid';
  upcomingDays?: number;
  limit?: number;
  skip?: number;
}): Promise<{ total: number; items: AcademicProjectAdminView[]; upcoming: AcademicProjectAdminView[] }> {
  if (!isDatabaseReady()) {
    throw new HttpError(503, 'Database is not ready.');
  }

  const filter: Record<string, unknown> = {};
  if (params.status && params.status !== 'all') {
    filter.status = params.status;
  }

  if (params.q?.trim()) {
    const q = params.q.trim();
    filter.$or = [
      { 'student.name': new RegExp(q.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i') },
      { 'student.email': new RegExp(q.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i') },
      { 'student.phone': new RegExp(q.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i') },
      { 'student.registerNumber': new RegExp(q.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i') },
      { 'student.college': new RegExp(q.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i') },
      { 'project.title': new RegExp(q.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i') },
      { 'project.guideName': new RegExp(q.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i') },
    ];
  }

  const limit = Math.min(Math.max(params.limit ?? 50, 1), 200);
  const skip = Math.max(params.skip ?? 0, 0);

  const [docs, total] = await Promise.all([
    AcademicProject.find(filter)
      .select('-abstractFile.data')
      .sort({ createdAt: -1 })
      .skip(skip)
      .limit(limit)
      .lean(),
    AcademicProject.countDocuments(filter),
  ]);

  let items = docs.map((doc) => toAdminView(doc as unknown as AcademicProjectDoc));

  if (params.payment && params.payment !== 'all') {
    items = items.filter((item) => item.payment.payment_status === params.payment);
  }

  const days = Math.min(Math.max(params.upcomingDays ?? 14, 1), 90);
  const until = new Date(Date.now() + days * 24 * 60 * 60 * 1000);
  const upcomingDocs = await AcademicProject.find({
    status: { $nin: ['awaiting_advance', 'closed', 'cancelled'] },
    $or: [
      { 'milestones.firstReviewAt': { $gte: new Date(), $lte: until } },
      { 'milestones.secondReviewAt': { $gte: new Date(), $lte: until } },
      { 'milestones.vivaAt': { $gte: new Date(), $lte: until } },
    ],
  })
    .select('-abstractFile.data')
    .sort({ 'milestones.firstReviewAt': 1 })
    .limit(20)
    .lean();

  const upcoming = upcomingDocs
    .map((doc) => toAdminView(doc as unknown as AcademicProjectDoc))
    .sort((a, b) => {
      const aTime = a.next_milestone_at ? new Date(a.next_milestone_at).getTime() : Number.MAX_SAFE_INTEGER;
      const bTime = b.next_milestone_at ? new Date(b.next_milestone_at).getTime() : Number.MAX_SAFE_INTEGER;
      return aTime - bTime;
    });

  return { total, items, upcoming };
}

export async function getAcademicProjectAdmin(id: string): Promise<AcademicProjectAdminView> {
  if (!Types.ObjectId.isValid(id)) throw new HttpError(404, 'Academic project not found.');
  if (!isDatabaseReady()) throw new HttpError(503, 'Database is not ready.');
  const doc = await AcademicProject.findById(id).select('-abstractFile.data').lean();
  if (!doc) throw new HttpError(404, 'Academic project not found.');
  return toAdminView(doc as unknown as AcademicProjectDoc);
}

export async function updateAcademicProjectAdmin(
  id: string,
  input: UpdateAcademicProjectAdminInput
): Promise<AcademicProjectAdminView> {
  if (!Types.ObjectId.isValid(id)) throw new HttpError(404, 'Academic project not found.');
  if (!isDatabaseReady()) throw new HttpError(503, 'Database is not ready.');

  if (input.status && input.status !== 'awaiting_advance' && input.status !== 'cancelled') {
    const current = await AcademicProject.findById(id).select('advancePaidAt status payment').lean();
    if (!current) throw new HttpError(404, 'Academic project not found.');
    const advance = current.payment?.advanceAgreedInr ?? COLLEGE_ADVANCE_INR;
    const received = current.payment?.amountReceivedInr ?? 0;
    const paid = Boolean(current.advancePaidAt) || received >= advance;
    if (!paid) {
      throw new HttpError(
        400,
        'Advance must be paid before moving this project into the delivery pipeline.'
      );
    }
  }

  const $set: Record<string, unknown> = {};
  if (input.status) $set.status = input.status;
  if (input.internalNotes !== undefined) $set.internalNotes = input.internalNotes;
  if (input.notes !== undefined) $set.notes = input.notes;
  if (input.projectTitle) $set['project.title'] = input.projectTitle;
  if (input.guideName) $set['project.guideName'] = input.guideName;
  if (input.techStack !== undefined) $set['project.techStack'] = input.techStack;
  if (input.topicFinalized !== undefined) $set['project.topicFinalized'] = input.topicFinalized;
  if (input.techFinalized !== undefined) $set['project.techFinalized'] = input.techFinalized;
  if (input.guideAuthorized !== undefined) $set['project.guideAuthorized'] = input.guideAuthorized;
  if (input.firstReviewAt !== undefined) $set['milestones.firstReviewAt'] = input.firstReviewAt;
  if (input.secondReviewAt !== undefined) $set['milestones.secondReviewAt'] = input.secondReviewAt;
  if (input.vivaAt !== undefined) $set['milestones.vivaAt'] = input.vivaAt;
  if (input.amountAgreedInr !== undefined) $set['payment.amountAgreedInr'] = input.amountAgreedInr;
  if (input.advanceAgreedInr !== undefined) $set['payment.advanceAgreedInr'] = input.advanceAgreedInr;
  if (input.amountReceivedInr !== undefined) $set['payment.amountReceivedInr'] = input.amountReceivedInr;
  if (input.paymentNotes !== undefined) $set['payment.paymentNotes'] = input.paymentNotes;
  if (input.studentName) $set['student.name'] = input.studentName;
  if (input.phone) $set['student.phone'] = input.phone;
  if (input.email) $set['student.email'] = input.email.toLowerCase();
  if (input.registerNumber) $set['student.registerNumber'] = input.registerNumber;
  if (input.college) $set['student.college'] = input.college;
  if (input.course !== undefined) $set['student.course'] = input.course;
  if (input.yearOrSemester !== undefined) $set['student.yearOrSemester'] = input.yearOrSemester;

  const doc = await AcademicProject.findByIdAndUpdate(id, { $set }, { new: true })
    .select('-abstractFile.data')
    .lean();
  if (!doc) throw new HttpError(404, 'Academic project not found.');
  return toAdminView(doc as unknown as AcademicProjectDoc);
}

export async function getAcademicProjectForCheckout(id: string, checkoutKey: string) {
  if (!Types.ObjectId.isValid(id)) throw new HttpError(404, 'Academic project not found.');
  if (!isDatabaseReady()) throw new HttpError(503, 'Database is not ready.');
  const doc = await AcademicProject.findById(id).select('-abstractFile.data').lean();
  if (!doc || doc.checkoutKey !== checkoutKey) {
    throw new HttpError(404, 'Academic project not found.');
  }
  return toPublicView(doc as unknown as AcademicProjectDoc);
}

export async function sendAcademicIntakeEmails(view: AcademicProjectPublicView): Promise<void> {
  if (!env.resendApiKey) return;

  const advancePaid = view.payment.advance_paid || view.status !== 'awaiting_advance';
  const recipients = [
    ...(env.emailPersons.length > 0
      ? [
          {
            to: env.emailPersons,
            replyTo: view.student.email,
            subject: `College intake — ${view.student.name} (${view.project.title})`,
            html: buildAcademicTeamEmailHtml(view),
          },
        ]
      : []),
    {
      to: [view.student.email],
      subject: advancePaid
        ? 'College project slot locked — TeamGoDevs'
        : 'We received your college project intake — TeamGoDevs',
      html: buildAcademicConfirmationEmailHtml(view),
    },
  ];

  const result = await sendEmails(recipients);
  if (!result.ok) {
    console.error('Academic intake email failed:', result.error);
  }
}

export async function requireAcademicProjectForPayment(id: string, checkoutKey: string) {
  if (!Types.ObjectId.isValid(id)) throw new HttpError(404, 'Academic project not found.');
  if (!isDatabaseReady()) {
    throw new HttpError(503, 'Payment is temporarily unavailable. Please try again shortly.');
  }
  const doc = await AcademicProject.findById(id);
  if (!doc || doc.checkoutKey !== checkoutKey) {
    throw new HttpError(404, 'Academic project not found.');
  }
  if (doc.advancePaidAt || doc.status !== 'awaiting_advance') {
    const advance = doc.payment?.advanceAgreedInr ?? COLLEGE_ADVANCE_INR;
    const received = doc.payment?.amountReceivedInr ?? 0;
    if (doc.advancePaidAt || received >= advance) {
      throw new HttpError(
        409,
        'Advance already paid for this project. Open your invoice from the success page or contact us.'
      );
    }
  }
  if (doc.status === 'cancelled') {
    throw new HttpError(400, 'This intake was cancelled. Please submit a new college intake form.');
  }
  return doc;
}

export async function syncAcademicAdvancePaid(params: {
  academicProjectId: string;
  orderMongoId: Types.ObjectId;
  razorpayOrderId: string;
  receipt: string;
  amountPaise: number;
  paidAt: Date;
}): Promise<void> {
  if (!isDatabaseReady()) return;
  const advanceInr = Math.round(params.amountPaise / 100);
  const doc = await AcademicProject.findById(params.academicProjectId);
  if (!doc) return;

  const currentReceived = doc.payment?.amountReceivedInr ?? 0;
  const nextReceived = Math.max(currentReceived, advanceInr);
  const wasAwaiting = doc.status === 'awaiting_advance';

  await AcademicProject.updateOne(
    { _id: params.academicProjectId },
    {
      $set: {
        ...(wasAwaiting ? { status: 'new' } : {}),
        'payment.amountReceivedInr': nextReceived,
        orderId: params.orderMongoId,
        razorpayOrderId: params.razorpayOrderId,
        receipt: params.receipt,
        advancePaidAt: params.paidAt,
      },
    }
  );
}

export async function getAcademicAbstract(
  id: string
): Promise<{ buffer: Buffer; filename: string; contentType: string }> {
  if (!Types.ObjectId.isValid(id)) throw new HttpError(404, 'Academic project not found.');
  if (!isDatabaseReady()) throw new HttpError(503, 'Database is not ready.');
  const doc = await AcademicProject.findById(id).select('abstractFile').lean();
  if (!doc?.abstractFile) throw new HttpError(404, 'No abstract PDF uploaded for this project.');

  const meta = doc.abstractFile;
  let buffer: Buffer | null = null;

  if (meta.data) {
    buffer = Buffer.from(meta.data.buffer ?? meta.data);
  } else if (meta.storageKey || meta.storageUrl) {
    buffer = await getAbstractObject({
      provider: meta.storageProvider,
      key: meta.storageKey,
      url: meta.storageUrl,
    });
  }

  if (!buffer) throw new HttpError(404, 'No abstract PDF uploaded for this project.');

  return {
    buffer,
    filename: meta.filename || 'abstract.pdf',
    contentType: meta.contentType || 'application/pdf',
  };
}

export function academicProjectsToCsv(items: AcademicProjectAdminView[]): string {
  const headers = [
    'id',
    'status',
    'student_name',
    'register_number',
    'phone',
    'email',
    'college',
    'course',
    'year',
    'project_title',
    'guide',
    'tech_stack',
    'topic_finalized',
    'tech_finalized',
    'guide_authorized',
    'first_review',
    'second_review',
    'viva',
    'next_milestone',
    'amount_agreed_inr',
    'advance_agreed_inr',
    'amount_received_inr',
    'balance_inr',
    'payment_status',
    'advance_paid_at',
    'receipt',
    'has_abstract',
    'notes',
    'internal_notes',
    'created_at',
  ];

  const escape = (value: unknown) => {
    const text = value == null ? '' : String(value);
    if (/[",\n]/.test(text)) return `"${text.replaceAll('"', '""')}"`;
    return text;
  };

  const rows = items.map((item) =>
    [
      item.id,
      ACADEMIC_STATUS_LABELS[item.status] ?? item.status,
      item.student.name,
      item.student.register_number,
      item.student.phone,
      item.student.email,
      item.student.college,
      item.student.course,
      item.student.year_or_semester,
      item.project.title,
      item.project.guide_name,
      item.project.tech_stack,
      item.project.topic_finalized ? 'yes' : 'no',
      item.project.tech_finalized ? 'yes' : 'no',
      item.project.guide_authorized ? 'yes' : 'no',
      item.milestones.first_review_at,
      item.milestones.second_review_at,
      item.milestones.viva_at,
      item.next_milestone_at
        ? `${item.next_milestone_label ?? ''} ${item.next_milestone_at}`.trim()
        : '',
      item.payment.amount_agreed_inr,
      item.payment.advance_agreed_inr,
      item.payment.amount_received_inr,
      item.payment.balance_inr,
      item.payment.payment_status,
      item.advance_paid_at,
      item.receipt,
      item.has_abstract ? 'yes' : 'no',
      item.notes,
      item.internal_notes,
      item.created_at,
    ]
      .map(escape)
      .join(',')
  );

  return [headers.join(','), ...rows].join('\n');
}

export { ACADEMIC_PROJECT_STATUSES };
