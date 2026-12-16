import { apiRequest } from '@/lib/api';
import type { RazorpayFailureResponse, RazorpaySuccessResponse } from '@/lib/razorpay';

export type PaymentPurpose = 'student-project' | 'college-advance' | 'custom';

export type PaymentCustomer = {
  name: string;
  email: string;
  phone: string;
  college?: string;
};

export type CreateOrderRequest = {
  purpose: PaymentPurpose;
  /** Paise. Ignored by the server for catalog items, which are priced server-side. */
  amount?: number;
  currency?: 'INR';
  item?: { id?: string; name: string; code?: string; tier?: number };
  customer?: PaymentCustomer;
  notes?: string;
  referralCode?: string;
  enrollmentId?: string;
  academicProjectId?: string;
  academicCheckoutDraftId?: string;
  checkoutKey?: string;
};

export type CreateOrderResponse = {
  ok: true;
  order_id: string;
  amount: number;
  currency: string;
  receipt: string;
  key_id: string;
  subtotal: number;
  discount: number;
  referral_code: string | null;
  enrollment_id: string | null;
  academic_project_id?: string | null;
  academic_checkout_draft_id?: string | null;
  reused: boolean;
  customer?: PaymentCustomer;
};

export type VerifyPaymentResponse = {
  ok: true;
  verified: true;
  order_id: string;
  payment_id: string;
  receipt: string | null;
  invoice_token: string | null;
};

export type ValidateReferralRequest = {
  code: string;
  purpose?: PaymentPurpose;
  /** Paise — used for custom payments. */
  amount?: number;
  itemId?: string;
};

export type ValidateReferralResponse = {
  ok: true;
  code: string;
  label: string;
  headline: string | null;
  discount: number;
  discount_inr: number;
  subtotal: number | null;
  amount: number | null;
  limit: number | null;
  used: number | null;
  remaining: number | null;
};

export type LaunchOffer = {
  code: string;
  label: string;
  discount_inr: number;
  headline: string | null;
  limit: number;
  used: number;
  remaining: number;
  available: boolean;
};

export type LaunchOffersResponse = {
  ok: true;
  offers: LaunchOffer[];
};

export const createPaymentOrder = (payload: CreateOrderRequest) =>
  apiRequest<CreateOrderResponse>('/api/create-order', { method: 'POST', json: payload });

export const verifyPayment = (payload: RazorpaySuccessResponse) =>
  apiRequest<VerifyPaymentResponse>('/api/verify-payment', { method: 'POST', json: payload });

export type ReconcilePaymentRequest = {
  razorpay_order_id: string;
  checkoutKey: string;
  academicProjectId?: string;
  academicCheckoutDraftId?: string;
};

export type ReconcilePaymentResponse = {
  ok: true;
  paid: boolean;
  order_id: string;
  payment_id: string | null;
  receipt: string | null;
  invoice_token: string | null;
  academic_project_id: string | null;
};

export const reconcilePayment = (payload: ReconcilePaymentRequest) =>
  apiRequest<ReconcilePaymentResponse>('/api/reconcile-payment', { method: 'POST', json: payload });

export const validateReferralCode = (payload: ValidateReferralRequest) =>
  apiRequest<ValidateReferralResponse>('/api/validate-referral', { method: 'POST', json: payload });

export const fetchLaunchOffers = () => apiRequest<LaunchOffersResponse>('/api/offers');

/** Best-effort — failures are also captured by the Razorpay webhook. */
export function reportPaymentFailure(orderId: string, failure: RazorpayFailureResponse['error']) {
  void apiRequest('/api/payment-failed', {
    method: 'POST',
    json: {
      razorpay_order_id: orderId,
      razorpay_payment_id: failure.metadata?.payment_id,
      code: failure.code,
      description: failure.description,
      reason: failure.reason,
      source: failure.source,
      step: failure.step,
    },
  }).catch(() => undefined);
}
