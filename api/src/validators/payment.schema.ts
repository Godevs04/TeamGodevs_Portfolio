import { z } from 'zod';
import {
  MIN_ORDER_AMOUNT_PAISE,
  PAYMENT_PURPOSES,
  SUPPORTED_CURRENCIES,
} from '../constants/catalog.js';

const customerSchema = z.object({
  name: z.string().trim().min(1, 'Name is required').max(120),
  email: z.string().trim().email('Valid email is required').max(254),
  phone: z
    .string()
    .trim()
    .regex(/^\+?[0-9\s-]{7,20}$/, 'Valid phone number is required'),
  college: z.string().trim().max(200).optional(),
});

const itemSchema = z.object({
  id: z.string().trim().max(120).optional(),
  name: z.string().trim().min(1).max(200),
  code: z.string().trim().max(40).optional(),
  tier: z.coerce.number().int().min(1).max(4).optional(),
});

export const createOrderSchema = z
  .object({
    purpose: z.enum(PAYMENT_PURPOSES).default('custom'),
    /** Smallest currency unit (paise). Ignored for catalog / college-advance — priced server-side. */
    amount: z.coerce
      .number({ invalid_type_error: 'Amount must be a number' })
      .int('Amount must be in paise (whole number)')
      .optional(),
    currency: z.enum(SUPPORTED_CURRENCIES).default('INR'),
    receipt: z.string().trim().max(40).optional(),
    item: itemSchema.optional(),
    customer: customerSchema.optional(),
    notes: z.string().trim().max(500).optional(),
    /** Instant-discount referral code (validated server-side). */
    referralCode: z.string().trim().max(40).optional(),
    /** Links checkout to a prior intake form submission. */
    enrollmentId: z.string().trim().min(1).max(40).optional(),
    /** Links checkout to a college academic intake. */
    academicProjectId: z.string().trim().min(1).max(40).optional(),
    /** Pending college intake — submission is created only after payment. */
    academicCheckoutDraftId: z.string().trim().min(1).max(40).optional(),
    checkoutKey: z.string().trim().min(8).max(80).optional(),
  })
  .superRefine((data, ctx) => {
    const hasEnrollment = Boolean(data.enrollmentId);
    const hasAcademic = Boolean(data.academicProjectId);
    const hasDraft = Boolean(data.academicCheckoutDraftId);
    const linkedCount = [hasEnrollment, hasAcademic, hasDraft].filter(Boolean).length;

    if (linkedCount > 1) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['academicProjectId'],
        message: 'Provide only one checkout reference.',
      });
    }

    if (hasEnrollment && !data.checkoutKey) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['checkoutKey'],
        message: 'Checkout key is required with enrollment id.',
      });
    }

    if ((hasAcademic || hasDraft) && !data.checkoutKey) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['checkoutKey'],
        message: 'Checkout key is required with academic checkout.',
      });
    }

    if (data.checkoutKey && !hasEnrollment && !hasAcademic && !hasDraft) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['enrollmentId'],
        message: 'Enrollment id, academic project id, or checkout draft id is required with checkout key.',
      });
    }

    if (!hasEnrollment && !hasAcademic && !hasDraft && !data.customer) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['customer'],
        message: 'Customer details are required.',
      });
    }

    if (data.purpose === 'student-project') {
      if (!hasEnrollment && !data.item?.id) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ['item'],
          message: 'Project details are missing. Please reopen the project and try again.',
        });
      }
      return;
    }

    if (data.purpose === 'college-balance') {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['purpose'],
        message: 'Balance payments must use the payment link issued for this project.',
      });
      return;
    }

    if (data.purpose === 'college-advance' || hasAcademic || hasDraft) {
      return;
    }

    if (data.amount === undefined) {
      ctx.addIssue({ code: z.ZodIssueCode.custom, path: ['amount'], message: 'Amount is required' });
    } else if (data.amount < MIN_ORDER_AMOUNT_PAISE) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['amount'],
        message: 'Minimum payment amount is ₹1 (100 paise).',
      });
    }
  });

export type CreateOrderInput = z.infer<typeof createOrderSchema>;

export const validateReferralSchema = z.object({
  code: z.string().trim().min(1, 'Referral code is required').max(40),
  /** Optional context so the UI can preview the discounted total. */
  purpose: z.enum(PAYMENT_PURPOSES).optional(),
  amount: z.coerce.number().int().positive().optional(),
  itemId: z.string().trim().max(120).optional(),
});

export type ValidateReferralInput = z.infer<typeof validateReferralSchema>;

export const verifyPaymentSchema = z.object({
  razorpay_order_id: z.string({ required_error: 'razorpay_order_id is required' }).trim().min(1, 'razorpay_order_id is required'),
  razorpay_payment_id: z.string({ required_error: 'razorpay_payment_id is required' }).trim().min(1, 'razorpay_payment_id is required'),
  razorpay_signature: z.string({ required_error: 'razorpay_signature is required' }).trim().min(1, 'razorpay_signature is required'),
});

export type VerifyPaymentInput = z.infer<typeof verifyPaymentSchema>;

export const paymentFailureSchema = z.object({
  razorpay_order_id: z.string().trim().min(1, 'razorpay_order_id is required'),
  razorpay_payment_id: z.string().trim().optional(),
  code: z.string().trim().max(100).optional(),
  description: z.string().trim().max(500).optional(),
  reason: z.string().trim().max(200).optional(),
  source: z.string().trim().max(100).optional(),
  step: z.string().trim().max(100).optional(),
});

export type PaymentFailureInput = z.infer<typeof paymentFailureSchema>;

export const reconcilePaymentSchema = z
  .object({
    razorpay_order_id: z.string().trim().min(1, 'razorpay_order_id is required'),
    academicProjectId: z.string().trim().min(1).max(40).optional(),
    academicCheckoutDraftId: z.string().trim().min(1).max(40).optional(),
    checkoutKey: z.string().trim().min(8).max(80),
  })
  .superRefine((data, ctx) => {
    const hasAcademic = Boolean(data.academicProjectId);
    const hasDraft = Boolean(data.academicCheckoutDraftId);
    if (hasAcademic === hasDraft) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['academicCheckoutDraftId'],
        message: 'Provide either an academic project or a checkout draft.',
      });
    }
  });

export type ReconcilePaymentInput = z.infer<typeof reconcilePaymentSchema>;
