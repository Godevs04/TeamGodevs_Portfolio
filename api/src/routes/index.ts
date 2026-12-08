import { Router } from 'express';
import {
  adminCreateReferralHandler,
  adminDashboardHandler,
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
  validateReferralHandler,
  verifyPaymentHandler,
} from '../controllers/payment.controller.js';
import { requireAdmin } from '../middleware/require-admin.js';
import { contactLimiter, paymentLimiter } from '../middleware/rate-limiters.js';

export const apiRouter = Router();

apiRouter.get('/health', getHealth);

apiRouter.get('/geo', getGeo);
apiRouter.post('/contact', contactLimiter, submitContact);

apiRouter.get('/offers', listLaunchOffers);
apiRouter.post('/validate-referral', paymentLimiter, validateReferralHandler);
apiRouter.post('/create-order', paymentLimiter, createOrderHandler);
apiRouter.post('/verify-payment', paymentLimiter, verifyPaymentHandler);
apiRouter.post('/payment-failed', paymentLimiter, paymentFailedHandler);
apiRouter.get('/orders/:orderId', paymentLimiter, getOrderHandler);
apiRouter.get('/orders/:orderId/invoice.pdf', paymentLimiter, downloadInvoiceHandler);

apiRouter.post('/enrollments', paymentLimiter, createEnrollmentHandler);
apiRouter.post('/enrollments/resume', paymentLimiter, resumeEnrollmentHandler);
apiRouter.get('/enrollments/:enrollmentId', paymentLimiter, getEnrollmentHandler);

apiRouter.post('/admin/login', paymentLimiter, adminLoginHandler);
apiRouter.post('/admin/logout', adminLogoutHandler);
apiRouter.get('/admin/me', adminMeHandler);
apiRouter.get('/admin/dashboard', requireAdmin, adminDashboardHandler);
apiRouter.get('/admin/enrollments', requireAdmin, adminListEnrollmentsHandler);
apiRouter.get('/admin/enrollments/export.csv', requireAdmin, adminExportEnrollmentsHandler);
apiRouter.get('/admin/enrollments/:id', requireAdmin, adminGetEnrollmentHandler);
apiRouter.patch('/admin/enrollments/:id', requireAdmin, adminUpdateEnrollmentHandler);
apiRouter.post('/admin/enrollments/:id/resend-invoice', requireAdmin, adminResendInvoiceHandler);
apiRouter.get('/admin/enrollments/:id/invoice.pdf', requireAdmin, adminDownloadInvoiceHandler);

apiRouter.get('/admin/referrals', requireAdmin, adminListReferralsHandler);
apiRouter.post('/admin/referrals', requireAdmin, adminCreateReferralHandler);
apiRouter.patch('/admin/referrals/:code', requireAdmin, adminUpdateReferralHandler);
apiRouter.delete('/admin/referrals/:code', requireAdmin, adminDeleteReferralHandler);
