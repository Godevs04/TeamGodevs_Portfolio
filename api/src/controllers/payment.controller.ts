import type { Request, Response } from 'express';
import {
  createOrder,
  getInvoicePdfForOrder,
  getOrderStatus,
  handleRazorpayWebhook,
  reconcileCheckoutPayment,
  recordPaymentFailure,
  validateReferral,
  verifyPayment,
} from '../services/payment.service.js';
import { headerValue, extractRequestMeta } from '../utils/request-meta.js';
import { verifyInvoiceDownloadToken } from '../utils/signed-token.js';
import {
  createOrderSchema,
  paymentFailureSchema,
  reconcilePaymentSchema,
  validateReferralSchema,
  verifyPaymentSchema,
} from '../validators/payment.schema.js';

export async function createOrderHandler(req: Request, res: Response) {
  const input = createOrderSchema.parse(req.body);
  const order = await createOrder(input, extractRequestMeta(req));
  res.status(201).json({ ok: true, ...order });
}

export async function validateReferralHandler(req: Request, res: Response) {
  const input = validateReferralSchema.parse(req.body);
  const result = await validateReferral(input);
  res.status(200).json(result);
}

export async function verifyPaymentHandler(req: Request, res: Response) {
  const input = verifyPaymentSchema.parse(req.body);
  const result = await verifyPayment(input);
  res.status(200).json({ ok: true, verified: true, ...result });
}

export async function reconcilePaymentHandler(req: Request, res: Response) {
  const input = reconcilePaymentSchema.parse(req.body);
  const result = await reconcileCheckoutPayment(input);
  res.status(200).json({ ok: true, ...result });
}

export async function paymentFailedHandler(req: Request, res: Response) {
  const input = paymentFailureSchema.parse(req.body);
  await recordPaymentFailure(input);
  res.status(200).json({ ok: true });
}

export async function getOrderHandler(req: Request, res: Response) {
  const order = await getOrderStatus(String(req.params.orderId));
  res.status(200).json({ ok: true, order });
}

export async function downloadInvoiceHandler(req: Request, res: Response) {
  const orderId = String(req.params.orderId);
  const token = typeof req.query.token === 'string' ? req.query.token : '';
  const tokenOrderId = verifyInvoiceDownloadToken(token);
  if (tokenOrderId !== orderId) {
    res.status(401).json({ ok: false, message: 'Invalid invoice token.' });
    return;
  }
  const { buffer, filename } = await getInvoicePdfForOrder(orderId);
  res.setHeader('Content-Type', 'application/pdf');
  res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
  res.status(200).send(buffer);
}

export async function razorpayWebhookHandler(req: Request, res: Response) {
  const rawBody = Buffer.isBuffer(req.body) ? req.body : Buffer.from('');
  await handleRazorpayWebhook(rawBody, headerValue(req, 'x-razorpay-signature'));
  res.status(200).json({ ok: true });
}
