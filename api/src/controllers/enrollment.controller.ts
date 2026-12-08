import type { Request, Response } from 'express';
import {
  createEnrollment,
  getEnrollmentForCheckout,
  resumeEnrollment,
} from '../services/enrollment.service.js';
import { extractRequestMeta } from '../utils/request-meta.js';
import { createEnrollmentSchema, resumeEnrollmentSchema } from '../validators/enrollment.schema.js';

export async function createEnrollmentHandler(req: Request, res: Response) {
  const input = createEnrollmentSchema.parse(req.body);
  const enrollment = await createEnrollment(input, extractRequestMeta(req));
  res.status(201).json({ ok: true, enrollment });
}

export async function getEnrollmentHandler(req: Request, res: Response) {
  const enrollmentId = String(req.params.enrollmentId);
  const checkoutKey = String(req.query.key ?? '');
  if (!checkoutKey) {
    res.status(400).json({ ok: false, message: 'Checkout key is required.' });
    return;
  }
  const enrollment = await getEnrollmentForCheckout(enrollmentId, checkoutKey);
  res.status(200).json({ ok: true, enrollment });
}

export async function resumeEnrollmentHandler(req: Request, res: Response) {
  const input = resumeEnrollmentSchema.parse(req.body);
  const enrollment = await resumeEnrollment(input);
  res.status(200).json({ ok: true, enrollment });
}
