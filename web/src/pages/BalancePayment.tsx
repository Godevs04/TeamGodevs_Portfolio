import { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { CheckCircle2, Download, Loader2, Lock } from 'lucide-react';
import BrandLogoMark from '@/components/BrandLogoMark';
import Footer from '@/components/Footer';
import PageContainer from '@/components/layout/PageContainer';
import PageMeta from '@/components/seo/PageMeta';
import { Button } from '@/components/ui/button';
import { formatINR } from '@/components/student-projects/data';
import { useRazorpayCheckout } from '@/hooks/use-razorpay-checkout';
import { ApiError, apiRequest, apiUrl } from '@/lib/api';
import type { CreateOrderResponse } from '@/lib/payment-api';

type BalanceRequest = {
  status: 'open' | 'paid' | 'cancelled';
  student_name: string;
  project_title: string;
  amount_inr: number;
  package_inr: number;
  received_inr: number;
  balance_inr: number;
  remaining_after_inr: number;
  receipt: string | null;
  razorpay_order_id: string | null;
  invoice_token: string | null;
};

const statusLabel = (status: BalanceRequest['status'], paid: boolean) => {
  if (paid) return 'Paid';
  if (status === 'cancelled') return 'Closed';
  return 'Amount due';
};

const BalancePayment = () => {
  const { token = '' } = useParams();
  const [request, setRequest] = useState<BalanceRequest | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const checkout = useRazorpayCheckout();

  useEffect(() => {
    let cancelled = false;
    setLoadError(null);
    void apiRequest<{ ok: true; request: BalanceRequest }>(
      `/api/academic-payment-requests/${encodeURIComponent(token)}`
    )
      .then((data) => {
        if (!cancelled) setRequest(data.request);
      })
      .catch((error) => {
        if (!cancelled) {
          setLoadError(error instanceof ApiError ? error.message : 'This payment link could not be opened.');
        }
      });
    return () => {
      cancelled = true;
    };
  }, [token]);

  const invoiceUrl =
    checkout.result?.invoiceToken && checkout.result.orderId
      ? apiUrl(
          `/api/orders/${encodeURIComponent(checkout.result.orderId)}/invoice.pdf?token=${encodeURIComponent(checkout.result.invoiceToken)}`
        )
      : request?.invoice_token && request.razorpay_order_id
        ? apiUrl(
            `/api/orders/${encodeURIComponent(request.razorpay_order_id)}/invoice.pdf?token=${encodeURIComponent(request.invoice_token)}`
          )
        : null;

  const paid = checkout.status === 'success' || request?.status === 'paid';

  return (
    <div className="pay-balance min-h-screen bg-[#f6f8f7] text-emerald-950">
      <PageMeta title="College project payment" description="Pay the requested college project balance." />

      <header className="sticky top-0 z-40 border-b border-emerald-900/10 bg-white/95 backdrop-blur-md">
        <PageContainer className="flex items-center justify-between gap-4 py-3">
          <Link
            to="/"
            className="flex min-w-0 items-center gap-3 rounded-2xl focus:outline-none focus-visible:ring-2 focus-visible:ring-emerald-700 focus-visible:ring-offset-2"
            aria-label="TeamGoDevs home"
          >
            <BrandLogoMark variant="header" />
            <span className="flex min-w-0 flex-col items-start leading-none">
              <span className="text-lg font-bold tracking-tight text-emerald-950 sm:text-xl">
                Team
                <span className="bg-gradient-to-r from-green-600 to-emerald-500 bg-clip-text text-transparent">Go</span>
                Devs
              </span>
              <span className="mt-1.5 text-[10px] font-semibold uppercase tracking-[0.2em] text-emerald-900/50">
                Digital studio
              </span>
            </span>
          </Link>
          <p className="flex shrink-0 items-center gap-1.5 rounded-full bg-emerald-50 px-3 py-1.5 text-xs font-semibold text-emerald-800">
            <Lock className="h-3.5 w-3.5" aria-hidden />
            Secure payment
          </p>
        </PageContainer>
      </header>

      <PageContainer className="py-8 sm:py-10">
        <div className="mx-auto max-w-xl overflow-hidden rounded-[1.5rem] border border-emerald-900/10 bg-white shadow-sm">
          {loadError ? (
            <div className="p-6 sm:p-8">
              <h1 className="text-2xl font-semibold text-emerald-950">Payment link unavailable</h1>
              <p className="mt-2 text-sm text-emerald-900/65">{loadError}</p>
            </div>
          ) : !request ? (
            <p className="flex items-center gap-2 p-6 text-sm text-emerald-900/60 sm:p-8">
              <Loader2 className="h-4 w-4 animate-spin" aria-hidden />
              Loading payment request…
            </p>
          ) : (
            <>
              <div className="border-b border-emerald-900/10 bg-[linear-gradient(180deg,#f3faf6_0%,#ffffff_100%)] px-6 pb-6 pt-6 sm:px-8 sm:pt-7">
                <div className="flex items-start justify-between gap-3">
                  <p className="text-[11px] font-semibold uppercase tracking-[0.16em] text-emerald-700">
                    College project payment
                  </p>
                  <span className="shrink-0 rounded-full bg-white px-2.5 py-1 text-[11px] font-semibold text-emerald-800 ring-1 ring-emerald-900/10">
                    {statusLabel(request.status, paid)}
                  </span>
                </div>
                <h1 className="mt-3 text-2xl font-semibold tracking-tight text-emerald-950 sm:text-[1.75rem]">
                  {request.project_title}
                </h1>
                <p className="mt-1 text-sm text-emerald-900/65">For {request.student_name}</p>
                <div className="mt-5 flex items-end justify-between gap-4">
                  <p className="text-sm text-emerald-900/60">{paid ? 'Amount paid' : 'This payment'}</p>
                  <p className="text-3xl font-semibold tabular-nums tracking-tight text-emerald-900">
                    {formatINR(request.amount_inr)}
                  </p>
                </div>
              </div>

              <div className="p-6 sm:p-8">
                <dl className="grid gap-3 rounded-2xl bg-[#f7fbf9] p-4 text-sm">
                  <div className="flex justify-between gap-3">
                    <dt className="text-emerald-900/60">Package total</dt>
                    <dd className="font-semibold tabular-nums text-emerald-950">{formatINR(request.package_inr)}</dd>
                  </div>
                  <div className="flex justify-between gap-3">
                    <dt className="text-emerald-900/60">Already paid</dt>
                    <dd className="font-semibold tabular-nums text-emerald-950">{formatINR(request.received_inr)}</dd>
                  </div>
                  <div className="flex justify-between gap-3">
                    <dt className="text-emerald-900/60">This payment</dt>
                    <dd className="font-semibold tabular-nums text-emerald-800">{formatINR(request.amount_inr)}</dd>
                  </div>
                  <div className="flex justify-between gap-3 border-t border-emerald-900/10 pt-3">
                    <dt className="text-emerald-900/60">Remaining after this payment</dt>
                    <dd className="font-semibold tabular-nums text-emerald-950">
                      {formatINR(request.remaining_after_inr)}
                    </dd>
                  </div>
                </dl>

                {paid ? (
                  <div className="mt-6 rounded-2xl border border-emerald-700/15 bg-emerald-50 p-4">
                    <p className="flex items-center gap-2 font-semibold text-emerald-900">
                      <CheckCircle2 className="h-4 w-4" aria-hidden />
                      Payment received
                    </p>
                    <p className="mt-1 text-sm text-emerald-900/70">
                      Your invoice has been emailed. You can also download it here.
                    </p>
                    {invoiceUrl ? (
                      <Button asChild className="mt-4 rounded-xl bg-emerald-700 text-white hover:bg-emerald-800">
                        <a href={invoiceUrl}>
                          <Download className="h-4 w-4" aria-hidden />
                          Download invoice
                        </a>
                      </Button>
                    ) : null}
                  </div>
                ) : request.status !== 'open' ? (
                  <p className="mt-6 text-sm text-amber-800">
                    This payment link is no longer active. Ask TeamGoDevs for a new link.
                  </p>
                ) : (
                  <div className="mt-6">
                    <p className="flex items-center gap-2 text-xs text-emerald-900/60">
                      <Lock className="h-3.5 w-3.5" aria-hidden />
                      The amount is fixed for this link.
                    </p>
                    {checkout.error ? <p className="mt-3 text-sm text-rose-700">{checkout.error}</p> : null}
                    {checkout.status === 'cancelled' ? (
                      <p className="mt-3 text-sm text-emerald-900/65">Checkout was closed before payment.</p>
                    ) : null}
                    <Button
                      type="button"
                      className="mt-4 w-full rounded-xl bg-emerald-700 text-white hover:bg-emerald-800"
                      disabled={checkout.isBusy}
                      onClick={() => {
                        void checkout.payWithOrder(
                          () =>
                            apiRequest<CreateOrderResponse>(
                              `/api/academic-payment-requests/${encodeURIComponent(token)}/order`,
                              { method: 'POST' }
                            ),
                          { description: `Balance — ${request.project_title}` },
                          (orderId) =>
                            apiRequest(`/api/academic-payment-requests/${encodeURIComponent(token)}/reconcile`, {
                              method: 'POST',
                              json: { razorpay_order_id: orderId },
                            })
                        );
                      }}
                    >
                      {checkout.isBusy ? 'Opening checkout…' : `Pay ${formatINR(request.amount_inr)}`}
                    </Button>
                  </div>
                )}

                <p className="mt-6 text-center text-xs text-emerald-900/50">
                  <Link to="/" className="underline-offset-2 hover:underline">
                    Back to TeamGoDevs
                  </Link>
                </p>
              </div>
            </>
          )}
        </div>
      </PageContainer>
      <Footer />
    </div>
  );
};

export default BalancePayment;
