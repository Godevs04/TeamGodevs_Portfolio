import { useEffect, useMemo, useState, type FormEvent, type ReactNode } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import {
  AlertCircle,
  ArrowLeft,
  CheckCircle2,
  CreditCard,
  Download,
  Landmark,
  Loader2,
  Lock,
  MessageCircle,
  ShieldCheck,
  Smartphone,
  Sparkles,
  Tag,
  Users,
  Wallet,
  X,
} from 'lucide-react';
import toast from 'react-hot-toast';
import Navbar from '@/components/Navbar';
import Footer from '@/components/Footer';
import PageContainer from '@/components/layout/PageContainer';
import PageMeta from '@/components/seo/PageMeta';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { buildWhatsAppUrl } from '@/components/student-projects/helpers';
import {
  DOMAIN_BY_ID,
  LEVEL_LABELS,
  PRICE_TIERS,
  STUDENT_PROJECTS,
  formatINR,
  type StudentProject,
} from '@/components/student-projects/data';
import { useRazorpayCheckout } from '@/hooks/use-razorpay-checkout';
import { ApiError, apiUrl } from '@/lib/api';
import { captureEvent } from '@/lib/captureEvent';
import { fetchEnrollment, type EnrollmentRecord } from '@/lib/enrollment-api';
import {
  ENROLL_PATH,
  IS_PAYMENTS_ENABLED,
  PAYMENT_PATH,
  STUDENT_PROJECTS_PATH,
  studentProjectPaymentUrl,
} from '@/lib/features';
import { fetchLaunchOffers, validateReferralCode, type LaunchOffer } from '@/lib/payment-api';
import { SITE } from '@/lib/site';

type FormState = {
  name: string;
  email: string;
  phone: string;
  college: string;
  notes: string;
  amount: string;
  paymentFor: string;
  referralCode: string;
};

type AppliedReferral = {
  code: string;
  label: string;
  discountInr: number;
  remaining: number | null;
  limit: number | null;
};

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const PHONE_PATTERN = /^\+?[0-9\s-]{7,20}$/;
const MAX_AMOUNT_INR = 500_000;

const PAYMENT_METHODS = [
  { icon: Smartphone, label: 'UPI' },
  { icon: CreditCard, label: 'Cards' },
  { icon: Landmark, label: 'Netbanking' },
  { icon: Wallet, label: 'Wallets' },
];

const formatAmount = (amountInr: number) =>
  new Intl.NumberFormat('en-IN', {
    style: 'currency',
    currency: 'INR',
    maximumFractionDigits: 2,
    minimumFractionDigits: Number.isInteger(amountInr) ? 0 : 2,
  }).format(amountInr);

function validate(form: FormState, project: StudentProject | null): string | null {
  if (!form.name.trim()) return 'Please enter your name.';
  if (!EMAIL_PATTERN.test(form.email.trim())) return 'Please enter a valid email address.';
  if (!PHONE_PATTERN.test(form.phone.trim())) return 'Please enter a valid phone / WhatsApp number.';
  if (!project) {
    const amount = Number(form.amount);
    if (!Number.isFinite(amount) || amount < 1) return 'Please enter an amount of at least ₹1.';
    if (amount > MAX_AMOUNT_INR) {
      return `Online payments are limited to ${formatAmount(MAX_AMOUNT_INR)}. Please contact us for larger payments.`;
    }
    if (!form.paymentFor.trim()) return 'Please tell us what this payment is for (invoice no. or project name).';
  }
  return null;
}

const fieldClassName = 'payment-field';

const Field = ({ id, label, children }: { id: string; label: string; children: ReactNode }) => (
  <div className="space-y-1.5">
    <Label htmlFor={id} className="text-sm font-medium text-foreground">
      {label}
    </Label>
    {children}
  </div>
);

const Payment = () => {
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const enrollmentId = params.get('enrollment');
  const checkoutKey = params.get('key');
  const projectId = params.get('project');
  const projectFromCatalog = useMemo(
    () => (projectId ? STUDENT_PROJECTS.find((p) => p.id === projectId) ?? null : null),
    [projectId]
  );
  const presetAmount = Number(params.get('amount'));
  const presetReferral = (params.get('ref') ?? params.get('referral') ?? '').toUpperCase();

  const [enrollment, setEnrollment] = useState<EnrollmentRecord | null>(null);
  const [enrollmentLoading, setEnrollmentLoading] = useState(Boolean(enrollmentId && checkoutKey));
  const [enrollmentError, setEnrollmentError] = useState<string | null>(null);

  const project = useMemo((): StudentProject | null => {
    if (enrollment?.project.id) {
      return STUDENT_PROJECTS.find((p) => p.id === enrollment.project.id) ?? null;
    }
    return projectFromCatalog;
  }, [enrollment, projectFromCatalog]);

  const [form, setForm] = useState<FormState>({
    name: '',
    email: '',
    phone: '',
    college: '',
    notes: '',
    amount: Number.isFinite(presetAmount) && presetAmount > 0 ? String(presetAmount) : '',
    paymentFor: params.get('for') ?? '',
    referralCode: presetReferral,
  });
  const [referral, setReferral] = useState<AppliedReferral | null>(null);
  const [referralBusy, setReferralBusy] = useState(false);
  const [referralError, setReferralError] = useState<string | null>(null);
  const [launchOffer, setLaunchOffer] = useState<LaunchOffer | null>(null);
  const { status, error, result, pay, reset, isBusy } = useRazorpayCheckout();

  const lockedFromEnrollment = Boolean(enrollment);
  const subtotalInr = enrollment?.amount_paise
    ? enrollment.amount_paise / 100
    : project
      ? project.price
      : Number(form.amount) || 0;
  const discountInr = referral ? Math.min(referral.discountInr, Math.max(0, subtotalInr - 1)) : 0;
  const totalInr = Math.max(0, subtotalInr - discountInr);
  const itemName = enrollment?.project.name || (project ? project.title : form.paymentFor.trim() || 'Custom payment');

  const paidAtLabel = useMemo(
    () =>
      new Intl.DateTimeFormat('en-IN', {
        day: '2-digit',
        month: 'short',
        year: 'numeric',
        hour: '2-digit',
        minute: '2-digit',
      }).format(new Date()),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [result?.paymentId]
  );

  const update = (field: keyof FormState) => (value: string) =>
    setForm((prev) => ({ ...prev, [field]: value }));

  useEffect(() => {
    window.scrollTo({ top: 0 });
  }, []);

  // Student catalog checkouts must complete intake first.
  useEffect(() => {
    if (enrollmentId || !projectId) return;
    navigate(`${studentProjectPaymentUrl(projectId)}${presetReferral ? `&ref=${encodeURIComponent(presetReferral)}` : ''}`, {
      replace: true,
    });
  }, [enrollmentId, navigate, presetReferral, projectId]);

  useEffect(() => {
    if (!enrollmentId || !checkoutKey) return;
    let cancelled = false;
    setEnrollmentLoading(true);
    void fetchEnrollment(enrollmentId, checkoutKey)
      .then(({ enrollment: record }) => {
        if (cancelled) return;
        if (record.status === 'paid' || record.status === 'in_delivery' || record.status === 'delivered') {
          setEnrollmentError('This enrollment is already paid.');
          setEnrollment(record);
          return;
        }
        setEnrollment(record);
        setForm((prev) => ({
          ...prev,
          name: record.student.name,
          email: record.student.email,
          phone: record.student.phone,
          college: [record.student.college, record.student.course, record.student.year_or_semester]
            .filter(Boolean)
            .join(' · '),
          notes: [record.customizations, record.notes].filter(Boolean).join('\n\n'),
        }));
      })
      .catch((err) => {
        if (cancelled) return;
        setEnrollmentError(err instanceof ApiError ? err.message : 'Could not load enrollment.');
      })
      .finally(() => {
        if (!cancelled) setEnrollmentLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [checkoutKey, enrollmentId]);

  useEffect(() => {
    if (!IS_PAYMENTS_ENABLED) return;
    let cancelled = false;
    void fetchLaunchOffers()
      .then((data) => {
        if (cancelled) return;
        setLaunchOffer(data.offers.find((offer) => offer.code === 'GODEVSERODEARTS') ?? data.offers[0] ?? null);
      })
      .catch(() => {
        if (!cancelled) setLaunchOffer(null);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    if (!presetReferral || !IS_PAYMENTS_ENABLED) return;
    void applyReferral(presetReferral);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if (status === 'cancelled') {
      toast('Payment cancelled — you have not been charged.', { icon: 'ℹ️' });
      captureEvent('payment_cancelled', { purpose: project ? 'student-project' : 'custom' });
    }
    if (status === 'failed' && error) {
      toast.error(error, { duration: 6000 });
      captureEvent('payment_failed', { purpose: project ? 'student-project' : 'custom' });
    }
    if (status === 'success') {
      window.scrollTo({ top: 0, behavior: 'smooth' });
      captureEvent('payment_succeeded', {
        purpose: project ? 'student-project' : 'custom',
        project_id: project?.id,
        amount: totalInr,
        referral_code: referral?.code,
      });
      void fetchLaunchOffers()
        .then((data) => setLaunchOffer(data.offers.find((o) => o.code === 'GODEVSERODEARTS') ?? null))
        .catch(() => undefined);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [status]);

  const applyReferral = async (rawCode?: string) => {
    const code = (rawCode ?? form.referralCode).trim();
    if (!code) {
      setReferralError('Enter a referral code first.');
      return;
    }

    setReferralBusy(true);
    setReferralError(null);
    try {
      const validated = await validateReferralCode({
        code,
        purpose: project ? 'student-project' : 'custom',
        ...(project
          ? { itemId: project.id }
          : subtotalInr > 0
            ? { amount: Math.round(subtotalInr * 100) }
            : {}),
      });
      setReferral({
        code: validated.code,
        label: validated.label,
        discountInr: validated.discount_inr,
        remaining: validated.remaining,
        limit: validated.limit,
      });
      setForm((prev) => ({ ...prev, referralCode: validated.code }));
      if (typeof validated.remaining === 'number' && typeof validated.limit === 'number') {
        setLaunchOffer((prev) =>
          prev && prev.code === validated.code
            ? {
                ...prev,
                remaining: validated.remaining ?? prev.remaining,
                used: validated.used ?? prev.used,
                available: (validated.remaining ?? 0) > 0,
              }
            : prev
        );
      }
      const remainingNote =
        typeof validated.remaining === 'number' ? ` · ${validated.remaining} of ${validated.limit} left` : '';
      toast.success(`Saved ${formatINR(validated.discount_inr)} with ${validated.code}${remainingNote}`);
      captureEvent('referral_applied', {
        code: validated.code,
        discount: validated.discount_inr,
        remaining: validated.remaining ?? undefined,
      });
    } catch (err) {
      setReferral(null);
      const message =
        err instanceof ApiError || err instanceof Error
          ? err.message
          : 'Could not apply that referral code.';
      setReferralError(message);
      toast.error(message);
      void fetchLaunchOffers()
        .then((data) => setLaunchOffer(data.offers.find((o) => o.code === 'GODEVSERODEARTS') ?? null))
        .catch(() => undefined);
    } finally {
      setReferralBusy(false);
    }
  };

  const applyLaunchOffer = () => {
    if (!launchOffer?.available) return;
    setForm((prev) => ({ ...prev, referralCode: launchOffer.code }));
    void applyReferral(launchOffer.code);
  };

  const clearReferral = () => {
    setReferral(null);
    setReferralError(null);
    setForm((prev) => ({ ...prev, referralCode: '' }));
  };

  const handleSubmit = async (event: FormEvent) => {
    event.preventDefault();
    if (isBusy) return;

    if (enrollment?.status === 'paid') {
      toast.error('This enrollment is already paid.');
      return;
    }

    if (enrollmentId && checkoutKey) {
      if (!enrollment) {
        toast.error(enrollmentError ?? 'Enrollment is still loading.');
        return;
      }
    } else {
      const validationError = validate(form, project);
      if (validationError) {
        toast.error(validationError);
        return;
      }
    }

    captureEvent('payment_started', {
      purpose: project || enrollment ? 'student-project' : 'custom',
      amount: totalInr,
      referral_code: referral?.code,
      enrollment_id: enrollmentId ?? undefined,
    });

    await pay(
      {
        purpose: project || enrollment ? 'student-project' : 'custom',
        ...(project || enrollment ? {} : { amount: Math.round(Number(form.amount) * 100) }),
        currency: 'INR',
        ...(enrollmentId && checkoutKey
          ? { enrollmentId, checkoutKey }
          : {
              item: project
                ? { id: project.id, name: project.title, code: project.code, tier: project.tier }
                : { name: form.paymentFor.trim() },
              customer: {
                name: form.name.trim(),
                email: form.email.trim(),
                phone: form.phone.trim(),
                ...(form.college.trim() ? { college: form.college.trim() } : {}),
              },
              ...(form.notes.trim() ? { notes: form.notes.trim() } : {}),
            }),
        ...(referral?.code ? { referralCode: referral.code } : {}),
      },
      {
        description: enrollment
          ? `${enrollment.project.code ?? ''} · ${enrollment.project.name}`.trim()
          : project
            ? `${project.code} · ${project.title}`
            : itemName,
      }
    );
  };

  const invoiceDownloadUrl =
    result?.invoiceToken && result.orderId
      ? apiUrl(`/api/orders/${encodeURIComponent(result.orderId)}/invoice.pdf?token=${encodeURIComponent(result.invoiceToken)}`)
      : null;

  const helpUrl = buildWhatsAppUrl(
    result
      ? `Hi TeamGoDevs! I just paid ${formatAmount(result.amount / 100)} for "${itemName}". Payment ID: ${result.paymentId}`
      : `Hi TeamGoDevs! I need help with an online payment for "${itemName}".`
  );

  const buttonLabel =
    status === 'creating'
      ? 'Starting secure checkout…'
      : status === 'awaiting'
        ? 'Complete payment in the popup…'
        : status === 'verifying'
          ? 'Verifying payment…'
          : `Pay ${totalInr > 0 ? formatAmount(totalInr) : ''} securely`;

  const invoiceSubtotal = result ? result.subtotal / 100 : subtotalInr;
  const invoiceDiscount = result ? result.discount / 100 : discountInr;
  const invoiceTotal = result ? result.amount / 100 : totalInr;

  return (
    <>
      <PageMeta
        title={`Secure payment | ${SITE.name}`}
        description={`Pay ${SITE.name} securely online with UPI, cards, netbanking or wallets via Razorpay.`}
        canonicalPath={PAYMENT_PATH}
        noIndex
      />
      <div className="relative min-h-screen overflow-hidden bg-background">
        <div
          aria-hidden
          className="pointer-events-none absolute inset-0 bg-[radial-gradient(ellipse_at_top,_hsl(var(--primary)/0.12),_transparent_55%),radial-gradient(ellipse_at_bottom_right,_hsl(160_84%_45%/0.08),_transparent_45%)]"
        />
        <div
          aria-hidden
          className="pointer-events-none absolute inset-0 opacity-[0.035] [background-image:linear-gradient(to_right,hsl(var(--foreground))_1px,transparent_1px),linear-gradient(to_bottom,hsl(var(--foreground))_1px,transparent_1px)] [background-size:48px_48px]"
        />

        <Navbar />

        <main id="main-content" className="relative pb-20 pt-28 sm:pt-32">
          <PageContainer>
            {status === 'success' && result ? (
              <section className="mx-auto max-w-2xl overflow-hidden rounded-[1.75rem] border border-primary/25 bg-card/90 shadow-soft backdrop-blur-sm">
                <div className="bg-gradient-to-br from-primary/[0.14] via-transparent to-transparent px-6 pb-2 pt-8 text-center sm:px-10 sm:pt-10">
                  <span className="mx-auto flex h-16 w-16 items-center justify-center rounded-full bg-primary/15 ring-8 ring-primary/5">
                    <CheckCircle2 className="h-9 w-9 text-primary" aria-hidden />
                  </span>
                  <p className="mt-5 text-xs font-semibold uppercase tracking-[0.18em] text-primary">Invoice · Paid</p>
                  <h1 className="mt-2 text-2xl font-bold tracking-tight text-foreground sm:text-3xl">Payment successful</h1>
                  <p className="mx-auto mt-2 max-w-md text-muted-foreground">
                    Thank you, {form.name.trim().split(/\s+/)[0]}! We&apos;ve emailed this invoice to{' '}
                    <span className="font-medium text-foreground">{form.email.trim()}</span>.
                  </p>
                </div>

                <div className="grid gap-6 border-y border-border/70 px-6 py-6 sm:grid-cols-2 sm:px-10">
                  <div>
                    <p className="text-xs font-semibold uppercase tracking-[0.14em] text-muted-foreground">Billed to</p>
                    <p className="mt-2 font-semibold text-foreground">{form.name.trim()}</p>
                    <p className="mt-1 text-sm text-muted-foreground">{form.email.trim()}</p>
                    <p className="text-sm text-muted-foreground">{form.phone.trim()}</p>
                  </div>
                  <div className="sm:text-right">
                    <p className="text-xs font-semibold uppercase tracking-[0.14em] text-muted-foreground">Details</p>
                    <dl className="mt-2 space-y-1 text-sm">
                      <div className="flex justify-between gap-3 sm:justify-end">
                        <dt className="text-muted-foreground">Invoice</dt>
                        <dd className="font-medium text-foreground">{result.receipt}</dd>
                      </div>
                      <div className="flex justify-between gap-3 sm:justify-end">
                        <dt className="text-muted-foreground">Paid on</dt>
                        <dd className="font-medium text-foreground">{paidAtLabel}</dd>
                      </div>
                      <div className="flex justify-between gap-3 sm:justify-end">
                        <dt className="text-muted-foreground">Payment ID</dt>
                        <dd className="max-w-[12rem] break-all font-mono text-xs font-medium text-foreground">{result.paymentId}</dd>
                      </div>
                    </dl>
                  </div>
                </div>

                <div className="px-6 py-6 sm:px-10">
                  <div className="flex justify-between border-b border-border/70 pb-2 text-xs font-semibold uppercase tracking-[0.14em] text-muted-foreground">
                    <span>Item</span>
                    <span>Amount</span>
                  </div>
                  <div className="flex items-start justify-between gap-4 border-b border-border/50 py-4">
                    <div>
                      <p className="font-semibold text-foreground">{itemName}</p>
                      <p className="mt-0.5 text-sm text-muted-foreground">
                        {project ? `${project.code} · ${DOMAIN_BY_ID[project.domain].label}` : 'Custom payment'}
                      </p>
                    </div>
                    <p className="font-medium tabular-nums text-foreground">{formatAmount(invoiceSubtotal)}</p>
                  </div>
                  {invoiceDiscount > 0 && (
                    <div className="flex justify-between gap-4 border-b border-border/50 py-3 text-primary">
                      <span className="text-sm">
                        Discount{(result.referralCode || referral?.code) ? ` · ${result.referralCode ?? referral?.code}` : ''}
                      </span>
                      <span className="font-medium tabular-nums">−{formatAmount(invoiceDiscount)}</span>
                    </div>
                  )}
                  <div className="mt-5 flex items-end justify-between">
                    <div>
                      <p className="text-sm font-medium text-foreground">Total paid</p>
                      <p className="mt-1 flex items-center gap-1.5 text-sm text-primary">
                        <CheckCircle2 className="h-4 w-4" aria-hidden />
                        Paid in full
                      </p>
                    </div>
                    <p className="text-3xl font-bold tracking-tight tabular-nums text-foreground">{formatAmount(invoiceTotal)}</p>
                  </div>
                </div>

                <div className="flex flex-col gap-2.5 border-t border-border/70 bg-muted/20 px-6 py-6 sm:flex-row sm:justify-center sm:px-10">
                  {invoiceDownloadUrl && (
                    <Button asChild variant="cta">
                      <a href={invoiceDownloadUrl} download>
                        <Download aria-hidden />
                        Download invoice PDF
                      </a>
                    </Button>
                  )}
                  <Button asChild variant={invoiceDownloadUrl ? 'ctaOutline' : 'cta'}>
                    <Link to="/">Back to home</Link>
                  </Button>
                  <Button asChild variant="ctaOutline">
                    <a href={helpUrl} target="_blank" rel="noopener noreferrer">
                      <MessageCircle aria-hidden />
                      Message us on WhatsApp
                    </a>
                  </Button>
                </div>
              </section>
            ) : (
              <>
                <header className="mx-auto max-w-3xl text-center">
                  <span className="badge-pill mb-5 inline-flex items-center gap-1.5">
                    <Lock className="h-3.5 w-3.5" aria-hidden />
                    Encrypted checkout · Razorpay
                  </span>
                  <h1 className="text-3xl font-bold tracking-tight text-foreground sm:text-4xl">
                    {lockedFromEnrollment ? 'Pay for your project' : project ? 'Complete your order' : 'Make a payment'}
                  </h1>
                  <p className="mx-auto mt-3 max-w-xl text-muted-foreground">
                    {lockedFromEnrollment
                      ? 'Your intake details are locked in. Apply a referral code if you have one, then pay securely.'
                      : 'Pay with UPI, cards, netbanking or wallets. Have a GoDevs referral code? Apply it below for an instant discount.'}
                  </p>
                </header>

                {enrollmentLoading && (
                  <p className="mx-auto mt-8 flex max-w-3xl items-center justify-center gap-2 text-sm text-muted-foreground">
                    <Loader2 className="h-4 w-4 animate-spin" aria-hidden />
                    Loading your enrollment…
                  </p>
                )}
                {enrollmentError && !enrollmentLoading && (
                  <p className="mx-auto mt-8 flex max-w-3xl items-start gap-2 rounded-2xl bg-amber-500/10 p-4 text-sm text-amber-800 dark:text-amber-300">
                    <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden />
                    {enrollmentError}{' '}
                    {enrollment?.project.id ? (
                      <Link to={`${ENROLL_PATH}?project=${encodeURIComponent(enrollment.project.id)}`} className="font-semibold underline">
                        Start again
                      </Link>
                    ) : null}
                  </p>
                )}

                {projectId && !project && (
                  <p className="mx-auto mt-8 flex max-w-3xl items-start gap-2 rounded-2xl bg-amber-500/10 p-4 text-sm text-amber-800 dark:text-amber-300">
                    <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden />
                    We couldn&apos;t find that project. You can still make a custom payment below, or{' '}
                    <Link to={STUDENT_PROJECTS_PATH} className="font-semibold underline">
                      browse student projects
                    </Link>
                    .
                  </p>
                )}

                {!IS_PAYMENTS_ENABLED ? (
                  <div className="mx-auto mt-10 max-w-xl rounded-[1.75rem] border border-border bg-card/80 p-8 text-center shadow-soft backdrop-blur-sm">
                    <AlertCircle className="mx-auto h-8 w-8 text-muted-foreground" aria-hidden />
                    <p className="mt-3 font-semibold text-foreground">Online payments are not available right now</p>
                    <p className="mt-1 text-sm text-muted-foreground">Message us and we&apos;ll share a payment link.</p>
                    <Button asChild variant="cta" className="mt-5">
                      <a href={helpUrl} target="_blank" rel="noopener noreferrer">
                        <MessageCircle aria-hidden />
                        Pay via WhatsApp
                      </a>
                    </Button>
                  </div>
                ) : enrollmentId && enrollmentLoading ? null : enrollmentId && enrollmentError && !enrollment ? null : (
                  <div className="mx-auto mt-10 grid max-w-5xl gap-6 lg:grid-cols-[minmax(0,1fr)_380px]">
                    <form
                      onSubmit={handleSubmit}
                      className="space-y-6 rounded-[1.75rem] border border-border bg-card p-5 shadow-soft sm:p-8"
                      noValidate
                    >
                      {launchOffer && (
                        <div
                          className={`relative overflow-hidden rounded-2xl border p-4 sm:p-5 ${
                            launchOffer.available
                              ? 'border-primary/35 bg-gradient-to-br from-primary/[0.14] via-primary/[0.05] to-transparent'
                              : 'border-border bg-muted/40'
                          }`}
                        >
                          <div className="flex flex-wrap items-start justify-between gap-3">
                            <div className="min-w-0 space-y-1.5">
                              <p className="inline-flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-[0.16em] text-primary">
                                <Users className="h-3.5 w-3.5" aria-hidden />
                                {launchOffer.headline ?? 'Limited launch offer'}
                              </p>
                              <p className="text-lg font-bold tracking-tight text-foreground sm:text-xl">
                                Flat {formatINR(launchOffer.discount_inr)} off
                              </p>
                              <p className="text-sm text-muted-foreground">{launchOffer.label}</p>
                              <p className="font-mono text-xs font-semibold tracking-wide text-foreground">
                                Code · {launchOffer.code}
                              </p>
                            </div>
                            <div className="rounded-xl border border-border/70 bg-background/80 px-3 py-2 text-center">
                              <p className="text-2xl font-bold tabular-nums text-foreground">
                                {launchOffer.remaining}
                                <span className="text-sm font-medium text-muted-foreground">/{launchOffer.limit}</span>
                              </p>
                              <p className="text-[11px] font-medium uppercase tracking-wider text-muted-foreground">
                                spots left
                              </p>
                            </div>
                          </div>
                          <div className="mt-3 h-2 overflow-hidden rounded-full bg-background/70">
                            <div
                              className="h-full rounded-full bg-primary transition-all"
                              style={{
                                width: `${Math.max(0, Math.min(100, (launchOffer.remaining / launchOffer.limit) * 100))}%`,
                              }}
                            />
                          </div>
                          {launchOffer.available ? (
                            <Button
                              type="button"
                              variant="cta"
                              size="sm"
                              className="mt-4"
                              disabled={isBusy || referralBusy || referral?.code === launchOffer.code}
                              onClick={applyLaunchOffer}
                            >
                              <Sparkles aria-hidden />
                              {referral?.code === launchOffer.code
                                ? 'Offer applied'
                                : `Claim one of the first ${launchOffer.limit}`}
                            </Button>
                          ) : (
                            <p className="mt-3 text-sm font-medium text-muted-foreground">
                              All {launchOffer.limit} early-bird spots are taken. Thanks for the love — more offers soon.
                            </p>
                          )}
                        </div>
                      )}

                      {!project && (
                        <fieldset className="space-y-4">
                          <legend className="mb-1 text-xs font-semibold uppercase tracking-[0.16em] text-muted-foreground">
                            Payment details
                          </legend>
                          <Field id="paymentFor" label="Payment for *">
                            <Input
                              id="paymentFor"
                              placeholder="Invoice number or project name"
                              value={form.paymentFor}
                              onChange={(e) => update('paymentFor')(e.target.value)}
                              maxLength={200}
                              disabled={isBusy}
                              className={fieldClassName}
                            />
                          </Field>
                          <Field id="amount" label="Amount (₹) *">
                            <Input
                              id="amount"
                              type="number"
                              inputMode="decimal"
                              min={1}
                              max={MAX_AMOUNT_INR}
                              step="0.01"
                              placeholder="e.g. 5000"
                              value={form.amount}
                              onChange={(e) => {
                                update('amount')(e.target.value);
                                if (referral) clearReferral();
                              }}
                              disabled={isBusy}
                              className={fieldClassName}
                            />
                          </Field>
                        </fieldset>
                      )}

                      {lockedFromEnrollment ? (
                        <div className="rounded-2xl border border-border/80 bg-muted/20 p-4">
                          <p className="text-xs font-semibold uppercase tracking-[0.16em] text-muted-foreground">
                            Student details
                          </p>
                          <p className="mt-2 font-semibold text-foreground">{form.name}</p>
                          <p className="text-sm text-muted-foreground">
                            {form.email} · {form.phone}
                          </p>
                          {form.college ? <p className="mt-1 text-sm text-muted-foreground">{form.college}</p> : null}
                          <p className="mt-3 text-xs text-muted-foreground">
                            Need to change something?{' '}
                            <Link
                              to={`${ENROLL_PATH}?project=${encodeURIComponent(enrollment?.project.id ?? '')}`}
                              className="font-medium text-primary underline-offset-2 hover:underline"
                            >
                              Update intake form
                            </Link>
                          </p>
                        </div>
                      ) : (
                        <fieldset className="space-y-4">
                          <legend className="mb-1 text-xs font-semibold uppercase tracking-[0.16em] text-muted-foreground">
                            Your details
                          </legend>
                          <Field id="name" label="Full name *">
                            <Input
                              id="name"
                              autoComplete="name"
                              value={form.name}
                              onChange={(e) => update('name')(e.target.value)}
                              maxLength={120}
                              disabled={isBusy}
                              className={fieldClassName}
                            />
                          </Field>
                          <div className="grid gap-4 sm:grid-cols-2">
                            <Field id="email" label="Email *">
                              <Input
                                id="email"
                                type="email"
                                autoComplete="email"
                                value={form.email}
                                onChange={(e) => update('email')(e.target.value)}
                                maxLength={254}
                                disabled={isBusy}
                                className={fieldClassName}
                              />
                            </Field>
                            <Field id="phone" label="Phone / WhatsApp *">
                              <Input
                                id="phone"
                                type="tel"
                                autoComplete="tel"
                                placeholder="+91 98765 43210"
                                value={form.phone}
                                onChange={(e) => update('phone')(e.target.value)}
                                maxLength={20}
                                disabled={isBusy}
                                className={fieldClassName}
                              />
                            </Field>
                          </div>
                          {project && (
                            <Field id="college" label="College, course & year">
                              <Input
                                id="college"
                                value={form.college}
                                onChange={(e) => update('college')(e.target.value)}
                                maxLength={200}
                                disabled={isBusy}
                                className={fieldClassName}
                              />
                            </Field>
                          )}
                          <Field id="notes" label="Notes (optional)">
                            <Textarea
                              id="notes"
                              rows={3}
                              placeholder={project ? 'Changes needed, deadline, review dates…' : 'Anything we should know'}
                              value={form.notes}
                              onChange={(e) => update('notes')(e.target.value)}
                              maxLength={500}
                              disabled={isBusy}
                              className={fieldClassName}
                            />
                          </Field>
                        </fieldset>
                      )}

                      <fieldset className="space-y-3 rounded-2xl border border-primary/25 bg-gradient-to-br from-primary/[0.08] via-card to-card p-4">
                        <legend className="px-1 text-xs font-semibold uppercase tracking-[0.16em] text-primary">
                          Referral / discount
                        </legend>
                        {referral ? (
                          <div className="referral-applied relative overflow-hidden rounded-2xl border border-primary/35 bg-gradient-to-r from-primary/15 via-emerald-400/10 to-primary/5 p-4 shadow-glow">
                            <div
                              aria-hidden
                              className="referral-shimmer pointer-events-none absolute inset-0 bg-[linear-gradient(110deg,transparent_20%,hsl(var(--primary)/0.18)_45%,transparent_70%)]"
                            />
                            <Sparkles
                              aria-hidden
                              className="referral-spark absolute right-10 top-3 h-4 w-4 text-primary"
                            />
                            <Sparkles
                              aria-hidden
                              className="referral-spark referral-spark-delay-1 absolute bottom-3 right-16 h-3 w-3 text-emerald-400"
                            />
                            <Sparkles
                              aria-hidden
                              className="referral-spark referral-spark-delay-2 absolute right-4 top-1/2 h-3.5 w-3.5 text-primary/80"
                            />
                            <div className="relative flex items-start justify-between gap-3">
                              <div className="min-w-0">
                                <p className="inline-flex items-center gap-1.5 rounded-full bg-primary/15 px-2.5 py-0.5 text-[11px] font-semibold uppercase tracking-wider text-primary">
                                  <Sparkles className="h-3.5 w-3.5" aria-hidden />
                                  Code applied
                                </p>
                                <p className="mt-2 text-base font-bold tracking-wide text-foreground">{referral.code}</p>
                                <p className="mt-1 text-sm font-medium text-primary">−{formatINR(discountInr)} instant off</p>
                                <p className="mt-0.5 text-xs text-muted-foreground">
                                  {referral.label}
                                  {typeof referral.remaining === 'number' && typeof referral.limit === 'number'
                                    ? ` · ${referral.remaining}/${referral.limit} left`
                                    : ''}
                                </p>
                              </div>
                              <button
                                type="button"
                                onClick={clearReferral}
                                disabled={isBusy}
                                className="relative z-10 rounded-lg p-1.5 text-muted-foreground transition hover:bg-background/80 hover:text-foreground"
                                aria-label="Remove referral code"
                              >
                                <X className="h-4 w-4" />
                              </button>
                            </div>
                          </div>
                        ) : (
                          <>
                            <p className="text-sm text-muted-foreground">
                              Have a GoDevs code? Apply it for an instant discount at checkout.
                            </p>
                            <div className="flex flex-col gap-2 sm:flex-row">
                              <div className="relative flex-1">
                                <Tag className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" aria-hidden />
                                <Input
                                  id="referralCode"
                                  className={`pl-9 uppercase tracking-wide ${fieldClassName}`}
                                  placeholder="e.g. GODEVS299"
                                  value={form.referralCode}
                                  onChange={(e) => {
                                    setReferralError(null);
                                    update('referralCode')(e.target.value.toUpperCase());
                                  }}
                                  maxLength={40}
                                  disabled={isBusy || referralBusy}
                                  autoCapitalize="characters"
                                />
                              </div>
                              <Button
                                type="button"
                                variant="ctaOutline"
                                onClick={() => void applyReferral()}
                                disabled={isBusy || referralBusy || !form.referralCode.trim()}
                              >
                                {referralBusy ? <Loader2 className="animate-spin" aria-hidden /> : <Sparkles aria-hidden />}
                                Apply
                              </Button>
                            </div>
                          </>
                        )}
                        {referralError && (
                          <p role="alert" className="text-sm text-destructive">
                            {referralError}
                          </p>
                        )}
                      </fieldset>

                      {status === 'failed' && error && (
                        <p role="alert" className="flex items-start gap-2 rounded-xl bg-destructive/10 p-3 text-sm text-destructive">
                          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden />
                          <span>{error}</span>
                        </p>
                      )}

                      <Button type="submit" variant="cta" size="lg" className="w-full" disabled={isBusy}>
                        {isBusy ? <Loader2 className="animate-spin" aria-hidden /> : <Lock aria-hidden />}
                        {buttonLabel}
                      </Button>

                      {status === 'failed' && (
                        <button
                          type="button"
                          onClick={reset}
                          className="w-full text-center text-sm font-medium text-muted-foreground hover:text-foreground"
                        >
                          Dismiss error
                        </button>
                      )}

                      <p className="text-center text-xs text-muted-foreground">
                        By paying you agree to our terms. Need help?{' '}
                        <a href={helpUrl} target="_blank" rel="noopener noreferrer" className="font-medium text-primary hover:underline">
                          WhatsApp us
                        </a>
                      </p>
                    </form>

                    <aside className="order-first lg:sticky lg:top-24 lg:order-last lg:self-start">
                      <div className="overflow-hidden rounded-[1.75rem] border border-border/80 bg-card/90 shadow-soft backdrop-blur-sm">
                        <div className="border-b border-border/70 bg-gradient-to-br from-primary/[0.12] via-transparent to-transparent px-5 py-5 sm:px-6">
                          <p className="text-xs font-semibold uppercase tracking-[0.16em] text-muted-foreground">
                            Order summary
                          </p>

                          {project ? (
                            <div className="mt-4">
                              <div className="flex items-center justify-between gap-3">
                                <span className="rounded-full bg-primary/10 px-2.5 py-0.5 text-[11px] font-semibold uppercase tracking-wider text-primary">
                                  {PRICE_TIERS[project.tier].label}
                                </span>
                                <span className="font-mono text-[11px] text-muted-foreground">{project.code}</span>
                              </div>
                              <p className="mt-3 text-lg font-semibold leading-snug text-foreground">{project.title}</p>
                              <p className="mt-1 text-sm text-muted-foreground">
                                {DOMAIN_BY_ID[project.domain].label} · {LEVEL_LABELS[project.level]}
                              </p>
                            </div>
                          ) : (
                            <p className="mt-4 text-lg font-semibold leading-snug text-foreground">{itemName}</p>
                          )}
                        </div>

                        <div className="space-y-5 px-5 py-5 sm:px-6">
                          {project && (
                            <ul className="space-y-1.5 text-sm text-foreground/85">
                              {['Abstract', 'Full documentation', 'Source code', 'Setup guide & installation help'].map(
                                (item) => (
                                  <li key={item} className="flex items-center gap-2">
                                    <CheckCircle2 className="h-4 w-4 shrink-0 text-primary" aria-hidden />
                                    {item}
                                  </li>
                                )
                              )}
                            </ul>
                          )}

                          <div className="space-y-2 border-t border-border/70 pt-4 text-sm">
                            <div className="flex items-center justify-between text-muted-foreground">
                              <span>Subtotal</span>
                              <span className={referral ? 'line-through decoration-muted-foreground/60' : ''}>
                                {subtotalInr > 0 ? (project ? formatINR(subtotalInr) : formatAmount(subtotalInr)) : '—'}
                              </span>
                            </div>
                            {referral && (
                              <div className="flex items-center justify-between text-primary">
                                <span className="inline-flex items-center gap-1.5">
                                  <Tag className="h-3.5 w-3.5" aria-hidden />
                                  {referral.code}
                                </span>
                                <span>−{formatINR(discountInr)}</span>
                              </div>
                            )}
                            <div className="flex items-end justify-between pt-1">
                              <span className="font-medium text-foreground">Total due</span>
                              <span className="text-3xl font-bold tracking-tight text-foreground">
                                {totalInr > 0 ? (project ? formatINR(totalInr) : formatAmount(totalInr)) : '—'}
                              </span>
                            </div>
                          </div>

                          {project && (
                            <Link
                              to={`${STUDENT_PROJECTS_PATH}?project=${project.id}`}
                              className="inline-flex items-center gap-1 text-sm font-medium text-primary hover:underline"
                            >
                              <ArrowLeft className="h-3.5 w-3.5" aria-hidden />
                              Back to project
                            </Link>
                          )}

                          <ul className="grid grid-cols-4 gap-2" aria-label="Accepted payment methods">
                            {PAYMENT_METHODS.map(({ icon: Icon, label }) => (
                              <li
                                key={label}
                                className="flex flex-col items-center gap-1 rounded-xl border border-border bg-background/70 px-1 py-2 text-[11px] font-medium text-muted-foreground"
                              >
                                <Icon className="h-4 w-4 text-primary" aria-hidden />
                                {label}
                              </li>
                            ))}
                          </ul>

                          <p className="flex items-center justify-center gap-1.5 text-xs text-muted-foreground">
                            <ShieldCheck className="h-3.5 w-3.5 text-primary" aria-hidden />
                            256-bit encrypted · Secured by Razorpay
                          </p>
                        </div>
                      </div>
                    </aside>
                  </div>
                )}
              </>
            )}
          </PageContainer>
        </main>

        <Footer />
      </div>
    </>
  );
};

export default Payment;
