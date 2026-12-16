import { useCallback, useState } from 'react';
import { ApiError } from '@/lib/api';
import {
  createPaymentOrder,
  reconcilePayment,
  reportPaymentFailure,
  verifyPayment,
  type CreateOrderRequest,
} from '@/lib/payment-api';
import { RAZORPAY_KEY_ID, loadRazorpayCheckout, razorpayPrefill } from '@/lib/razorpay';

export type CheckoutStatus =
  | 'idle'
  | 'creating'
  | 'awaiting'
  | 'verifying'
  | 'success'
  | 'failed'
  | 'cancelled';

export type CheckoutResult = {
  orderId: string;
  paymentId: string;
  amount: number;
  currency: string;
  receipt: string;
  subtotal: number;
  discount: number;
  referralCode: string | null;
  invoiceToken: string | null;
};

type CheckoutDisplay = {
  description: string;
};

const errorMessage = (error: unknown, fallback: string) =>
  error instanceof ApiError || error instanceof Error ? error.message : fallback;

export function useRazorpayCheckout() {
  const [status, setStatus] = useState<CheckoutStatus>('idle');
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<CheckoutResult | null>(null);

  const reset = useCallback(() => {
    setStatus('idle');
    setError(null);
    setResult(null);
  }, []);

  const pay = useCallback(async (request: CreateOrderRequest, display: CheckoutDisplay) => {
    await startCheckout(() => createPaymentOrder(request), request, display);
  }, []);

  const payWithOrder = useCallback(
    async (
      createOrder: () => Promise<Awaited<ReturnType<typeof createPaymentOrder>>>,
      display: CheckoutDisplay,
      reconcileOrder?: (orderId: string) => Promise<{
        paid: boolean;
        order_id: string;
        payment_id: string | null;
        receipt: string | null;
        invoice_token: string | null;
      }>
    ) => {
      await startCheckout(createOrder, {}, display, reconcileOrder);
    },
    []
  );

  const startCheckout = async (
    createOrder: () => Promise<Awaited<ReturnType<typeof createPaymentOrder>>>,
    request: Partial<CreateOrderRequest>,
    display: CheckoutDisplay,
    reconcileOrder?: (orderId: string) => Promise<{
      paid: boolean;
      order_id: string;
      payment_id: string | null;
      receipt: string | null;
      invoice_token: string | null;
    }>
  ) => {
    setError(null);
    setResult(null);
    setStatus('creating');

    const loaded = await loadRazorpayCheckout();
    if (!loaded || !window.Razorpay) {
      setStatus('failed');
      setError('Could not load the payment gateway. Check your connection or disable ad-blockers and try again.');
      return;
    }

    let order: Awaited<ReturnType<typeof createPaymentOrder>>;
    try {
      order = await createOrder();
    } catch (err) {
      setStatus('failed');
      setError(errorMessage(err, 'Unable to start the payment. Please try again.'));
      return;
    }

    let lastFailure: string | null = null;
    let settled = false;

    const applyPaidResult = (paid: {
      orderId: string;
      paymentId: string;
      receipt: string;
      invoiceToken: string | null;
    }) => {
      setResult({
        orderId: paid.orderId,
        paymentId: paid.paymentId,
        amount: order.amount,
        currency: order.currency,
        receipt: paid.receipt,
        subtotal: order.subtotal,
        discount: order.discount,
        referralCode: order.referral_code,
        invoiceToken: paid.invoiceToken,
      });
      setStatus('success');
    };

    const tryReconcile = async () => {
      if (reconcileOrder) {
        try {
          const recovered = await reconcileOrder(order.order_id);
          if (!recovered.paid || !recovered.payment_id) return false;
          applyPaidResult({
            orderId: recovered.order_id,
            paymentId: recovered.payment_id,
            receipt: recovered.receipt ?? order.receipt,
            invoiceToken: recovered.invoice_token,
          });
          return true;
        } catch {
          return false;
        }
      }
      if (!request.checkoutKey || (!request.academicCheckoutDraftId && !request.academicProjectId)) {
        return false;
      }
      try {
        const recovered = await reconcilePayment({
          razorpay_order_id: order.order_id,
          checkoutKey: request.checkoutKey,
          ...(request.academicCheckoutDraftId
            ? { academicCheckoutDraftId: request.academicCheckoutDraftId }
            : { academicProjectId: request.academicProjectId }),
        });
        if (!recovered.paid || !recovered.payment_id) return false;
        applyPaidResult({
          orderId: recovered.order_id,
          paymentId: recovered.payment_id,
          receipt: recovered.receipt ?? order.receipt,
          invoiceToken: recovered.invoice_token,
        });
        return true;
      } catch {
        return false;
      }
    };

    const checkoutCustomer = order.customer ?? request.customer;
    const prefill = razorpayPrefill(checkoutCustomer);
    if (!prefill.email) {
      setStatus('failed');
      setError('Student email is missing, so checkout cannot start. Refresh and try again.');
      return;
    }

    const instance = new window.Razorpay({
      key: RAZORPAY_KEY_ID || order.key_id,
      amount: order.amount,
      currency: order.currency,
      order_id: order.order_id,
      name: 'TeamGoDevs',
      description: display.description.slice(0, 255),
      image: `${window.location.origin}/Logo_1.png`,
      prefill,
      readonly: {
        name: Boolean(prefill.name),
        email: Boolean(prefill.email),
        contact: Boolean(prefill.contact),
      },
      notes: {
        receipt: order.receipt,
        customer_name: prefill.name ?? '',
        customer_email: prefill.email ?? '',
        customer_phone: prefill.contact ?? '',
      },
      theme: { color: '#10b981' },
      retry: { enabled: true, max_count: 3 },
      modal: {
        confirm_close: true,
        ondismiss: () => {
          if (settled) return;
          settled = true;
          void (async () => {
            setStatus('verifying');
            if (await tryReconcile()) return;
            if (lastFailure) {
              setStatus('failed');
              setError(lastFailure);
            } else {
              setStatus('cancelled');
            }
          })();
        },
      },
      handler: async (response) => {
        settled = true;
        setStatus('verifying');
        try {
          const verified = await verifyPayment(response);
          applyPaidResult({
            orderId: verified.order_id,
            paymentId: verified.payment_id,
            receipt: verified.receipt ?? order.receipt,
            invoiceToken: verified.invoice_token,
          });
        } catch (err) {
          if (await tryReconcile()) return;
          setStatus('failed');
          setError(
            `${errorMessage(err, 'We could not verify your payment.')} Payment ID: ${response.razorpay_payment_id}`
          );
        }
      },
    });

    instance.on('payment.failed', (response) => {
      lastFailure = response.error?.description || 'Payment failed. Please try another method.';
      reportPaymentFailure(order.order_id, response.error ?? {});
    });

    setStatus('awaiting');
    instance.open();
  };

  return {
    status,
    error,
    result,
    pay,
    payWithOrder,
    reset,
    isBusy: status === 'creating' || status === 'awaiting' || status === 'verifying',
  };
}
