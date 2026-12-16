import crypto from 'node:crypto';
import type { HydratedDocument } from 'mongoose';
import type { Orders } from 'razorpay/dist/types/orders.js';
import { env } from '../config/env.js';
import { isDatabaseReady } from '../config/db.js';
import { getRazorpay, getRazorpayKeySecret } from '../config/razorpay.js';
import {
  MIN_ORDER_AMOUNT_PAISE,
  PAYMENT_PURPOSE_LABELS,
  STUDENT_PROJECT_PRICE_TIERS,
  findStudentProject,
  type PaymentPurpose,
} from '../constants/catalog.js';
import { COLLEGE_ADVANCE_INR } from '../constants/college-pricing.js';
import type { AppliedReferral } from '../constants/referrals.js';
import { AcademicCheckoutDraft } from '../models/AcademicCheckoutDraft.js';
import { AcademicProject } from '../models/AcademicProject.js';
import { Enrollment } from '../models/Enrollment.js';
import { Order, type OrderDoc } from '../models/Order.js';
import {
  buildPaymentReceiptEmailHtml,
  buildPaymentTeamEmailHtml,
  type PaymentEmailData,
} from '../templates/payment-emails.js';
import { HttpError } from '../utils/http-error.js';
import { formatMinorAmount } from '../utils/pricing.js';
import type { VisitorMeta } from '../utils/request-meta.js';
import { createInvoiceDownloadToken } from '../utils/signed-token.js';
import type {
  CreateOrderInput,
  PaymentFailureInput,
  ReconcilePaymentInput,
  ValidateReferralInput,
  VerifyPaymentInput,
} from '../validators/payment.schema.js';
import {
  attachOrderToAcademicCheckoutDraft,
  fulfillAcademicCheckoutOnPaid,
  getAcademicCheckoutDraft,
  requireAcademicCheckoutDraftForPayment,
} from './academic-checkout.service.js';
import {
  getAcademicProjectForCheckout,
  requireAcademicProjectForPayment,
  syncAcademicAdvancePaid,
} from './academic-project.service.js';
import { requireEnrollmentForPayment } from './enrollment.service.js';
import { sendEmails } from './email.service.js';
import { buildInvoicePdf, invoiceFilename } from './invoice-pdf.service.js';
import {
  assertReferralAvailable,
  claimReferralSlot,
  getOfferAvailability,
  releaseReferralSlot,
  resolveReferral,
} from './offer.service.js';

export type CreateOrderResult = {
  order_id: string;
  amount: number;
  currency: string;
  receipt: string;
  key_id: string;
  subtotal: number;
  discount: number;
  referral_code: string | null;
  enrollment_id: string | null;
  academic_project_id: string | null;
  academic_checkout_draft_id: string | null;
  reused: boolean;
  customer: {
    name: string;
    email: string;
    phone: string;
  };
};

function publicCheckoutCustomer(customer: { name?: string | null; email?: string | null; phone?: string | null } | null | undefined) {
  return {
    name: customer?.name?.trim() ?? '',
    email: customer?.email?.trim().toLowerCase() ?? '',
    phone: customer?.phone?.trim() ?? '',
  };
}

type ResolvedItem = {
  amount: number;
  id: string | null;
  name: string;
  code: string | null;
  tier: number | null;
};

type ResolvedCustomer = {
  name: string;
  email: string;
  phone: string;
  college?: string | null;
  notes?: string | null;
};

function resolveItem(input: CreateOrderInput, projectId?: string | null): ResolvedItem {
  if (input.purpose === 'student-project') {
    const id = projectId ?? input.item?.id;
    const project = id ? findStudentProject(id) : null;
    if (!id || !project) {
      throw new HttpError(400, 'Invalid project selected. Please reopen the project and try again.');
    }
    return {
      amount: STUDENT_PROJECT_PRICE_TIERS[project.tier] * 100,
      id,
      name: project.title,
      code: project.code,
      tier: project.tier,
    };
  }

  if (input.purpose === 'college-advance') {
    return {
      amount: input.amount ?? 0,
      id: input.item?.id ?? null,
      name: input.item?.name ?? PAYMENT_PURPOSE_LABELS['college-advance'],
      code: input.item?.code ?? 'ADVANCE',
      tier: null,
    };
  }

  return {
    amount: input.amount ?? 0,
    id: input.item?.id ?? null,
    name: input.item?.name ?? PAYMENT_PURPOSE_LABELS[input.purpose],
    code: input.item?.code ?? null,
    tier: null,
  };
}

/** Razorpay receipts are limited to 40 characters. */
function generateReceipt(): string {
  return `rcpt_${Date.now().toString(36)}_${crypto.randomBytes(4).toString('hex')}`;
}

/** Razorpay notes: max 15 keys, 256 characters per value. */
function note(value: string | null | undefined): string {
  return (value ?? '').slice(0, 256);
}

function toHttpError(error: unknown): HttpError {
  if (error instanceof HttpError) return error;

  const { statusCode, error: details } = (error ?? {}) as {
    statusCode?: number;
    error?: { code?: string; description?: string };
  };
  console.error('Razorpay API error:', statusCode ?? '', details?.description ?? error);

  if (statusCode === 401) {
    return new HttpError(401, 'Payment gateway authentication failed. Please contact us.');
  }
  return new HttpError(500, 'Unable to start the payment right now. Please try again in a moment.');
}

async function applyReferral(subtotalPaise: number, rawCode: string | undefined): Promise<{
  amount: number;
  discount: number;
  referral: AppliedReferral | null;
}> {
  if (!rawCode?.trim()) {
    return { amount: subtotalPaise, discount: 0, referral: null };
  }

  const referral = await resolveReferral(rawCode);
  if (!referral) {
    throw new HttpError(400, 'That referral code is not valid. Check the spelling and try again.');
  }

  const amount = Math.max(MIN_ORDER_AMOUNT_PAISE, subtotalPaise - referral.discountPaise);
  const discount = subtotalPaise - amount;
  if (discount <= 0) {
    throw new HttpError(400, 'This referral code cannot be applied to this amount.');
  }

  return { amount, discount, referral };
}

/** Preview a referral discount without creating an order. */
export async function validateReferral(input: ValidateReferralInput) {
  const referral = await resolveReferral(input.code);
  if (!referral) {
    throw new HttpError(400, 'That referral code is not valid. Check the spelling and try again.');
  }

  await assertReferralAvailable(referral);
  const offer = referral.limit ? await getOfferAvailability(referral.code) : null;

  let subtotal: number | null = null;
  if (input.purpose === 'student-project' && input.itemId) {
    const project = findStudentProject(input.itemId);
    if (project) subtotal = STUDENT_PROJECT_PRICE_TIERS[project.tier] * 100;
  } else if (input.amount !== undefined) {
    subtotal = input.amount;
  }

  const base = {
    ok: true as const,
    code: referral.code,
    label: referral.label,
    headline: referral.headline,
    limit: offer?.limit ?? referral.limit,
    used: offer?.used ?? null,
    remaining: offer?.remaining ?? null,
  };

  if (subtotal === null) {
    return {
      ...base,
      discount: referral.discountPaise,
      discount_inr: referral.discountInr,
      subtotal: null,
      amount: null,
    };
  }

  const amount = Math.max(MIN_ORDER_AMOUNT_PAISE, subtotal - referral.discountPaise);
  const discount = subtotal - amount;
  if (discount <= 0) {
    throw new HttpError(400, 'This referral code cannot be applied to this amount.');
  }

  return {
    ...base,
    discount,
    discount_inr: Math.round(discount / 100),
    subtotal,
    amount,
  };
}

async function findReusableEnrollmentOrder(
  enrollmentId: string,
  amount: number,
  referralCode: string | null
) {
  const cutoff = new Date(Date.now() - env.orderReuseTtlMinutes * 60 * 1000);
  return Order.findOne({
    enrollmentId,
    status: { $in: ['created', 'failed'] },
    amount,
    referralCode: referralCode,
    createdAt: { $gte: cutoff },
  }).sort({ createdAt: -1 });
}

async function findReusableAcademicOrder(
  academicProjectId: string,
  amount: number,
  referralCode: string | null
) {
  const cutoff = new Date(Date.now() - env.orderReuseTtlMinutes * 60 * 1000);
  return Order.findOne({
    academicProjectId,
    purpose: 'college-advance',
    status: { $in: ['created', 'failed'] },
    amount,
    referralCode: referralCode,
    createdAt: { $gte: cutoff },
  }).sort({ createdAt: -1 });
}

async function findReusableDraftOrder(academicCheckoutDraftId: string, amount: number) {
  const cutoff = new Date(Date.now() - env.orderReuseTtlMinutes * 60 * 1000);
  return Order.findOne({
    academicCheckoutDraftId,
    status: { $in: ['created', 'failed'] },
    amount,
    createdAt: { $gte: cutoff },
  }).sort({ createdAt: -1 });
}

export async function createOrder(input: CreateOrderInput, meta: VisitorMeta): Promise<CreateOrderResult> {
  if (!isDatabaseReady()) {
    throw new HttpError(503, 'Payment is temporarily unavailable. Please try again shortly.');
  }

  let enrollmentId: string | null = null;
  let academicProjectId: string | null = null;
  let academicCheckoutDraftId: string | null = null;
  let customer: ResolvedCustomer;
  let projectId: string | null = input.item?.id ?? null;
  let notes = input.notes ?? null;
  let purpose = input.purpose;
  let pricedInput: CreateOrderInput = input;

  if (input.enrollmentId && input.checkoutKey) {
    const enrollment = await requireEnrollmentForPayment(input.enrollmentId, input.checkoutKey);
    const student = enrollment.student!;
    const project = enrollment.project!;
    enrollmentId = String(enrollment._id);
    projectId = project.id;
    purpose = 'student-project';
    customer = {
      name: student.name,
      email: student.email,
      phone: student.phone,
      college: [student.college, student.course, student.yearOrSemester].filter(Boolean).join(' · '),
      notes: [enrollment.customizations, enrollment.notes, enrollment.deadline ? `Deadline: ${enrollment.deadline}` : null]
        .filter(Boolean)
        .join('\n\n'),
    };
    notes = customer.notes ?? null;
  } else if (input.academicProjectId && input.checkoutKey) {
    const academic = await requireAcademicProjectForPayment(input.academicProjectId, input.checkoutKey);
    const student = academic.student!;
    const project = academic.project!;
    academicProjectId = String(academic._id);
    purpose = 'college-advance';
    const advanceInr = academic.payment?.advanceAgreedInr ?? COLLEGE_ADVANCE_INR;
    const advancePaise = Math.round(advanceInr * 100);
    customer = {
      name: student.name,
      email: student.email,
      phone: student.phone,
      college: [student.college, student.course, student.yearOrSemester].filter(Boolean).join(' · '),
      notes: academic.notes ?? null,
    };
    notes = [
      `College advance for: ${project.title}`,
      academic.notes ? `Notes: ${academic.notes}` : null,
    ]
      .filter(Boolean)
      .join('\n');
    pricedInput = {
      ...input,
      purpose: 'college-advance',
      amount: advancePaise,
      item: {
        id: String(academic._id),
        name: `Advance — ${project.title}`.slice(0, 200),
        code: 'ADVANCE',
      },
    };
  } else if (input.academicCheckoutDraftId && input.checkoutKey) {
    const draft = await requireAcademicCheckoutDraftForPayment(input.academicCheckoutDraftId, input.checkoutKey);
    const student = draft.student!;
    const project = draft.project!;
    academicCheckoutDraftId = String(draft._id);
    purpose = 'college-advance';
    const advanceInr = draft.payment?.advanceAgreedInr ?? COLLEGE_ADVANCE_INR;
    const advancePaise = Math.round(advanceInr * 100);
    customer = {
      name: student.name,
      email: student.email,
      phone: student.phone,
      college: [student.college, student.course, student.yearOrSemester].filter(Boolean).join(' · '),
      notes: draft.notes ?? null,
    };
    notes = [
      `College advance for: ${project.title}`,
      draft.notes ? `Notes: ${draft.notes}` : null,
    ]
      .filter(Boolean)
      .join('\n');
    pricedInput = {
      ...input,
      purpose: 'college-advance',
      amount: advancePaise,
      item: {
        id: String(draft._id),
        name: `Advance — ${project.title}`.slice(0, 200),
        code: 'ADVANCE',
      },
    };
  } else if (input.customer) {
    customer = input.customer;
  } else {
    throw new HttpError(400, 'Customer details are required.');
  }

  const item = resolveItem({ ...pricedInput, purpose }, projectId);
  const { amount, discount, referral } = await applyReferral(
    item.amount,
    purpose === 'college-advance' ? undefined : input.referralCode
  );

  if (item.amount < MIN_ORDER_AMOUNT_PAISE) {
    throw new HttpError(400, 'Minimum payment amount is ₹1 (100 paise).');
  }
  if (amount > env.paymentMaxAmountInr * 100) {
    throw new HttpError(
      400,
      `Online payments are limited to ${formatMinorAmount(env.paymentMaxAmountInr * 100, input.currency)}. Please contact us for larger payments.`
    );
  }

  if (enrollmentId && isDatabaseReady()) {
    const reusable = await findReusableEnrollmentOrder(enrollmentId, amount, referral?.code ?? null);
    if (reusable) {
      await Enrollment.updateOne(
        { _id: enrollmentId },
        {
          $set: {
            status: 'awaiting_payment',
            orderId: reusable._id,
            razorpayOrderId: reusable.razorpayOrderId,
            amountPaise: reusable.amount,
            receipt: reusable.receipt,
          },
        }
      );
      return {
        order_id: reusable.razorpayOrderId,
        amount: reusable.amount,
        currency: reusable.currency,
        receipt: reusable.receipt,
        key_id: env.razorpayKeyId as string,
        subtotal: reusable.subtotal ?? reusable.amount,
        discount: reusable.discountPaise ?? 0,
        referral_code: reusable.referralCode ?? null,
        enrollment_id: enrollmentId,
        academic_project_id: null,
        academic_checkout_draft_id: null,
        reused: true,
        customer: publicCheckoutCustomer(reusable.customer ?? customer),
      };
    }
  }

  if (academicProjectId && isDatabaseReady()) {
    const reusable = await findReusableAcademicOrder(academicProjectId, amount, null);
    if (reusable) {
      await AcademicProject.updateOne(
        { _id: academicProjectId },
        {
          $set: {
            orderId: reusable._id,
            razorpayOrderId: reusable.razorpayOrderId,
            receipt: reusable.receipt,
          },
        }
      );
      return {
        order_id: reusable.razorpayOrderId,
        amount: reusable.amount,
        currency: reusable.currency,
        receipt: reusable.receipt,
        key_id: env.razorpayKeyId as string,
        subtotal: reusable.subtotal ?? reusable.amount,
        discount: reusable.discountPaise ?? 0,
        referral_code: reusable.referralCode ?? null,
        enrollment_id: null,
        academic_project_id: academicProjectId,
        academic_checkout_draft_id: null,
        reused: true,
        customer: publicCheckoutCustomer(reusable.customer ?? customer),
      };
    }
  }

  if (academicCheckoutDraftId && isDatabaseReady()) {
    const reusable = await findReusableDraftOrder(academicCheckoutDraftId, amount);
    if (reusable) {
      await attachOrderToAcademicCheckoutDraft({
        draftId: academicCheckoutDraftId,
        orderMongoId: reusable._id,
        razorpayOrderId: reusable.razorpayOrderId,
        receipt: reusable.receipt,
      });
      return {
        order_id: reusable.razorpayOrderId,
        amount: reusable.amount,
        currency: reusable.currency,
        receipt: reusable.receipt,
        key_id: env.razorpayKeyId as string,
        subtotal: reusable.subtotal ?? reusable.amount,
        discount: reusable.discountPaise ?? 0,
        referral_code: reusable.referralCode ?? null,
        enrollment_id: null,
        academic_project_id: null,
        academic_checkout_draft_id: academicCheckoutDraftId,
        reused: true,
        customer: publicCheckoutCustomer(reusable.customer ?? customer),
      };
    }
  }

  if (referral) {
    await claimReferralSlot(referral);
  }

  const receipt = input.receipt || generateReceipt();
  const razorpay = getRazorpay();

  let razorpayOrder: Orders.RazorpayOrder;
  try {
    razorpayOrder = await razorpay.orders.create({
      amount,
      currency: input.currency,
      receipt,
      notes: {
        purpose,
        item_id: note(item.id),
        item_name: note(item.name),
        item_code: note(item.code),
        customer_name: note(customer.name),
        customer_email: note(customer.email),
        customer_phone: note(customer.phone),
        referral_code: note(referral?.code),
        discount_paise: note(String(discount)),
        enrollment_id: note(enrollmentId),
        academic_project_id: note(academicProjectId),
        academic_checkout_draft_id: note(academicCheckoutDraftId),
      },
    });
  } catch (error) {
    await releaseReferralSlot(referral?.code);
    throw toHttpError(error);
  }

  try {
    const order = await Order.create({
      razorpayOrderId: razorpayOrder.id,
      enrollmentId,
      academicProjectId,
      academicCheckoutDraftId,
      amount,
      subtotal: item.amount,
      discountPaise: discount,
      referralCode: referral?.code ?? null,
      currency: input.currency,
      receipt,
      purpose,
      item: { id: item.id, name: item.name, code: item.code, tier: item.tier },
      customer: {
        name: customer.name,
        email: customer.email,
        phone: customer.phone,
        college: customer.college ?? null,
      },
      notes,
      ipAddress: meta.ipAddress,
      userAgent: meta.userAgent,
    });

    if (enrollmentId) {
      await Enrollment.updateOne(
        { _id: enrollmentId },
        {
          $set: {
            status: 'awaiting_payment',
            orderId: order._id,
            razorpayOrderId: razorpayOrder.id,
            amountPaise: amount,
            receipt,
          },
        }
      );
    }

    if (academicProjectId) {
      await AcademicProject.updateOne(
        { _id: academicProjectId },
        {
          $set: {
            orderId: order._id,
            razorpayOrderId: razorpayOrder.id,
            receipt,
          },
        }
      );
    }

    if (academicCheckoutDraftId) {
      await attachOrderToAcademicCheckoutDraft({
        draftId: academicCheckoutDraftId,
        orderMongoId: order._id,
        razorpayOrderId: razorpayOrder.id,
        receipt,
      });
    }
  } catch (error) {
    console.error(`Failed to save order ${razorpayOrder.id}:`, error);
    await releaseReferralSlot(referral?.code);
    throw new HttpError(
      503,
      'Could not save your order. Please try again. If money was deducted, contact us with your Razorpay payment ID.'
    );
  }

  return {
    order_id: razorpayOrder.id,
    amount: Number(razorpayOrder.amount),
    currency: razorpayOrder.currency,
    receipt,
    key_id: env.razorpayKeyId as string,
    subtotal: item.amount,
    discount,
    referral_code: referral?.code ?? null,
    enrollment_id: enrollmentId,
    academic_project_id: academicProjectId,
    academic_checkout_draft_id: academicCheckoutDraftId,
    reused: false,
    customer: publicCheckoutCustomer(customer),
  };
}

function signaturesMatch(expectedHex: string, receivedHex: string): boolean {
  const expected = Buffer.from(expectedHex, 'utf8');
  const received = Buffer.from(receivedHex, 'utf8');
  return expected.length === received.length && crypto.timingSafeEqual(expected, received);
}

export function isValidCheckoutSignature(orderId: string, paymentId: string, signature: string): boolean {
  const expected = crypto
    .createHmac('sha256', getRazorpayKeySecret())
    .update(`${orderId}|${paymentId}`)
    .digest('hex');
  return signaturesMatch(expected, signature);
}

function toEmailData(order: HydratedDocument<OrderDoc> | OrderDoc): PaymentEmailData {
  return {
    orderId: order.razorpayOrderId,
    paymentId: order.razorpayPaymentId ?? '',
    receipt: order.receipt,
    amount: order.amount,
    currency: order.currency,
    subtotal: order.subtotal ?? order.amount,
    discountPaise: order.discountPaise ?? 0,
    referralCode: order.referralCode ?? null,
    purpose: order.purpose as PaymentPurpose,
    itemName: order.item?.name ?? PAYMENT_PURPOSE_LABELS[order.purpose as PaymentPurpose],
    itemCode: order.item?.code,
    customer: {
      name: order.customer?.name ?? '',
      email: order.customer?.email ?? '',
      phone: order.customer?.phone ?? '',
      college: order.customer?.college,
    },
    notes: order.notes,
    paidAt: order.paidAt ?? new Date(),
  };
}

async function sendPaymentEmails(orderId: string): Promise<void> {
  if (!env.resendApiKey) {
    console.warn('RESEND_API_KEY not set — payment emails skipped.');
    return;
  }

  const order = await Order.findOneAndUpdate(
    { razorpayOrderId: orderId, status: 'paid', receiptEmailSentAt: null },
    { $set: { receiptEmailSentAt: new Date() } },
    { returnDocument: 'after' }
  );
  if (!order) return;

  const { enrichInvoiceData } = await import('./academic-payment-request.service.js');
  const data = await enrichInvoiceData(order, toEmailData(order));
  const amount = formatMinorAmount(data.amount, data.currency);

  let attachment:
    | { filename: string; content: string; contentType: string }
    | undefined;
  try {
    const pdf = await buildInvoicePdf(data);
    attachment = {
      filename: invoiceFilename(data.receipt),
      content: pdf.toString('base64'),
      contentType: 'application/pdf',
    };
    await Order.updateOne({ _id: order._id }, { $set: { invoicePdfGeneratedAt: new Date() } });
  } catch (error) {
    console.error(`Invoice PDF generation failed for ${orderId}:`, error);
  }

  const result = await sendEmails([
    {
      to: [data.customer.email],
      subject: `Invoice ${data.receipt} · ${amount} paid · TeamGoDevs`,
      html: buildPaymentReceiptEmailHtml(data),
      attachments: attachment ? [attachment] : undefined,
    },
    ...(env.emailPersons.length > 0
      ? [
          {
            to: env.emailPersons,
            replyTo: data.customer.email,
            subject: `Invoice ${data.receipt} · ${amount} from ${data.customer.name}`,
            html: buildPaymentTeamEmailHtml(data),
            attachments: attachment ? [attachment] : undefined,
          },
        ]
      : []),
  ]);

  if (!result.ok) {
    console.error(`Payment emails failed for order ${orderId}:`, result.error);
    await Order.updateOne({ _id: order._id }, { $set: { receiptEmailSentAt: null } });
  }
}

async function syncEnrollmentPaid(order: HydratedDocument<OrderDoc>): Promise<void> {
  if (!order.enrollmentId) return;
  await Enrollment.updateOne(
    { _id: order.enrollmentId },
    {
      $set: {
        status: 'paid',
        paidAt: order.paidAt ?? new Date(),
        amountPaise: order.amount,
        receipt: order.receipt,
        razorpayOrderId: order.razorpayOrderId,
        orderId: order._id,
      },
    }
  );
}

async function syncPaidOrderSideEffects(order: HydratedDocument<OrderDoc>): Promise<void> {
  await syncEnrollmentPaid(order);

  if (order.academicCheckoutDraftId) {
    const academicProjectId = await fulfillAcademicCheckoutOnPaid({
      draftId: String(order.academicCheckoutDraftId),
      orderMongoId: order._id,
      razorpayOrderId: order.razorpayOrderId,
      receipt: order.receipt,
      amountPaise: order.amount,
      paidAt: order.paidAt ?? new Date(),
    });
    if (academicProjectId && String(order.academicProjectId ?? '') !== academicProjectId) {
      await Order.updateOne({ _id: order._id }, { $set: { academicProjectId } });
      order.academicProjectId = academicProjectId as unknown as typeof order.academicProjectId;
    }
  }

  if (order.purpose === 'college-balance') {
    const { syncAcademicBalancePaid } = await import('./academic-payment-request.service.js');
    await syncAcademicBalancePaid(order);
    return;
  }

  if (order.academicProjectId) {
    await syncAcademicAdvancePaid({
      academicProjectId: String(order.academicProjectId),
      orderMongoId: order._id,
      razorpayOrderId: order.razorpayOrderId,
      receipt: order.receipt,
      amountPaise: order.amount,
      paidAt: order.paidAt ?? new Date(),
    });
  }
}

async function markOrderPaid(params: {
  orderId: string;
  paymentId: string;
  signature?: string;
  verifiedBy: 'checkout' | 'webhook' | 'reconcile';
}): Promise<HydratedDocument<OrderDoc> | null> {
  if (!isDatabaseReady()) {
    console.warn(`Database not connected — payment ${params.paymentId} for ${params.orderId} was not recorded.`);
    return null;
  }

  const alreadyPaid = await Order.findOne({ razorpayOrderId: params.orderId, status: 'paid' });
  if (alreadyPaid) {
    if (alreadyPaid.razorpayPaymentId && alreadyPaid.razorpayPaymentId !== params.paymentId) {
      console.warn(
        `Duplicate payment ignored for order ${params.orderId}: existing ${alreadyPaid.razorpayPaymentId}, new ${params.paymentId}`
      );
    }
    await syncPaidOrderSideEffects(alreadyPaid);
    return alreadyPaid;
  }

  const updated = await Order.findOneAndUpdate(
    { razorpayOrderId: params.orderId, status: { $ne: 'paid' } },
    {
      $set: {
        status: 'paid',
        razorpayPaymentId: params.paymentId,
        razorpaySignature: params.signature ?? null,
        paidAt: new Date(),
        verifiedBy: params.verifiedBy,
      },
    },
    { returnDocument: 'after' }
  );

  if (!updated) {
    const exists = await Order.exists({ razorpayOrderId: params.orderId });
    if (!exists) {
      console.warn(`Verified payment ${params.paymentId} for unknown order ${params.orderId} — reconcile in the Razorpay dashboard.`);
    }
    return null;
  }

  await syncPaidOrderSideEffects(updated);

  void sendPaymentEmails(params.orderId).catch((error) =>
    console.error(`Payment email error for order ${params.orderId}:`, error)
  );

  return updated;
}

function isCapturedPayment(payment: { status?: string; captured?: boolean | number } | null | undefined): boolean {
  if (!payment) return false;
  return payment.status === 'captured' || payment.captured === true || payment.captured === 1;
}

async function findCapturedPaymentForOrder(orderId: string) {
  const payments = await getRazorpay().orders.fetchPayments(orderId);
  return payments.items.find((payment) => isCapturedPayment(payment)) ?? null;
}

/**
 * If Razorpay already captured the order, mark our records paid.
 * Covers missed browser verify and webhook signature failures.
 */
export async function reconcileRazorpayOrder(orderId: string): Promise<HydratedDocument<OrderDoc> | null> {
  if (!orderId || !isDatabaseReady()) return null;

  const existing = await Order.findOne({ razorpayOrderId: orderId });
  if (existing?.status === 'paid') {
    await syncPaidOrderSideEffects(existing);
    return existing;
  }

  try {
    const captured = await findCapturedPaymentForOrder(orderId);
    if (!captured?.id) return existing;
    return markOrderPaid({
      orderId,
      paymentId: captured.id,
      verifiedBy: 'reconcile',
    });
  } catch (error) {
    console.error(`Razorpay reconcile failed for ${orderId}:`, error);
    return existing;
  }
}

let lastCollegeReconcileAt = 0;

/** Pull recently captured Razorpay advances into admin / academic records. */
export async function reconcileRecentCollegePayments(): Promise<void> {
  if (!isDatabaseReady()) return;
  if (Date.now() - lastCollegeReconcileAt < 20_000) return;
  lastCollegeReconcileAt = Date.now();

  const cutoff = new Date(Date.now() - 7 * 24 * 60 * 60 * 1000);
  const unpaidOrders = await Order.find({
    status: { $ne: 'paid' },
    purpose: { $in: ['college-advance', 'college-balance'] },
    createdAt: { $gte: cutoff },
    $or: [{ academicProjectId: { $ne: null } }, { academicCheckoutDraftId: { $ne: null } }],
  })
    .select('razorpayOrderId')
    .sort({ createdAt: -1 })
    .limit(40)
    .lean();

  const orderIds = new Set(unpaidOrders.map((order) => order.razorpayOrderId).filter(Boolean));

  const unpaidProjects = await AcademicProject.find({
    status: 'awaiting_advance',
    razorpayOrderId: { $nin: [null, ''] },
    createdAt: { $gte: cutoff },
  })
    .select('razorpayOrderId')
    .sort({ createdAt: -1 })
    .limit(40)
    .lean();

  for (const project of unpaidProjects) {
    if (project.razorpayOrderId) orderIds.add(project.razorpayOrderId);
  }

  const unpaidDrafts = await AcademicCheckoutDraft.find({
    status: { $ne: 'paid' },
    razorpayOrderId: { $nin: [null, ''] },
    createdAt: { $gte: cutoff },
  })
    .select('razorpayOrderId')
    .sort({ createdAt: -1 })
    .limit(40)
    .lean();

  for (const draft of unpaidDrafts) {
    if (draft.razorpayOrderId) orderIds.add(draft.razorpayOrderId);
  }

  try {
    const from = Math.floor((Date.now() - 48 * 60 * 60 * 1000) / 1000);
    const recent = await getRazorpay().payments.all({ from, count: 100 });
    for (const payment of recent.items ?? []) {
      if (!isCapturedPayment(payment) || !payment.order_id) continue;
      const known = await Order.exists({ razorpayOrderId: payment.order_id });
      if (known) orderIds.add(payment.order_id);
    }
  } catch (error) {
    console.error('Could not list recent Razorpay payments for reconcile:', error);
  }

  for (const orderId of orderIds) {
    await reconcileRazorpayOrder(orderId);
  }
}

export async function reconcileCheckoutPayment(input: ReconcilePaymentInput): Promise<{
  order_id: string;
  payment_id: string | null;
  receipt: string | null;
  invoice_token: string | null;
  paid: boolean;
  academic_project_id: string | null;
}> {
  if (input.academicCheckoutDraftId) {
    await getAcademicCheckoutDraft(input.academicCheckoutDraftId, input.checkoutKey);
  } else if (input.academicProjectId) {
    await getAcademicProjectForCheckout(input.academicProjectId, input.checkoutKey);
  }

  const order = await reconcileRazorpayOrder(input.razorpay_order_id);
  if (!order || order.status !== 'paid') {
    return {
      order_id: input.razorpay_order_id,
      payment_id: order?.razorpayPaymentId ?? null,
      receipt: order?.receipt ?? null,
      invoice_token: null,
      paid: false,
      academic_project_id: order?.academicProjectId ? String(order.academicProjectId) : null,
    };
  }

  if (input.academicCheckoutDraftId && String(order.academicCheckoutDraftId ?? '') !== input.academicCheckoutDraftId) {
    throw new HttpError(404, 'Checkout session not found.');
  }
  if (input.academicProjectId && String(order.academicProjectId ?? '') !== input.academicProjectId) {
    throw new HttpError(404, 'Academic project not found.');
  }

  return {
    order_id: order.razorpayOrderId,
    payment_id: order.razorpayPaymentId ?? null,
    receipt: order.receipt,
    invoice_token: createInvoiceDownloadToken(order.razorpayOrderId),
    paid: true,
    academic_project_id: order.academicProjectId ? String(order.academicProjectId) : null,
  };
}

export async function verifyPayment(input: VerifyPaymentInput): Promise<{
  order_id: string;
  payment_id: string;
  receipt: string | null;
  invoice_token: string | null;
}> {
  const { razorpay_order_id, razorpay_payment_id, razorpay_signature } = input;

  if (!isValidCheckoutSignature(razorpay_order_id, razorpay_payment_id, razorpay_signature)) {
    console.warn(`Signature mismatch for order ${razorpay_order_id} / payment ${razorpay_payment_id}.`);
    throw new HttpError(
      400,
      'Payment verification failed. If money was deducted, please contact us with your payment ID.'
    );
  }

  let order = await markOrderPaid({
    orderId: razorpay_order_id,
    paymentId: razorpay_payment_id,
    signature: razorpay_signature,
    verifiedBy: 'checkout',
  });

  if (!order || order.status !== 'paid') {
    order = await reconcileRazorpayOrder(razorpay_order_id);
  }

  if (!order || order.status !== 'paid') {
    throw new HttpError(
      502,
      'Payment was received by Razorpay but could not be recorded yet. Please wait a moment and refresh, or contact us with your payment ID.'
    );
  }

  return {
    order_id: razorpay_order_id,
    payment_id: razorpay_payment_id,
    receipt: order.receipt ?? null,
    invoice_token: createInvoiceDownloadToken(razorpay_order_id),
  };
}

/** Records a failed attempt. A later successful retry on the same order still marks it paid. */
export async function recordPaymentFailure(input: PaymentFailureInput): Promise<void> {
  if (!isDatabaseReady()) return;

  // Do not write razorpayPaymentId on failure — the unique index is reserved for successful captures.
  const previous = await Order.findOneAndUpdate(
    { razorpayOrderId: input.razorpay_order_id, status: { $ne: 'paid' } },
    {
      $set: {
        status: 'failed',
        failure: {
          code: input.code ?? null,
          description: input.description ?? null,
          reason: input.reason ?? null,
          source: input.source ?? null,
          step: input.step ?? null,
        },
      },
    },
    { returnDocument: 'before' }
  );

  if (previous && previous.status !== 'failed') {
    await releaseReferralSlot(previous.referralCode);
  }
}

export async function getOrderStatus(orderId: string) {
  if (!isDatabaseReady()) {
    throw new HttpError(503, 'Order lookup is temporarily unavailable.');
  }

  await reconcileRazorpayOrder(orderId);

  const order = await Order.findOne({ razorpayOrderId: orderId }).lean();
  if (!order) {
    throw new HttpError(404, 'Order not found.');
  }

  // Public status only — never mint invoice_token here (anyone with order_* could download PII).
  // Tokens are issued only from verify-payment after a valid Razorpay signature.
  return {
    order_id: order.razorpayOrderId,
    status: order.status,
    amount: order.amount,
    currency: order.currency,
    receipt: order.receipt,
    item: { name: order.item?.name ?? null, code: order.item?.code ?? null },
    payment_id: order.razorpayPaymentId,
    paid_at: order.paidAt,
    invoice_token: null,
  };
}

export async function getInvoicePdfForOrder(orderId: string): Promise<{ buffer: Buffer; filename: string }> {
  if (!isDatabaseReady()) {
    throw new HttpError(503, 'Invoice download is temporarily unavailable.');
  }

  const order = await Order.findOne({ razorpayOrderId: orderId, status: 'paid' });
  if (!order) {
    throw new HttpError(404, 'Paid invoice not found.');
  }

  const { enrichInvoiceData } = await import('./academic-payment-request.service.js');
  const data = await enrichInvoiceData(order, toEmailData(order));
  const buffer = await buildInvoicePdf(data);
  if (!order.invoicePdfGeneratedAt) {
    await Order.updateOne({ _id: order._id }, { $set: { invoicePdfGeneratedAt: new Date() } });
  }
  return { buffer, filename: invoiceFilename(order.receipt) };
}

export async function resendInvoiceEmail(orderId: string): Promise<void> {
  if (!isDatabaseReady()) {
    throw new HttpError(503, 'Email resend is temporarily unavailable.');
  }
  const order = await Order.findOne({ razorpayOrderId: orderId, status: 'paid' });
  if (!order) throw new HttpError(404, 'Paid order not found.');

  await Order.updateOne({ _id: order._id }, { $set: { receiptEmailSentAt: null } });
  await sendPaymentEmails(orderId);
}

type RazorpayWebhookEvent = {
  event?: string;
  payload?: {
    payment?: {
      entity?: {
        id?: string;
        order_id?: string;
        error_code?: string;
        error_description?: string;
        error_reason?: string;
        error_source?: string;
        error_step?: string;
      };
    };
    order?: {
      entity?: {
        id?: string;
      };
    };
  };
};

export function webhookSecretLooksInvalid(secret: string | undefined): boolean {
  return Boolean(secret && /^https?:\/\//i.test(secret.trim()));
}

export async function handleRazorpayWebhook(rawBody: Buffer, signature: string | undefined): Promise<void> {
  if (!env.razorpayWebhookSecret) {
    throw new HttpError(503, 'Webhook secret is not configured.');
  }
  if (webhookSecretLooksInvalid(env.razorpayWebhookSecret)) {
    console.error(
      'RAZORPAY_WEBHOOK_SECRET looks like a URL. Set the signing secret from Razorpay Dashboard → Settings → Webhooks.'
    );
    throw new HttpError(503, 'Webhook secret is not configured.');
  }

  const expected = crypto.createHmac('sha256', env.razorpayWebhookSecret).update(rawBody).digest('hex');
  if (!signature || !signaturesMatch(expected, signature)) {
    throw new HttpError(400, 'Invalid webhook signature.');
  }

  let event: RazorpayWebhookEvent;
  try {
    event = JSON.parse(rawBody.toString('utf8')) as RazorpayWebhookEvent;
  } catch {
    throw new HttpError(400, 'Invalid webhook payload.');
  }

  const payment = event.payload?.payment?.entity;
  const orderId = payment?.order_id || event.payload?.order?.entity?.id;
  if (!orderId) return;

  switch (event.event) {
    case 'payment.captured':
    case 'order.paid': {
      let paymentId = payment?.id;
      if (!paymentId) {
        const captured = await findCapturedPaymentForOrder(orderId).catch(() => null);
        paymentId = captured?.id;
      }
      if (paymentId) {
        await markOrderPaid({ orderId, paymentId, verifiedBy: 'webhook' });
      } else {
        await reconcileRazorpayOrder(orderId);
      }
      break;
    }
    case 'payment.failed':
      if (payment?.id) {
        await recordPaymentFailure({
          razorpay_order_id: orderId,
          razorpay_payment_id: payment.id,
          code: payment.error_code,
          description: payment.error_description,
          reason: payment.error_reason,
          source: payment.error_source,
          step: payment.error_step,
        });
      }
      break;
    default:
      break;
  }
}
