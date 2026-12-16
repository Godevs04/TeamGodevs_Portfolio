import { Router } from 'express';
import {
  adminCreateReferralHandler,
  adminDashboardHandler,
  adminBulkDeleteEnrollmentsHandler,
  adminBulkDeleteReferralsHandler,
  adminDeleteEnrollmentHandler,
  adminDeleteReferralHandler,
  adminDownloadInvoiceHandler,
  adminExportEnrollmentsHandler,
  adminGetEnrollmentHandler,
  adminListEnrollmentsHandler,
  adminListReferralsHandler,
  adminLoginHandler,
  adminLogoutHandler,
  adminMeHandler,
  adminResendInvoiceHandler,
  adminUpdateEnrollmentHandler,
  adminUpdateReferralHandler,
} from '../controllers/admin.controller.js';
import {
  academicAbstractUpload,
  adminBulkDeleteAcademicProjectsHandler,
  adminDeleteAcademicProjectHandler,
  adminDownloadAcademicAbstractHandler,
  adminDownloadAcademicInvoiceHandler,
  adminExportAcademicProjectsHandler,
  adminGetAcademicProjectHandler,
  adminListAcademicProjectsHandler,
  adminResendAcademicInvoiceHandler,
  adminUpdateAcademicProjectHandler,
  createAcademicCheckoutHandler,
  createAcademicProjectHandler,
  getAcademicCheckoutHandler,
  getAcademicProjectCheckoutHandler,
} from '../controllers/academic-project.controller.js';
import {
  adminCreateAcademicPaymentRequestHandler,
  adminDownloadAcademicOrderInvoiceHandler,
  adminDownloadConsolidatedInvoiceHandler,
  adminListAcademicPaymentRequestsHandler,
  adminResendAcademicPaymentRequestHandler,
  createAcademicPaymentRequestOrderHandler,
  getAcademicPaymentRequestHandler,
  reconcileAcademicPaymentRequestHandler,
} from '../controllers/academic-payment-request.controller.js';
import { submitContact } from '../controllers/contact.controller.js';
import {
  createEnrollmentHandler,
  getEnrollmentHandler,
  resumeEnrollmentHandler,
} from '../controllers/enrollment.controller.js';
import { getGeo } from '../controllers/geo.controller.js';
import { getHealth } from '../controllers/health.controller.js';
import { listLaunchOffers } from '../controllers/offer.controller.js';
import {
  createOrderHandler,
  downloadInvoiceHandler,
  getOrderHandler,
  paymentFailedHandler,
  reconcilePaymentHandler,
  validateReferralHandler,
  verifyPaymentHandler,
} from '../controllers/payment.controller.js';
import { requireAdmin } from '../middleware/require-admin.js';
import { adminLoginLimiter, contactLimiter, paymentLimiter } from '../middleware/rate-limiters.js';
import { HttpError } from '../utils/http-error.js';
import type { NextFunction, Request, Response } from 'express';

export const apiRouter = Router();

apiRouter.get('/health', getHealth);

apiRouter.get('/geo', getGeo);
apiRouter.post('/contact', contactLimiter, submitContact);

apiRouter.post(
  '/academic-projects/checkout',
  contactLimiter,
  (req: Request, res: Response, next: NextFunction) => {
    academicAbstractUpload(req, res, (error: unknown) => {
      if (!error) {
        next();
        return;
      }
      if (error instanceof HttpError) {
        next(error);
        return;
      }
      const message =
        typeof error === 'object' && error && 'code' in error && (error as { code?: string }).code === 'LIMIT_FILE_SIZE'
          ? 'Abstract PDF must be 5 MB or smaller.'
          : 'Could not process the uploaded file.';
      next(new HttpError(400, message));
    });
  },
  createAcademicCheckoutHandler
);
apiRouter.get('/academic-checkout/:id', paymentLimiter, getAcademicCheckoutHandler);

apiRouter.post(
  '/academic-projects',
  contactLimiter,
  (req: Request, res: Response, next: NextFunction) => {
    academicAbstractUpload(req, res, (error: unknown) => {
      if (!error) {
        next();
        return;
      }
      if (error instanceof HttpError) {
        next(error);
        return;
      }
      const message =
        typeof error === 'object' && error && 'code' in error && (error as { code?: string }).code === 'LIMIT_FILE_SIZE'
          ? 'Abstract PDF must be 5 MB or smaller.'
          : 'Could not process the uploaded file.';
      next(new HttpError(400, message));
    });
  },
  createAcademicProjectHandler
);
apiRouter.get('/academic-projects/:id', paymentLimiter, getAcademicProjectCheckoutHandler);

apiRouter.get('/offers', listLaunchOffers);
apiRouter.post('/validate-referral', paymentLimiter, validateReferralHandler);
apiRouter.post('/create-order', paymentLimiter, createOrderHandler);
apiRouter.post('/verify-payment', paymentLimiter, verifyPaymentHandler);
apiRouter.post('/reconcile-payment', paymentLimiter, reconcilePaymentHandler);
apiRouter.post('/payment-failed', paymentLimiter, paymentFailedHandler);
apiRouter.get('/orders/:orderId', paymentLimiter, getOrderHandler);
apiRouter.get('/orders/:orderId/invoice.pdf', paymentLimiter, downloadInvoiceHandler);

apiRouter.get('/academic-payment-requests/:token', paymentLimiter, getAcademicPaymentRequestHandler);
apiRouter.post('/academic-payment-requests/:token/order', paymentLimiter, createAcademicPaymentRequestOrderHandler);
apiRouter.post(
  '/academic-payment-requests/:token/reconcile',
  paymentLimiter,
  reconcileAcademicPaymentRequestHandler
);

apiRouter.post('/enrollments', paymentLimiter, createEnrollmentHandler);
apiRouter.post('/enrollments/resume', paymentLimiter, resumeEnrollmentHandler);
apiRouter.get('/enrollments/:enrollmentId', paymentLimiter, getEnrollmentHandler);

apiRouter.post('/admin/login', adminLoginLimiter, adminLoginHandler);
apiRouter.post('/admin/logout', adminLogoutHandler);
apiRouter.get('/admin/me', adminMeHandler);
apiRouter.get('/admin/dashboard', requireAdmin, adminDashboardHandler);
apiRouter.get('/admin/enrollments', requireAdmin, adminListEnrollmentsHandler);
apiRouter.get('/admin/enrollments/export.csv', requireAdmin, adminExportEnrollmentsHandler);
apiRouter.post('/admin/enrollments/bulk-delete', requireAdmin, adminBulkDeleteEnrollmentsHandler);
apiRouter.get('/admin/enrollments/:id', requireAdmin, adminGetEnrollmentHandler);
apiRouter.patch('/admin/enrollments/:id', requireAdmin, adminUpdateEnrollmentHandler);
apiRouter.delete('/admin/enrollments/:id', requireAdmin, adminDeleteEnrollmentHandler);
apiRouter.post('/admin/enrollments/:id/resend-invoice', requireAdmin, adminResendInvoiceHandler);
apiRouter.get('/admin/enrollments/:id/invoice.pdf', requireAdmin, adminDownloadInvoiceHandler);

apiRouter.get('/admin/referrals', requireAdmin, adminListReferralsHandler);
apiRouter.post('/admin/referrals', requireAdmin, adminCreateReferralHandler);
apiRouter.patch('/admin/referrals/:code', requireAdmin, adminUpdateReferralHandler);
apiRouter.post('/admin/referrals/bulk-delete', requireAdmin, adminBulkDeleteReferralsHandler);
apiRouter.delete('/admin/referrals/:code', requireAdmin, adminDeleteReferralHandler);

apiRouter.get('/admin/academic-projects', requireAdmin, adminListAcademicProjectsHandler);
apiRouter.get('/admin/academic-projects/export.csv', requireAdmin, adminExportAcademicProjectsHandler);
apiRouter.post('/admin/academic-projects/bulk-delete', requireAdmin, adminBulkDeleteAcademicProjectsHandler);
apiRouter.get('/admin/academic-projects/:id', requireAdmin, adminGetAcademicProjectHandler);
apiRouter.patch('/admin/academic-projects/:id', requireAdmin, adminUpdateAcademicProjectHandler);
apiRouter.delete('/admin/academic-projects/:id', requireAdmin, adminDeleteAcademicProjectHandler);
apiRouter.get(
  '/admin/academic-projects/:id/abstract',
  requireAdmin,
  adminDownloadAcademicAbstractHandler
);
apiRouter.get(
  '/admin/academic-projects/:id/invoice.pdf',
  requireAdmin,
  adminDownloadAcademicInvoiceHandler
);
apiRouter.post(
  '/admin/academic-projects/:id/resend-invoice',
  requireAdmin,
  adminResendAcademicInvoiceHandler
);
apiRouter.get(
  '/admin/academic-projects/:id/payment-requests',
  requireAdmin,
  adminListAcademicPaymentRequestsHandler
);
apiRouter.post(
  '/admin/academic-projects/:id/payment-requests',
  requireAdmin,
  adminCreateAcademicPaymentRequestHandler
);
apiRouter.post(
  '/admin/academic-projects/:id/payment-requests/:requestId/send',
  requireAdmin,
  adminResendAcademicPaymentRequestHandler
);
apiRouter.get(
  '/admin/academic-projects/:id/payments/:orderId/invoice.pdf',
  requireAdmin,
  adminDownloadAcademicOrderInvoiceHandler
);
apiRouter.get(
  '/admin/academic-projects/:id/consolidated-invoice.pdf',
  requireAdmin,
  adminDownloadConsolidatedInvoiceHandler
);
