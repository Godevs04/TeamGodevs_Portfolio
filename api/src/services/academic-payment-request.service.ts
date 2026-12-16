import crypto from 'node:crypto';
import { Types, type HydratedDocument } from 'mongoose';
import { env } from '../config/env.js';
import { isDatabaseReady } from '../config/db.js';
import { getRazorpay } from '../config/razorpay.js';
import { MIN_ORDER_AMOUNT_PAISE } from '../constants/catalog.js';
import { COLLEGE_PACKAGE_INR } from '../constants/college-pricing.js';
import { AcademicPaymentRequest, type AcademicPaymentRequestDoc } from '../models/AcademicPaymentRequest.js';
import { AcademicProject, type AcademicProjectDoc } from '../models/AcademicProject.js';
import { Order, type OrderDoc } from '../models/Order.js';
import {
  buildBalancePaymentRequestEmailHtml,
  type PaymentBalanceLine,
  type PaymentEmailData,
} from '../templates/payment-emails.js';
import { SITE_URL } from '../templates/layout.js';
import { HttpError } from '../utils/http-error.js';
import { formatMinorAmount } from '../utils/pricing.js';
import type { VisitorMeta } from '../utils/request-meta.js';
import { createInvoiceDownloadToken } from '../utils/signed-token.js';
import { sendEmails } from './email.service.js';
import { buildInvoicePdf, invoiceFilename } from './invoice-pdf.service.js';

function requireDb() {
  if (!isDatabaseReady()) {
    throw new HttpError(503, 'Payments are temporarily unavailable. Please try again shortly.');
  }
}

function hashToken(token: string): string {
  return crypto.createHash('sha256').update(token).digest('hex');
}

function publicSiteUrl(): string {
  if (!env.isProduction) return env.corsOrigins[0] ?? 'http://localhost:8080';
  return SITE_URL;
}

export function balancePayUrl(token: string): string {
  return `${publicSiteUrl()}/pay/balance/${encodeURIComponent(token)}`;
}

function inrFromPaise(paise: number): number {
  return Math.round(paise) / 100;
}

function packageInr(doc: AcademicProjectDoc): number {
  return doc.payment?.amountAgreedInr ?? COLLEGE_PACKAGE_INR;
}

function receivedInr(doc: AcademicProjectDoc): number {
  return doc.payment?.amountReceivedInr ?? 0;
}

function balanceInr(doc: AcademicProjectDoc): number {
  return Math.max(0, packageInr(doc) - receivedInr(doc));
}

function assertCollectable(doc: AcademicProjectDoc) {
  if (doc.status === 'cancelled') {
    throw new HttpError(400, 'This project is cancelled, so a payment link cannot be created.');
  }
  if (balanceInr(doc) < 1) {
    throw new HttpError(400, 'This project is already paid in full.');
  }
}

async function loadProject(id: string): Promise<AcademicProjectDoc> {
  if (!Types.ObjectId.isValid(id)) throw new HttpError(404, 'Academic project not found.');
  requireDb();
  const doc = await AcademicProject.findById(id);
  if (!doc) throw new HttpError(404, 'Academic project not found.');
  return doc.toObject() as AcademicProjectDoc;
}

function whatsappText(doc: AcademicProjectDoc, amountInr: number, payUrl: string): string {
  const remainingAfter = Math.max(0, balanceInr(doc) - amountInr);
  return [
    `Hi ${doc.student?.name ?? ''}, this is TeamGoDevs.`,
    `Please pay ${formatMinorAmount(amountInr * 100, 'INR')} towards ${doc.project?.title ?? 'your college project'}.`,
    `Package ${formatMinorAmount(packageInr(doc) * 100, 'INR')} · already paid ${formatMinorAmount(receivedInr(doc) * 100, 'INR')} · this payment ${formatMinorAmount(amountInr * 100, 'INR')} · remaining after ${formatMinorAmount(remainingAfter * 100, 'INR')}.`,
    `Pay here: ${payUrl}`,
  ].join('\n');
}

function publicRequestView(doc: AcademicProjectDoc, request: AcademicPaymentRequestDoc) {
  const payUrl = balancePayUrl(request.token);
  return {
    id: String(request._id),
    amount_inr: request.amountInr,
    status: request.status,
    pay_url: payUrl,
    whatsapp_text: whatsappText(doc, request.amountInr, payUrl),
    created_at: request.createdAt ? new Date(request.createdAt).toISOString() : null,
    email_sent_at: request.emailSentAt ? new Date(request.emailSentAt).toISOString() : null,
  };
}

export async function listAcademicPaymentRequestsAdmin(projectId: string) {
  const project = await loadProject(projectId);
  const [open, orders] = await Promise.all([
    AcademicPaymentRequest.findOne({ academicProjectId: project._id, status: 'open' }).sort({ createdAt: -1 }),
    Order.find({ academicProjectId: project._id, status: 'paid' }).sort({ paidAt: 1, createdAt: 1 }).lean(),
  ]);

  return {
    open: open ? publicRequestView(project, open.toObject() as AcademicPaymentRequestDoc) : null,
    payments: orders.map((order) => ({
      order_id: String(order._id),
      razorpay_order_id: order.razorpayOrderId,
      receipt: order.receipt,
      amount_inr: inrFromPaise(order.amount),
      purpose: order.purpose,
      label: order.item?.name ?? order.purpose,
      paid_at: order.paidAt ? new Date(order.paidAt).toISOString() : null,
    })),
    fully_paid: balanceInr(project) <= 0 && receivedInr(project) > 0,
    package_inr: packageInr(project),
    received_inr: receivedInr(project),
    balance_inr: balanceInr(project),
  };
}

async function sendPaymentRequestEmail(project: AcademicProjectDoc, request: AcademicPaymentRequestDoc) {
  if (!env.resendApiKey) {
    throw new HttpError(503, 'Email is not configured, so the payment link could not be sent.');
  }
  const payUrl = balancePayUrl(request.token);
  const remainingAfter = Math.max(0, balanceInr(project) - request.amountInr);
  const amount = formatMinorAmount(request.amountInr * 100, 'INR');
  const result = await sendEmails([
    {
      to: [project.student!.email],
      subject: `Payment request · ${amount} · ${project.project!.title}`,
      html: buildBalancePaymentRequestEmailHtml({
        name: project.student!.name,
        projectTitle: project.project!.title,
        amountInr: request.amountInr,
        packageInr: packageInr(project),
        receivedInr: receivedInr(project),
        remainingAfterInr: remainingAfter,
        payUrl,
      }),
    },
  ]);
  if (!result.ok) {
    throw new HttpError(502, 'The payment link was created, but the email could not be sent.');
  }
  await AcademicPaymentRequest.updateOne({ _id: request._id }, { $set: { emailSentAt: new Date() } });
}

export async function createAcademicPaymentRequestAdmin(
  projectId: string,
  input: { amountInr: number; sendEmail: boolean }
) {
  const project = await loadProject(projectId);
  assertCollectable(project);

  const amountInr = Math.round(input.amountInr);
  if (!Number.isFinite(amountInr) || amountInr < 1) {
    throw new HttpError(400, 'Enter a payment amount of at least ₹1.');
  }
  if (amountInr > balanceInr(project)) {
    throw new HttpError(400, `Amount cannot exceed the remaining balance of ₹${balanceInr(project)}.`);
  }

  await AcademicPaymentRequest.updateMany(
    { academicProjectId: project._id, status: 'open' },
    { $set: { status: 'cancelled' } }
  );

  const token = crypto.randomBytes(24).toString('base64url');
  const created = await AcademicPaymentRequest.create({
    academicProjectId: project._id,
    amountInr,
    token,
    tokenHash: hashToken(token),
    status: 'open',
  });

  if (input.sendEmail) {
    await sendPaymentRequestEmail(project, created.toObject() as AcademicPaymentRequestDoc);
  }

  const fresh = await AcademicPaymentRequest.findById(created._id);
  return publicRequestView(project, (fresh ?? created).toObject() as AcademicPaymentRequestDoc);
}

export async function resendAcademicPaymentRequestAdmin(projectId: string, requestId: string) {
  const project = await loadProject(projectId);
  if (!Types.ObjectId.isValid(requestId)) throw new HttpError(404, 'Payment link not found.');
  const request = await AcademicPaymentRequest.findOne({
    _id: requestId,
    academicProjectId: project._id,
    status: 'open',
  });
  if (!request) throw new HttpError(404, 'No open payment link to resend.');
  if (request.amountInr > balanceInr(project)) {
    throw new HttpError(400, 'This link is higher than the remaining balance. Generate a new link.');
  }
  await sendPaymentRequestEmail(project, request.toObject() as AcademicPaymentRequestDoc);
  return publicRequestView(project, request.toObject() as AcademicPaymentRequestDoc);
}

async function findRequestByToken(token: string) {
  requireDb();
  const trimmed = token.trim();
  if (trimmed.length < 16 || trimmed.length > 80) {
    throw new HttpError(404, 'Payment link not found.');
  }
  const request = await AcademicPaymentRequest.findOne({ tokenHash: hashToken(trimmed) });
  if (!request) throw new HttpError(404, 'Payment link not found.');
  const project = await AcademicProject.findById(request.academicProjectId);
  if (!project) throw new HttpError(404, 'Payment link not found.');
  return { request, project };
}

export async function getPublicAcademicPaymentRequest(token: string) {
  const { request, project } = await findRequestByToken(token);
  if (request.status === 'open' && request.razorpayOrderId) {
    const { reconcileRazorpayOrder } = await import('./payment.service.js');
    await reconcileRazorpayOrder(request.razorpayOrderId);
  }
  const fresh = await AcademicPaymentRequest.findById(request._id);
  const current = fresh ?? request;
  const latestProject = (await AcademicProject.findById(project._id)) ?? project;
  const status =
    current.status === 'open' && current.amountInr > balanceInr(latestProject.toObject() as AcademicProjectDoc)
      ? 'cancelled'
      : current.status;
  const paidOrder =
    current.status === 'paid' && current.orderId
      ? await Order.findById(current.orderId).select('receipt razorpayOrderId').lean()
      : null;

  return {
    status,
    student_name: latestProject.student?.name ?? '',
    project_title: latestProject.project?.title ?? '',
    amount_inr: current.amountInr,
    package_inr: packageInr(latestProject.toObject() as AcademicProjectDoc),
    received_inr: receivedInr(latestProject.toObject() as AcademicProjectDoc),
    balance_inr: balanceInr(latestProject.toObject() as AcademicProjectDoc),
    remaining_after_inr: Math.max(
      0,
      balanceInr(latestProject.toObject() as AcademicProjectDoc) - (status === 'paid' ? 0 : current.amountInr)
    ),
    receipt: paidOrder?.receipt ?? null,
    razorpay_order_id: paidOrder?.razorpayOrderId ?? null,
    invoice_token:
      current.status === 'paid' && paidOrder?.razorpayOrderId
        ? createInvoiceDownloadToken(paidOrder.razorpayOrderId)
        : null,
  };
}

function generateReceipt(): string {
  return `rcpt_${Date.now().toString(36)}_${crypto.randomBytes(4).toString('hex')}`;
}

export async function createBalancePaymentOrder(token: string, meta: VisitorMeta) {
  const { request, project } = await findRequestByToken(token);
  if (request.status === 'paid') {
    throw new HttpError(409, 'This payment link has already been paid.');
  }
  if (request.status !== 'open') {
    throw new HttpError(409, 'This payment link is no longer active. Ask TeamGoDevs for a new link.');
  }
  const projectDoc = project.toObject() as AcademicProjectDoc;
  if (request.amountInr > balanceInr(projectDoc)) {
    throw new HttpError(409, 'This payment is higher than the remaining balance. Ask TeamGoDevs for a new link.');
  }

  const amount = Math.round(request.amountInr * 100);
  if (amount < MIN_ORDER_AMOUNT_PAISE) {
    throw new HttpError(400, 'Minimum payment amount is ₹1.');
  }
  if (amount > env.paymentMaxAmountInr * 100) {
    throw new HttpError(400, 'This payment is above the online payment limit.');
  }

  const cutoff = new Date(Date.now() - env.orderReuseTtlMinutes * 60 * 1000);
  const reusable = await Order.findOne({
    academicPaymentRequestId: request._id,
    purpose: 'college-balance',
    status: { $in: ['created', 'failed'] },
    amount,
    createdAt: { $gte: cutoff },
  }).sort({ createdAt: -1 });

  if (reusable) {
    await AcademicPaymentRequest.updateOne(
      { _id: request._id },
      { $set: { orderId: reusable._id, razorpayOrderId: reusable.razorpayOrderId } }
    );
    return {
      order_id: reusable.razorpayOrderId,
      amount: reusable.amount,
      currency: reusable.currency,
      receipt: reusable.receipt,
      key_id: env.razorpayKeyId as string,
      subtotal: reusable.subtotal ?? reusable.amount,
      discount: 0,
      referral_code: null,
      enrollment_id: null,
      academic_project_id: String(project._id),
      academic_checkout_draft_id: null,
      reused: true,
      customer: {
        name: reusable.customer?.name ?? project.student!.name,
        email: reusable.customer?.email ?? project.student!.email,
        phone: reusable.customer?.phone ?? project.student!.phone,
      },
    };
  }

  const receipt = generateReceipt();
  const student = project.student!;
  const title = project.project!.title;
  let razorpayOrder;
  try {
    razorpayOrder = await getRazorpay().orders.create({
      amount,
      currency: 'INR',
      receipt,
      notes: {
        purpose: 'college-balance',
        academic_project_id: String(project._id),
        payment_request_id: String(request._id),
        customer_name: student.name.slice(0, 256),
        customer_email: student.email.slice(0, 256),
        customer_phone: student.phone.slice(0, 256),
        item_name: `Balance — ${title}`.slice(0, 256),
      },
    });
  } catch (error) {
    console.error('Could not create Razorpay balance order:', error);
    throw new HttpError(502, 'Could not start the payment. Please try again.');
  }

  const order = await Order.create({
    razorpayOrderId: razorpayOrder.id,
    academicProjectId: project._id,
    academicPaymentRequestId: request._id,
    amount,
    subtotal: amount,
    discountPaise: 0,
    currency: 'INR',
    receipt,
    purpose: 'college-balance',
    item: {
      id: String(project._id),
      name: `Balance — ${title}`.slice(0, 200),
      code: 'BALANCE',
      tier: null,
    },
    customer: {
      name: student.name,
      email: student.email,
      phone: student.phone,
      college: [student.college, student.course, student.yearOrSemester].filter(Boolean).join(' · '),
    },
    notes: `College balance for: ${title}`,
    ipAddress: meta.ipAddress,
    userAgent: meta.userAgent,
  });

  await AcademicPaymentRequest.updateOne(
    { _id: request._id, status: 'open' },
    { $set: { orderId: order._id, razorpayOrderId: order.razorpayOrderId } }
  );

  return {
    order_id: order.razorpayOrderId,
    amount: order.amount,
    currency: order.currency,
    receipt: order.receipt,
    key_id: env.razorpayKeyId as string,
    subtotal: order.amount,
    discount: 0,
    referral_code: null,
    enrollment_id: null,
    academic_project_id: String(project._id),
    academic_checkout_draft_id: null,
    reused: false,
    customer: {
      name: student.name,
      email: student.email,
      phone: student.phone,
    },
  };
}

export async function reconcileBalancePayment(token: string, razorpayOrderId: string) {
  const { request } = await findRequestByToken(token);
  if (request.razorpayOrderId && request.razorpayOrderId !== razorpayOrderId) {
    const order = await Order.findOne({ razorpayOrderId, academicPaymentRequestId: request._id });
    if (!order) throw new HttpError(404, 'Payment link not found.');
  } else if (!request.razorpayOrderId) {
    const order = await Order.findOne({ razorpayOrderId, academicPaymentRequestId: request._id });
    if (!order) throw new HttpError(404, 'Payment link not found.');
  }

  const { reconcileRazorpayOrder } = await import('./payment.service.js');
  const { createInvoiceDownloadToken } = await import('../utils/signed-token.js');
  const order = await reconcileRazorpayOrder(razorpayOrderId);
  if (!order || order.status !== 'paid') {
    return {
      order_id: razorpayOrderId,
      payment_id: order?.razorpayPaymentId ?? null,
      receipt: order?.receipt ?? null,
      invoice_token: null,
      paid: false,
    };
  }
  if (String(order.academicPaymentRequestId ?? '') !== String(request._id)) {
    throw new HttpError(404, 'Payment link not found.');
  }
  return {
    order_id: order.razorpayOrderId,
    payment_id: order.razorpayPaymentId ?? null,
    receipt: order.receipt,
    invoice_token: createInvoiceDownloadToken(order.razorpayOrderId),
    paid: true,
  };
}

/**
 * Credit a captured balance payment once. Safe to call again from verify, webhook, and reconcile.
 */
export async function syncAcademicBalancePaid(order: HydratedDocument<OrderDoc>): Promise<void> {
  if (!order.academicPaymentRequestId || !order.academicProjectId) return;
  requireDb();

  const amountInr = inrFromPaise(order.amount);
  const claimed = await AcademicPaymentRequest.findOneAndUpdate(
    {
      _id: order.academicPaymentRequestId,
      status: { $in: ['open', 'cancelled'] },
    },
    {
      $set: {
        status: 'paid',
        orderId: order._id,
        razorpayOrderId: order.razorpayOrderId,
        paidAt: order.paidAt ?? new Date(),
      },
    },
    { returnDocument: 'after' }
  );

  if (!claimed) return;

  await AcademicProject.updateOne(
    { _id: order.academicProjectId },
    { $inc: { 'payment.amountReceivedInr': amountInr } }
  );
}

async function paidLines(projectId: Types.ObjectId): Promise<PaymentBalanceLine[]> {
  const orders = await Order.find({ academicProjectId: projectId, status: 'paid' })
    .sort({ paidAt: 1, createdAt: 1 })
    .lean();
  return orders.map((order) => ({
    label: order.purpose === 'college-advance' ? 'Advance' : order.item?.name ?? 'Payment',
    amountPaise: order.amount,
    receipt: order.receipt,
    paidAt: order.paidAt ? new Date(order.paidAt).toISOString() : null,
  }));
}

export async function enrichInvoiceData(
  order: OrderDoc,
  data: PaymentEmailData
): Promise<PaymentEmailData> {
  if (order.purpose !== 'college-balance' && order.purpose !== 'college-advance') return data;
  if (!order.academicProjectId) return data;
  const project = await AcademicProject.findById(order.academicProjectId).lean();
  if (!project) return data;

  const agreed = project.payment?.amountAgreedInr ?? COLLEGE_PACKAGE_INR;
  const received = project.payment?.amountReceivedInr ?? 0;
  const thisInr = inrFromPaise(order.amount);
  const previouslyPaid = Math.max(0, received - (order.purpose === 'college-balance' ? thisInr : 0));
  const remaining = Math.max(0, agreed - received);

  return {
    ...data,
    balance: {
      kind: remaining <= 0 && order.purpose === 'college-balance' ? 'installment' : 'installment',
      packagePaise: Math.round(agreed * 100),
      previouslyPaidPaise: Math.round((order.purpose === 'college-advance' ? 0 : previouslyPaid) * 100),
      remainingPaise: Math.round(remaining * 100),
      totalPaidPaise: Math.round(received * 100),
    },
  };
}

export async function buildConsolidatedInvoiceData(projectId: string): Promise<PaymentEmailData> {
  const project = await loadProject(projectId);
  if (balanceInr(project) > 0 || receivedInr(project) <= 0) {
    throw new HttpError(404, 'Consolidated invoice is available after the package is paid in full.');
  }
  const lines = await paidLines(project._id);
  const last = await Order.findOne({ academicProjectId: project._id, status: 'paid' }).sort({ paidAt: -1 });
  const totalPaise = Math.round(receivedInr(project) * 100);
  return {
    orderId: '—',
    paymentId: '—',
    receipt: `STMT-${String(project._id).slice(-8).toUpperCase()}`,
    amount: totalPaise,
    currency: 'INR',
    subtotal: totalPaise,
    discountPaise: 0,
    purpose: 'college-balance',
    itemName: `College project — ${project.project?.title ?? 'Academic project'}`,
    itemCode: 'PAID IN FULL',
    customer: {
      name: project.student?.name ?? '',
      email: project.student?.email ?? '',
      phone: project.student?.phone ?? '',
      college: project.student?.college ?? null,
    },
    notes: null,
    paidAt: last?.paidAt ?? new Date(),
    balance: {
      kind: 'consolidated',
      packagePaise: Math.round(packageInr(project) * 100),
      previouslyPaidPaise: 0,
      remainingPaise: 0,
      totalPaidPaise: totalPaise,
      lines,
    },
  };
}

export async function getConsolidatedInvoicePdf(projectId: string) {
  const data = await buildConsolidatedInvoiceData(projectId);
  const buffer = await buildInvoicePdf(data);
  return { buffer, filename: invoiceFilename(data.receipt) };
}

export async function getAcademicOrderInvoicePdf(projectId: string, orderId: string) {
  if (!Types.ObjectId.isValid(projectId) || !Types.ObjectId.isValid(orderId)) {
    throw new HttpError(404, 'Invoice not found.');
  }
  requireDb();
  const order = await Order.findOne({
    _id: orderId,
    academicProjectId: projectId,
    status: 'paid',
  });
  if (!order) throw new HttpError(404, 'Invoice not found.');
  const { getInvoicePdfForOrder } = await import('./payment.service.js');
  return getInvoicePdfForOrder(order.razorpayOrderId);
}

