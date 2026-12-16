import crypto from 'node:crypto';
import { Types } from 'mongoose';
import { isDatabaseReady } from '../config/db.js';
import { COLLEGE_ADVANCE_INR, COLLEGE_PACKAGE_INR } from '../constants/college-pricing.js';
import {
  AcademicCheckoutDraft,
  type AcademicCheckoutDraftDoc,
} from '../models/AcademicCheckoutDraft.js';
import { AcademicProject, type AcademicProjectDoc } from '../models/AcademicProject.js';
import { checkBotSubmission } from '../utils/bot-guard.js';
import { HttpError } from '../utils/http-error.js';
import type { VisitorMeta } from '../utils/request-meta.js';
import {
  createAcademicProjectSchema,
  type CreateAcademicProjectInput,
} from '../validators/academic-project.schema.js';
import {
  sendAcademicIntakeEmails,
  storeAcademicAbstract,
  toPublicView,
  type AbstractUpload,
  type AcademicProjectPublicView,
} from './academic-project.service.js';
import { checkAcademicRateLimit } from './rate-limit.service.js';
import { assertTurnstileToken } from './turnstile.service.js';

const DRAFT_TTL_MS = 48 * 60 * 60 * 1000;

export type AcademicCheckoutDraftView = {
  id: string;
  checkout_key: string;
  status: 'pending' | 'fulfilling' | 'paid';
  academic_project_id: string | null;
  student: AcademicProjectPublicView['student'];
  project: AcademicProjectPublicView['project'];
  milestones: AcademicProjectPublicView['milestones'];
  notes: string | null;
  has_abstract: boolean;
  payment: {
    amount_agreed_inr: number;
    advance_agreed_inr: number;
    advance_paise: number;
    advance_paid: boolean;
  };
  razorpay_order_id: string | null;
  receipt: string | null;
};

function mintCheckoutKey(): string {
  return `acd_${crypto.randomBytes(18).toString('base64url')}`;
}

function iso(value: Date | null | undefined): string | null {
  if (!value) return null;
  const date = value instanceof Date ? value : new Date(value);
  return Number.isNaN(date.getTime()) ? null : date.toISOString();
}

function draftFields(input: CreateAcademicProjectInput) {
  return {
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
    },
  };
}

function toDraftView(doc: AcademicCheckoutDraftDoc): AcademicCheckoutDraftView {
  const student = doc.student!;
  const project = doc.project!;
  const advance = doc.payment?.advanceAgreedInr ?? COLLEGE_ADVANCE_INR;
  return {
    id: String(doc._id),
    checkout_key: doc.checkoutKey,
    status: doc.status as AcademicCheckoutDraftView['status'],
    academic_project_id: doc.academicProjectId ? String(doc.academicProjectId) : null,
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
    has_abstract: Boolean(doc.abstractFile?.filename || doc.abstractFile?.storageKey || doc.abstractFile?.data),
    payment: {
      amount_agreed_inr: doc.payment?.amountAgreedInr ?? COLLEGE_PACKAGE_INR,
      advance_agreed_inr: advance,
      advance_paise: Math.round(advance * 100),
      advance_paid: doc.status === 'paid',
    },
    razorpay_order_id: doc.razorpayOrderId ?? null,
    receipt: doc.receipt ?? null,
  };
}

async function loadDraft(id: string, checkoutKey: string) {
  if (!Types.ObjectId.isValid(id)) throw new HttpError(404, 'Checkout session not found.');
  if (!isDatabaseReady()) {
    throw new HttpError(503, 'Checkout is temporarily unavailable. Please try again shortly.');
  }
  const doc = await AcademicCheckoutDraft.findById(id);
  if (!doc || doc.checkoutKey !== checkoutKey) {
    throw new HttpError(404, 'Checkout session not found.');
  }
  if (doc.status !== 'paid' && doc.expiresAt && doc.expiresAt.getTime() < Date.now()) {
    throw new HttpError(410, 'This checkout session expired. Review your details and pay again.');
  }
  return doc;
}

export async function createAcademicCheckoutDraft(
  body: unknown,
  meta: VisitorMeta,
  abstract: AbstractUpload | null
): Promise<AcademicCheckoutDraftView> {
  const parsed = createAcademicProjectSchema.safeParse(body);
  if (!parsed.success) {
    throw new HttpError(400, parsed.error.issues[0]?.message ?? 'Invalid form data.');
  }

  const botCheck = checkBotSubmission(parsed.data);
  if (!botCheck.allowed) {
    console.info(`Academic checkout blocked (${botCheck.reason}).`);
    throw new HttpError(400, 'Could not start checkout. Please try again.');
  }

  await assertTurnstileToken({
    token: parsed.data.turnstileToken,
    expectedAction: 'college_intake',
    remoteIp: meta.ipAddress,
  });

  if (!isDatabaseReady()) {
    throw new HttpError(503, 'Checkout is temporarily unavailable. Please try again shortly.');
  }

  const input = parsed.data;
  const email = input.email.toLowerCase();
  const existing = await AcademicCheckoutDraft.findOne({
    status: 'pending',
    'student.email': email,
    'student.registerNumber': input.registerNumber,
    expiresAt: { $gt: new Date() },
  }).sort({ createdAt: -1 });

  if (!existing) {
    const rateLimit = await checkAcademicRateLimit(meta.ipAddress, email);
    if (!rateLimit.allowed) {
      throw new HttpError(429, rateLimit.message);
    }
  }

  const abstractMeta = abstract ? await storeAcademicAbstract(abstract) : null;
  const fields = draftFields(input);
  const expiresAt = new Date(Date.now() + DRAFT_TTL_MS);

  if (existing) {
    existing.set({
      ...fields,
      ...(abstractMeta ? { abstractFile: abstractMeta } : {}),
      expiresAt,
      ipAddress: meta.ipAddress,
      userAgent: meta.userAgent,
    });
    await existing.save();
    return toDraftView(existing.toObject() as AcademicCheckoutDraftDoc);
  }

  const created = await AcademicCheckoutDraft.create({
    status: 'pending',
    checkoutKey: mintCheckoutKey(),
    ...fields,
    abstractFile: abstractMeta,
    expiresAt,
    ipAddress: meta.ipAddress,
    userAgent: meta.userAgent,
  });

  return toDraftView(created.toObject() as AcademicCheckoutDraftDoc);
}

export async function getAcademicCheckoutDraft(id: string, checkoutKey: string): Promise<AcademicCheckoutDraftView> {
  const doc = await loadDraft(id, checkoutKey);
  return toDraftView(doc.toObject() as AcademicCheckoutDraftDoc);
}

export async function requireAcademicCheckoutDraftForPayment(id: string, checkoutKey: string) {
  const doc = await loadDraft(id, checkoutKey);
  if (doc.status === 'paid' || doc.academicProjectId) {
    throw new HttpError(
      409,
      'Advance already paid for this college intake. Open your invoice from the success page or contact us.'
    );
  }
  return doc;
}

export async function attachOrderToAcademicCheckoutDraft(params: {
  draftId: string;
  orderMongoId: Types.ObjectId;
  razorpayOrderId: string;
  receipt: string;
}): Promise<void> {
  await AcademicCheckoutDraft.updateOne(
    { _id: params.draftId, status: { $ne: 'paid' } },
    {
      $set: {
        orderId: params.orderMongoId,
        razorpayOrderId: params.razorpayOrderId,
        receipt: params.receipt,
      },
    }
  );
}

/**
 * Create the academic project only after the advance is captured.
 * Safe to call more than once for the same draft.
 */
export async function fulfillAcademicCheckoutOnPaid(params: {
  draftId: string;
  orderMongoId: Types.ObjectId;
  razorpayOrderId: string;
  receipt: string;
  amountPaise: number;
  paidAt: Date;
}): Promise<string | null> {
  if (!isDatabaseReady() || !Types.ObjectId.isValid(params.draftId)) return null;

  const existing = await AcademicCheckoutDraft.findById(params.draftId);
  if (!existing) {
    console.warn(`Paid order ${params.razorpayOrderId} references missing checkout draft ${params.draftId}.`);
    return null;
  }

  if (existing.academicProjectId) {
    await syncPaidProject(String(existing.academicProjectId), params);
    if (existing.status !== 'paid') {
      existing.status = 'paid';
      await existing.save();
    }
    return String(existing.academicProjectId);
  }

  const claimed = await AcademicCheckoutDraft.findOneAndUpdate(
    { _id: params.draftId, academicProjectId: null, status: { $in: ['pending', 'fulfilling'] } },
    { $set: { status: 'fulfilling' } },
    { returnDocument: 'after' }
  );

  if (!claimed) {
    const latest = await AcademicCheckoutDraft.findById(params.draftId);
    if (latest?.academicProjectId) {
      await syncPaidProject(String(latest.academicProjectId), params);
      return String(latest.academicProjectId);
    }
    return null;
  }

  try {
    const advanceInr = Math.round(params.amountPaise / 100);
    const created = await AcademicProject.create({
      status: 'new',
      checkoutKey: claimed.checkoutKey,
      student: claimed.student,
      project: claimed.project,
      milestones: claimed.milestones,
      notes: claimed.notes,
      payment: {
        amountAgreedInr: claimed.payment?.amountAgreedInr ?? COLLEGE_PACKAGE_INR,
        advanceAgreedInr: claimed.payment?.advanceAgreedInr ?? COLLEGE_ADVANCE_INR,
        amountReceivedInr: advanceInr,
        paymentNotes: null,
      },
      abstractFile: claimed.abstractFile ?? null,
      source: 'college_intake',
      orderId: params.orderMongoId,
      razorpayOrderId: params.razorpayOrderId,
      receipt: params.receipt,
      advancePaidAt: params.paidAt,
      ipAddress: claimed.ipAddress,
      userAgent: claimed.userAgent,
    });

    claimed.status = 'paid';
    claimed.academicProjectId = created._id;
    claimed.orderId = params.orderMongoId;
    claimed.razorpayOrderId = params.razorpayOrderId;
    claimed.receipt = params.receipt;
    await claimed.save();

    const view = toPublicView(created.toObject() as AcademicProjectDoc);
    void sendAcademicIntakeEmails(view).catch((error) =>
      console.error('Academic intake email failed after advance payment:', error)
    );

    return String(created._id);
  } catch (error) {
    await AcademicCheckoutDraft.updateOne(
      { _id: params.draftId, status: 'fulfilling', academicProjectId: null },
      { $set: { status: 'pending' } }
    );
    throw error;
  }
}

async function syncPaidProject(
  academicProjectId: string,
  params: {
    orderMongoId: Types.ObjectId;
    razorpayOrderId: string;
    receipt: string;
    amountPaise: number;
    paidAt: Date;
  }
) {
  const advanceInr = Math.round(params.amountPaise / 100);
  const doc = await AcademicProject.findById(academicProjectId);
  if (!doc) return;

  const currentReceived = doc.payment?.amountReceivedInr ?? 0;
  await AcademicProject.updateOne(
    { _id: academicProjectId },
    {
      $set: {
        ...(doc.status === 'awaiting_advance' ? { status: 'new' } : {}),
        'payment.amountReceivedInr': Math.max(currentReceived, advanceInr),
        orderId: params.orderMongoId,
        razorpayOrderId: params.razorpayOrderId,
        receipt: params.receipt,
        advancePaidAt: doc.advancePaidAt ?? params.paidAt,
      },
    }
  );
}
