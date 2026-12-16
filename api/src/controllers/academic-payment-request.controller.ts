import type { Request, Response } from 'express';
import { z } from 'zod';
import {
  createAcademicPaymentRequestAdmin,
  createBalancePaymentOrder,
  getAcademicOrderInvoicePdf,
  getConsolidatedInvoicePdf,
  getPublicAcademicPaymentRequest,
  listAcademicPaymentRequestsAdmin,
  reconcileBalancePayment,
  resendAcademicPaymentRequestAdmin,
} from '../services/academic-payment-request.service.js';
import { reconcileRecentCollegePayments } from '../services/payment.service.js';
import { extractRequestMeta } from '../utils/request-meta.js';
import { HttpError } from '../utils/http-error.js';

const createSchema = z.object({
  amountInr: z.coerce.number().positive(),
  sendEmail: z.boolean().optional().default(false),
});

const reconcileSchema = z.object({
  razorpay_order_id: z.string().trim().min(1),
});

export async function adminListAcademicPaymentRequestsHandler(req: Request, res: Response) {
  await reconcileRecentCollegePayments();
  const result = await listAcademicPaymentRequestsAdmin(String(req.params.id));
  res.status(200).json({ ok: true, ...result });
}

export async function adminCreateAcademicPaymentRequestHandler(req: Request, res: Response) {
  const input = createSchema.parse(req.body);
  const request = await createAcademicPaymentRequestAdmin(String(req.params.id), {
    amountInr: input.amountInr,
    sendEmail: input.sendEmail,
  });
  res.status(201).json({ ok: true, request });
}

export async function adminResendAcademicPaymentRequestHandler(req: Request, res: Response) {
  const request = await resendAcademicPaymentRequestAdmin(String(req.params.id), String(req.params.requestId));
  res.status(200).json({ ok: true, request });
}

export async function adminDownloadAcademicOrderInvoiceHandler(req: Request, res: Response) {
  const { buffer, filename } = await getAcademicOrderInvoicePdf(String(req.params.id), String(req.params.orderId));
  res.setHeader('Content-Type', 'application/pdf');
  res.setHeader('Content-Disposition', `attachment; filename="${filename.replaceAll('"', '')}"`);
  res.status(200).send(buffer);
}

export async function adminDownloadConsolidatedInvoiceHandler(req: Request, res: Response) {
  const { buffer, filename } = await getConsolidatedInvoicePdf(String(req.params.id));
  res.setHeader('Content-Type', 'application/pdf');
  res.setHeader('Content-Disposition', `attachment; filename="${filename.replaceAll('"', '')}"`);
  res.status(200).send(buffer);
}

export async function getAcademicPaymentRequestHandler(req: Request, res: Response) {
  const request = await getPublicAcademicPaymentRequest(String(req.params.token));
  res.status(200).json({ ok: true, request });
}

export async function createAcademicPaymentRequestOrderHandler(req: Request, res: Response) {
  const order = await createBalancePaymentOrder(String(req.params.token), extractRequestMeta(req));
  res.status(201).json({ ok: true, ...order });
}

export async function reconcileAcademicPaymentRequestHandler(req: Request, res: Response) {
  const input = reconcileSchema.parse(req.body);
  if (!input.razorpay_order_id) throw new HttpError(400, 'razorpay_order_id is required.');
  const result = await reconcileBalancePayment(String(req.params.token), input.razorpay_order_id);
  res.status(200).json({ ok: true, ...result });
}
