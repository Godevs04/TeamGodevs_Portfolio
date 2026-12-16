import type { Request, Response } from 'express';
import multer from 'multer';
import {
  ABSTRACT_MAX_BYTES,
  academicProjectsToCsv,
  createAcademicProject,
  getAcademicAbstract,
  getAcademicProjectAdmin,
  getAcademicProjectForCheckout,
  listAcademicProjectsAdmin,
  updateAcademicProjectAdmin,
  ACADEMIC_PROJECT_STATUSES,
} from '../services/academic-project.service.js';
import {
  createAcademicCheckoutDraft,
  getAcademicCheckoutDraft,
} from '../services/academic-checkout.service.js';
import {
  getInvoicePdfForOrder,
  reconcileRecentCollegePayments,
  reconcileRazorpayOrder,
  resendInvoiceEmail,
} from '../services/payment.service.js';
import { deleteAcademicProjectsAdmin } from '../services/admin-delete.service.js';
import { adminBulkIdsSchema } from '../validators/admin-delete.schema.js';
import { updateAcademicProjectAdminSchema } from '../validators/academic-project.schema.js';
import { extractRequestMeta } from '../utils/request-meta.js';
import { HttpError } from '../utils/http-error.js';
import type { AcademicProjectStatus } from '../models/AcademicProject.js';

export const academicAbstractUpload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: ABSTRACT_MAX_BYTES, files: 1 },
  fileFilter: (_req, file, cb) => {
    const ok =
      file.mimetype === 'application/pdf' || file.originalname.toLowerCase().endsWith('.pdf');
    if (!ok) {
      cb(new HttpError(400, 'Abstract must be a PDF file.'));
      return;
    }
    cb(null, true);
  },
}).single('abstract');

export async function createAcademicProjectHandler(req: Request, res: Response) {
  const project = await createAcademicProject(req.body, extractRequestMeta(req), abstractFromRequest(req));
  res.status(201).json({ ok: true, project });
}

function abstractFromRequest(req: Request) {
  return req.file
    ? {
        filename: req.file.originalname || 'abstract.pdf',
        contentType: req.file.mimetype || 'application/pdf',
        size: req.file.size,
        buffer: req.file.buffer,
      }
    : null;
}

export async function createAcademicCheckoutHandler(req: Request, res: Response) {
  const checkout = await createAcademicCheckoutDraft(req.body, extractRequestMeta(req), abstractFromRequest(req));
  res.status(201).json({ ok: true, checkout });
}

export async function getAcademicCheckoutHandler(req: Request, res: Response) {
  const checkoutKey = String(req.query.key ?? '');
  if (!checkoutKey) {
    throw new HttpError(400, 'Checkout key is required.');
  }
  let checkout = await getAcademicCheckoutDraft(String(req.params.id), checkoutKey);
  if (checkout.razorpay_order_id && !checkout.payment.advance_paid) {
    await reconcileRazorpayOrder(checkout.razorpay_order_id);
    checkout = await getAcademicCheckoutDraft(String(req.params.id), checkoutKey);
  }
  res.status(200).json({ ok: true, checkout });
}

export async function getAcademicProjectCheckoutHandler(req: Request, res: Response) {
  const checkoutKey = String(req.query.key ?? '');
  if (!checkoutKey) {
    throw new HttpError(400, 'Checkout key is required.');
  }
  let project = await getAcademicProjectForCheckout(String(req.params.id), checkoutKey);
  if (project.razorpay_order_id && !project.payment.advance_paid) {
    await reconcileRazorpayOrder(project.razorpay_order_id);
    project = await getAcademicProjectForCheckout(String(req.params.id), checkoutKey);
  }
  res.status(200).json({ ok: true, project });
}

export async function adminListAcademicProjectsHandler(req: Request, res: Response) {
  const statusRaw = typeof req.query.status === 'string' ? req.query.status : 'all';
  const status =
    statusRaw === 'all' || (ACADEMIC_PROJECT_STATUSES as readonly string[]).includes(statusRaw)
      ? (statusRaw as AcademicProjectStatus | 'all')
      : 'all';

  const paymentRaw = typeof req.query.payment === 'string' ? req.query.payment : 'all';
  const payment =
    paymentRaw === 'unpaid' || paymentRaw === 'partial' || paymentRaw === 'paid' ? paymentRaw : 'all';

  await reconcileRecentCollegePayments();
  const result = await listAcademicProjectsAdmin({
    q: typeof req.query.q === 'string' ? req.query.q : undefined,
    status,
    payment,
    upcomingDays: req.query.upcomingDays ? Number(req.query.upcomingDays) : 14,
    limit: req.query.limit ? Number(req.query.limit) : 50,
    skip: req.query.skip ? Number(req.query.skip) : 0,
  });
  res.status(200).json({ ok: true, ...result });
}

export async function adminGetAcademicProjectHandler(req: Request, res: Response) {
  const project = await getAcademicProjectAdmin(String(req.params.id));
  res.status(200).json({ ok: true, project });
}

export async function adminUpdateAcademicProjectHandler(req: Request, res: Response) {
  const input = updateAcademicProjectAdminSchema.parse(req.body);
  const project = await updateAcademicProjectAdmin(String(req.params.id), input);
  res.status(200).json({ ok: true, project });
}

export async function adminDeleteAcademicProjectHandler(req: Request, res: Response) {
  const result = await deleteAcademicProjectsAdmin([String(req.params.id)]);
  res.status(200).json({ ok: true, ...result });
}

export async function adminBulkDeleteAcademicProjectsHandler(req: Request, res: Response) {
  const input = adminBulkIdsSchema.parse(req.body);
  const result = await deleteAcademicProjectsAdmin(input.ids);
  res.status(200).json({ ok: true, ...result });
}

export async function adminExportAcademicProjectsHandler(req: Request, res: Response) {
  const statusRaw = typeof req.query.status === 'string' ? req.query.status : 'all';
  const status =
    statusRaw === 'all' || (ACADEMIC_PROJECT_STATUSES as readonly string[]).includes(statusRaw)
      ? (statusRaw as AcademicProjectStatus | 'all')
      : 'all';
  const paymentRaw = typeof req.query.payment === 'string' ? req.query.payment : 'all';
  const payment =
    paymentRaw === 'unpaid' || paymentRaw === 'partial' || paymentRaw === 'paid' ? paymentRaw : 'all';

  await reconcileRecentCollegePayments();
  const result = await listAcademicProjectsAdmin({
    q: typeof req.query.q === 'string' ? req.query.q : undefined,
    status,
    payment,
    limit: 500,
    skip: 0,
  });
  const csv = academicProjectsToCsv(result.items);
  res.setHeader('Content-Type', 'text/csv; charset=utf-8');
  res.setHeader('Content-Disposition', 'attachment; filename="teamgodevs-academic-projects.csv"');
  res.status(200).send(csv);
}

export async function adminDownloadAcademicAbstractHandler(req: Request, res: Response) {
  const file = await getAcademicAbstract(String(req.params.id));
  res.setHeader('Content-Type', file.contentType);
  res.setHeader('Content-Disposition', `attachment; filename="${file.filename.replaceAll('"', '')}"`);
  res.status(200).send(file.buffer);
}

export async function adminDownloadAcademicInvoiceHandler(req: Request, res: Response) {
  const project = await getAcademicProjectAdmin(String(req.params.id));
  if (!project.razorpay_order_id) {
    throw new HttpError(404, 'No advance invoice for this project yet.');
  }
  const { buffer, filename } = await getInvoicePdfForOrder(project.razorpay_order_id);
  res.setHeader('Content-Type', 'application/pdf');
  res.setHeader('Content-Disposition', `attachment; filename="${filename.replaceAll('"', '')}"`);
  res.status(200).send(buffer);
}

export async function adminResendAcademicInvoiceHandler(req: Request, res: Response) {
  const project = await getAcademicProjectAdmin(String(req.params.id));
  if (!project.razorpay_order_id) {
    throw new HttpError(404, 'No advance invoice for this project yet.');
  }
  await resendInvoiceEmail(project.razorpay_order_id);
  res.status(200).json({ ok: true });
}
