import type { Request, Response } from 'express';
import { z } from 'zod';
import {
  ADMIN_COOKIE,
  adminCookieClearOptions,
  adminCookieOptions,
  assertAdminPassword,
  createAdminSessionToken,
  isAdminConfigured,
  parseCookies,
  verifyAdminSessionToken,
} from '../services/admin-auth.service.js';
import {
  enrollmentsToCsv,
  getAdminDashboardStats,
  getEnrollmentAdmin,
  listEnrollmentsAdmin,
  updateEnrollmentAdmin,
} from '../services/enrollment.service.js';
import {
  deleteEnrollmentsAdmin,
  deleteReferralsAdmin,
} from '../services/admin-delete.service.js';
import { getInvoicePdfForOrder, resendInvoiceEmail } from '../services/payment.service.js';
import { adminBulkCodesSchema, adminBulkIdsSchema } from '../validators/admin-delete.schema.js';
import {
  createReferralAdmin,
  deleteReferralAdmin,
  listReferralsAdmin,
  updateReferralAdmin,
} from '../services/offer.service.js';
import { ENROLLMENT_STATUSES } from '../models/Enrollment.js';
import { updateEnrollmentAdminSchema } from '../validators/enrollment.schema.js';
import {
  patchReferralAdminSchema,
  upsertReferralAdminSchema,
} from '../validators/referral-admin.schema.js';
import { Order } from '../models/Order.js';
import { HttpError } from '../utils/http-error.js';

const loginSchema = z.object({
  password: z.string().min(1, 'Password is required').max(200),
});

export async function adminLoginHandler(req: Request, res: Response) {
  const { password } = loginSchema.parse(req.body);
  assertAdminPassword(password);
  const token = createAdminSessionToken();
  res.cookie(ADMIN_COOKIE, token, adminCookieOptions());
  res.status(200).json({ ok: true, admin: true });
}

export async function adminLogoutHandler(_req: Request, res: Response) {
  res.clearCookie(ADMIN_COOKIE, adminCookieClearOptions());
  res.status(200).json({ ok: true });
}

export async function adminMeHandler(req: Request, res: Response) {
  if (!isAdminConfigured()) {
    res.status(503).json({ ok: false, message: 'Admin access is not configured yet.', configured: false });
    return;
  }
  try {
    const cookies = parseCookies(req.headers.cookie);
    verifyAdminSessionToken(cookies[ADMIN_COOKIE]);
    res.status(200).json({ ok: true, admin: true, configured: true });
  } catch {
    res.status(401).json({ ok: false, admin: false, configured: true, message: 'Sign in required.' });
  }
}

export async function adminDashboardHandler(_req: Request, res: Response) {
  const { reconcileRecentCollegePayments } = await import('../services/payment.service.js');
  await reconcileRecentCollegePayments();
  const stats = await getAdminDashboardStats();
  res.status(200).json({ ok: true, stats });
}

export async function adminListEnrollmentsHandler(req: Request, res: Response) {
  const statusRaw = typeof req.query.status === 'string' ? req.query.status : 'all';
  const status =
    statusRaw === 'all' || (ENROLLMENT_STATUSES as readonly string[]).includes(statusRaw)
      ? (statusRaw as (typeof ENROLLMENT_STATUSES)[number] | 'all')
      : 'all';

  const result = await listEnrollmentsAdmin({
    q: typeof req.query.q === 'string' ? req.query.q : undefined,
    status,
    limit: req.query.limit ? Number(req.query.limit) : 50,
    skip: req.query.skip ? Number(req.query.skip) : 0,
  });
  res.status(200).json({ ok: true, ...result });
}

export async function adminGetEnrollmentHandler(req: Request, res: Response) {
  const enrollment = await getEnrollmentAdmin(String(req.params.id));
  res.status(200).json({ ok: true, enrollment });
}

export async function adminUpdateEnrollmentHandler(req: Request, res: Response) {
  const input = updateEnrollmentAdminSchema.parse(req.body);
  const enrollment = await updateEnrollmentAdmin(String(req.params.id), input);
  res.status(200).json({ ok: true, enrollment });
}

export async function adminDeleteEnrollmentHandler(req: Request, res: Response) {
  const result = await deleteEnrollmentsAdmin([String(req.params.id)]);
  res.status(200).json({ ok: true, ...result });
}

export async function adminBulkDeleteEnrollmentsHandler(req: Request, res: Response) {
  const input = adminBulkIdsSchema.parse(req.body);
  const result = await deleteEnrollmentsAdmin(input.ids);
  res.status(200).json({ ok: true, ...result });
}

export async function adminExportEnrollmentsHandler(req: Request, res: Response) {
  const statusRaw = typeof req.query.status === 'string' ? req.query.status : 'all';
  const status =
    statusRaw === 'all' || (ENROLLMENT_STATUSES as readonly string[]).includes(statusRaw)
      ? (statusRaw as (typeof ENROLLMENT_STATUSES)[number] | 'all')
      : 'all';
  const result = await listEnrollmentsAdmin({
    q: typeof req.query.q === 'string' ? req.query.q : undefined,
    status,
    limit: 500,
    skip: 0,
  });
  const csv = enrollmentsToCsv(result.items);
  res.setHeader('Content-Type', 'text/csv; charset=utf-8');
  res.setHeader('Content-Disposition', 'attachment; filename="teamgodevs-students.csv"');
  res.status(200).send(csv);
}

export async function adminResendInvoiceHandler(req: Request, res: Response) {
  const enrollment = await getEnrollmentAdmin(String(req.params.id));
  if (!enrollment.razorpay_order_id) {
    throw new HttpError(400, 'No paid order linked to this enrollment.');
  }
  await resendInvoiceEmail(enrollment.razorpay_order_id);
  res.status(200).json({ ok: true });
}

export async function adminDownloadInvoiceHandler(req: Request, res: Response) {
  const enrollment = await getEnrollmentAdmin(String(req.params.id));
  let orderId = enrollment.razorpay_order_id;
  if (!orderId && enrollment.order_id) {
    const order = await Order.findById(enrollment.order_id).lean();
    orderId = order?.razorpayOrderId ?? null;
  }
  if (!orderId) throw new HttpError(400, 'No paid order linked to this enrollment.');
  const { buffer, filename } = await getInvoicePdfForOrder(orderId);
  res.setHeader('Content-Type', 'application/pdf');
  res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
  res.status(200).send(buffer);
}

export async function adminListReferralsHandler(_req: Request, res: Response) {
  const referrals = await listReferralsAdmin();
  res.status(200).json({ ok: true, referrals });
}

export async function adminCreateReferralHandler(req: Request, res: Response) {
  const input = upsertReferralAdminSchema.parse(req.body);
  const referral = await createReferralAdmin(input);
  res.status(201).json({ ok: true, referral });
}

export async function adminUpdateReferralHandler(req: Request, res: Response) {
  const input = patchReferralAdminSchema.parse(req.body);
  const referral = await updateReferralAdmin(String(req.params.code), input);
  res.status(200).json({ ok: true, referral });
}

export async function adminBulkDeleteReferralsHandler(req: Request, res: Response) {
  const input = adminBulkCodesSchema.parse(req.body);
  const result = await deleteReferralsAdmin(input.codes);
  res.status(200).json({ ok: true, ...result });
}

export async function adminDeleteReferralHandler(req: Request, res: Response) {
  await deleteReferralAdmin(String(req.params.code));
  res.status(200).json({ ok: true });
}
