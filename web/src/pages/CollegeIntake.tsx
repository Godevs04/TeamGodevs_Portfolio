import { useCallback, useEffect, useRef, useState, type FormEvent, type ReactNode } from 'react';
import { Link, Navigate } from 'react-router-dom';
import {
  ArrowLeft,
  ArrowRight,
  CheckCircle2,
  Download,
  FileUp,
  Loader2,
  Lock,
  MessageCircle,
} from 'lucide-react';
import toast from 'react-hot-toast';
import Navbar from '@/components/Navbar';
import Footer from '@/components/Footer';
import PageContainer from '@/components/layout/PageContainer';
import PageMeta from '@/components/seo/PageMeta';
import TurnstileWidget, {
  isTurnstileEnabled,
  type TurnstileWidgetHandle,
} from '@/components/TurnstileWidget';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { Progress } from '@/components/ui/progress';
import { formatINR } from '@/components/student-projects/data';
import { buildWhatsAppUrl } from '@/components/student-projects/helpers';
import { useRazorpayCheckout } from '@/hooks/use-razorpay-checkout';
import { apiUrl } from '@/lib/api';
import {
  fetchAcademicCheckoutDraft,
  startAcademicCheckout,
} from '@/lib/academic-api';
import {
  clearCollegeIntakeSession,
  loadCollegeIntakeAbstract,
  loadCollegeIntakeSession,
  saveCollegeIntakeAbstract,
  saveCollegeIntakeSession,
  type CollegeIntakeFormDraft,
} from '@/lib/college-intake-draft';
import {
  COLLEGE_ADVANCE_INR,
  COLLEGE_BALANCE_INR,
  COLLEGE_PACKAGE_INR,
} from '@/lib/college-pricing';
import { IS_COLLEGE_PROJECT, IS_PAYMENTS_ENABLED, STUDENT_PROJECTS_PATH } from '@/lib/features';
import { SITE } from '@/lib/site';
import { cn } from '@/lib/utils';

const TURNSTILE_SITE_KEY = import.meta.env.VITE_TURNSTILE_SITE_KEY?.trim() ?? '';

const STEPS = [
  { id: 1, title: 'Student', description: 'Who you are' },
  { id: 2, title: 'Project', description: 'Title, guide & stack' },
  { id: 3, title: 'Reviews', description: 'Dates & abstract PDF' },
  { id: 4, title: 'Payment', description: 'Advance locks your slot' },
] as const;

type FormState = CollegeIntakeFormDraft;

const initialForm: FormState = {
  studentName: '',
  phone: '',
  email: '',
  registerNumber: '',
  college: '',
  course: '',
  yearOrSemester: '',
  projectTitle: '',
  guideName: '',
  techStack: '',
  topicFinalized: false,
  techFinalized: false,
  guideAuthorized: false,
  firstReviewAt: '',
  secondReviewAt: '',
  vivaAt: '',
  notes: '',
};

const CollegeIntake = () => {
  const startedAt = useRef(Date.now());
  const restored = useRef(false);
  const [step, setStep] = useState(1);
  const [form, setForm] = useState<FormState>(initialForm);
  const [abstractFile, setAbstractFile] = useState<File | null>(null);
  const [abstractRestoredName, setAbstractRestoredName] = useState<string | null>(null);
  const [checkoutId, setCheckoutId] = useState<string | null>(null);
  const [checkoutKey, setCheckoutKey] = useState<string | null>(null);
  const [restoredPaid, setRestoredPaid] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [turnstileToken, setTurnstileToken] = useState<string | null>(null);
  const turnstileRef = useRef<TurnstileWidgetHandle | null>(null);
  const turnstileRequired = isTurnstileEnabled();
  const { status, error, result, pay, reset, isBusy } = useRazorpayCheckout();
  const onTurnstileToken = useCallback((token: string | null) => {
    setTurnstileToken(token);
  }, []);

  useEffect(() => {
    window.scrollTo({ top: 0 });
  }, []);

  useEffect(() => {
    const session = loadCollegeIntakeSession();
    if (session) {
      startedAt.current = session.startedAt || Date.now();
      setForm({ ...initialForm, ...session.form });
      setStep(Math.min(Math.max(session.step, 1), STEPS.length));
      if (session.checkoutId) setCheckoutId(session.checkoutId);
      if (session.checkoutKey) setCheckoutKey(session.checkoutKey);
      if (session.abstractName) setAbstractRestoredName(session.abstractName);
    }
    void loadCollegeIntakeAbstract()
      .then((file) => {
        if (file) {
          setAbstractFile(file);
          setAbstractRestoredName(file.name);
        }
      })
      .catch(() => undefined)
      .finally(() => {
        restored.current = true;
      });
  }, []);

  useEffect(() => {
    if (!restored.current || status === 'success') return;
    saveCollegeIntakeSession({
      step,
      startedAt: startedAt.current,
      form,
      checkoutId: checkoutId ?? undefined,
      checkoutKey: checkoutKey ?? undefined,
      abstractName: abstractFile?.name ?? abstractRestoredName ?? undefined,
    });
  }, [abstractFile, abstractRestoredName, checkoutId, checkoutKey, form, status, step]);

  useEffect(() => {
    if (!checkoutId || !checkoutKey || status === 'success') return;
    let cancelled = false;
    void fetchAcademicCheckoutDraft(checkoutId, checkoutKey)
      .then(({ checkout }) => {
        if (cancelled) return;
        if (checkout.payment.advance_paid) {
          setRestoredPaid(true);
          clearCollegeIntakeSession();
        }
      })
      .catch(() => {
        if (cancelled) return;
        setCheckoutId(null);
        setCheckoutKey(null);
      });
    return () => {
      cancelled = true;
    };
  }, [checkoutId, checkoutKey, status]);

  useEffect(() => {
    if (status === 'success') {
      clearCollegeIntakeSession();
      toast.success('Advance paid — your college project is submitted.');
    }
    if (status === 'cancelled') {
      toast('Payment cancelled — your form is still saved. You can pay when ready.', { icon: 'ℹ️' });
    }
    if (status === 'failed' && error) {
      toast.error(error, { duration: 6000 });
    }
  }, [error, status]);

  if (!IS_COLLEGE_PROJECT) {
    return <Navigate to="/" replace />;
  }

  const update = <K extends keyof FormState>(field: K, value: FormState[K]) => {
    setForm((prev) => ({ ...prev, [field]: value }));
  };

  const setAbstract = (file: File | null) => {
    setAbstractFile(file);
    setAbstractRestoredName(file?.name ?? null);
    void saveCollegeIntakeAbstract(file).catch(() => undefined);
  };

  const validateStep = (targetStep = step): boolean => {
    if (targetStep === 1) {
      if (!form.studentName.trim() || !form.phone.trim() || !form.email.trim()) {
        toast.error('Name, phone and email are required.');
        return false;
      }
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(form.email)) {
        toast.error('Enter a valid email address.');
        return false;
      }
      if (!form.registerNumber.trim() || !form.college.trim()) {
        toast.error('Register number and college are required.');
        return false;
      }
    }
    if (targetStep === 2) {
      if (!form.projectTitle.trim() || !form.guideName.trim()) {
        toast.error('Project title and guide name are required.');
        return false;
      }
    }
    if (targetStep === 3) {
      if (abstractFile) {
        if (abstractFile.type !== 'application/pdf' && !abstractFile.name.toLowerCase().endsWith('.pdf')) {
          toast.error('Abstract must be a PDF.');
          return false;
        }
        if (abstractFile.size > 5 * 1024 * 1024) {
          toast.error('Abstract PDF must be 5 MB or smaller.');
          return false;
        }
      }
      const first = form.firstReviewAt ? new Date(`${form.firstReviewAt}T00:00:00`) : null;
      const second = form.secondReviewAt ? new Date(`${form.secondReviewAt}T00:00:00`) : null;
      const viva = form.vivaAt ? new Date(`${form.vivaAt}T00:00:00`) : null;
      if (first && second && first.getTime() >= second.getTime()) {
        toast.error('1st review must be before the 2nd review.');
        return false;
      }
      if (first && viva && first.getTime() >= viva.getTime()) {
        toast.error('1st review must be before the final viva.');
        return false;
      }
      if (second && viva && second.getTime() >= viva.getTime()) {
        toast.error('2nd review must be before the final viva.');
        return false;
      }
    }
    return true;
  };

  const handleNext = () => {
    if (!validateStep()) return;
    setStep((s) => Math.min(s + 1, STEPS.length));
  };

  const startAdvancePayment = async () => {
    if (step !== STEPS.length || submitting || isBusy) return;
    if (!validateStep(1) || !validateStep(2) || !validateStep(3)) return;
    if (!IS_PAYMENTS_ENABLED) {
      toast.error('Online payments are not available right now. Please WhatsApp us.');
      return;
    }
    if (turnstileRequired && !turnstileToken) {
      toast.error('Please complete the security check before continuing.');
      return;
    }

    setSubmitting(true);
    try {
      const created = await startAcademicCheckout({
        ...form,
        abstractFile,
        companyWebsite: '',
        formStartedAt: startedAt.current,
        turnstileToken: turnstileToken ?? '',
      });
      if (created.ok === false) {
        toast.error(created.message);
        turnstileRef.current?.reset();
        return;
      }
      if (created.checkout.payment.advance_paid) {
        toast.success('Advance already paid for this intake.');
        return;
      }

      setCheckoutId(created.checkout.id);
      setCheckoutKey(created.checkout.checkout_key);
      saveCollegeIntakeSession({
        step,
        startedAt: startedAt.current,
        form,
        checkoutId: created.checkout.id,
        checkoutKey: created.checkout.checkout_key,
        abstractName: abstractFile?.name ?? abstractRestoredName ?? undefined,
      });

      await pay(
        {
          purpose: 'college-advance',
          academicCheckoutDraftId: created.checkout.id,
          checkoutKey: created.checkout.checkout_key,
          customer: {
            name: form.studentName.trim(),
            email: form.email.trim(),
            phone: form.phone.trim(),
            college: [form.college, form.course, form.yearOrSemester].filter(Boolean).join(' · '),
          },
        },
        { description: `Advance · ${form.projectTitle.trim()}` }
      );
    } finally {
      setSubmitting(false);
      turnstileRef.current?.reset();
    }
  };

  const handleSubmit = (event: FormEvent) => {
    event.preventDefault();
  };

  const progress = (step / STEPS.length) * 100;
  const invoiceDownloadUrl =
    result?.invoiceToken && result.orderId
      ? apiUrl(`/api/orders/${encodeURIComponent(result.orderId)}/invoice.pdf?token=${encodeURIComponent(result.invoiceToken)}`)
      : null;
  const helpUrl = buildWhatsAppUrl(
    result
      ? `Hi TeamGoDevs! I just paid the college advance. Payment ID: ${result.paymentId}`
      : 'Hi TeamGoDevs! I need help with the college advance payment.'
  );
  const payBusy = submitting || isBusy;
  const payLabel =
    status === 'creating' || submitting
      ? 'Starting secure checkout…'
      : status === 'awaiting'
        ? 'Complete payment in the popup…'
        : status === 'verifying'
          ? 'Verifying payment…'
          : `Pay ${formatINR(COLLEGE_ADVANCE_INR)} advance`;

  if (restoredPaid) {
    return (
      <>
        <PageMeta
          title={`Advance paid | ${SITE.name}`}
          description="Your college project advance is paid and the intake is submitted."
        />
        <div className="min-h-screen bg-background">
          <Navbar />
          <main className="section-padding">
            <PageContainer className="max-w-2xl">
              <section className="rounded-3xl border border-primary/25 bg-card p-6 text-center shadow-soft sm:p-10">
                <CheckCircle2 className="mx-auto h-12 w-12 text-primary" aria-hidden />
                <h1 className="mt-4 text-3xl font-bold tracking-tight text-foreground">Advance already paid</h1>
                <p className="mx-auto mt-2 max-w-md text-muted-foreground">
                  Your college project intake is submitted. We have recorded the advance for{' '}
                  {form.projectTitle || 'your project'}.
                </p>
                <div className="mt-6 flex justify-center gap-2.5">
                  <Button asChild variant="cta">
                    <Link to="/">Back to home</Link>
                  </Button>
                </div>
              </section>
            </PageContainer>
          </main>
          <Footer />
        </div>
      </>
    );
  }

  if (status === 'success' && result) {
    return (
      <>
        <PageMeta
          title={`Advance paid | ${SITE.name}`}
          description="Your college project advance is paid and the intake is submitted."
        />
        <div className="min-h-screen bg-background">
          <Navbar />
          <main className="section-padding">
            <PageContainer className="max-w-2xl">
              <section className="overflow-hidden rounded-3xl border border-primary/25 bg-card p-6 shadow-soft sm:p-10">
                <span className="mx-auto flex h-16 w-16 items-center justify-center rounded-full bg-primary/15">
                  <CheckCircle2 className="h-9 w-9 text-primary" aria-hidden />
                </span>
                <h1 className="mt-5 text-center text-3xl font-bold tracking-tight text-foreground">
                  Advance paid
                </h1>
                <p className="mx-auto mt-2 max-w-md text-center text-muted-foreground">
                  Thank you, {form.studentName.trim().split(/\s+/)[0] || 'there'}. Your college project is
                  submitted and the {formatINR(COLLEGE_ADVANCE_INR)} advance is recorded.
                </p>
                <dl className="mt-8 space-y-2 rounded-2xl border border-border bg-muted/20 p-4 text-sm">
                  <div className="flex justify-between gap-3">
                    <dt className="text-muted-foreground">Project</dt>
                    <dd className="font-medium text-foreground">{form.projectTitle}</dd>
                  </div>
                  <div className="flex justify-between gap-3">
                    <dt className="text-muted-foreground">Receipt</dt>
                    <dd className="font-medium text-foreground">{result.receipt}</dd>
                  </div>
                  <div className="flex justify-between gap-3">
                    <dt className="text-muted-foreground">Payment ID</dt>
                    <dd className="max-w-[14rem] break-all font-mono text-xs font-medium text-foreground">
                      {result.paymentId}
                    </dd>
                  </div>
                </dl>
                <div className="mt-6 flex flex-col gap-2.5 sm:flex-row sm:justify-center">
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
                      WhatsApp us
                    </a>
                  </Button>
                </div>
              </section>
            </PageContainer>
          </main>
          <Footer />
        </div>
      </>
    );
  }

  return (
    <>
      <PageMeta
        title={`College intake | ${SITE.name}`}
        description="Submit your college project details and pay the advance on the last step."
      />
      <div className="min-h-screen bg-background">
        <Navbar />
        <main className="section-padding">
          <PageContainer className="max-w-3xl">
            <Link
              to={STUDENT_PROJECTS_PATH}
              className="inline-flex items-center gap-1.5 text-sm font-medium text-muted-foreground hover:text-foreground"
            >
              <ArrowLeft className="h-4 w-4" aria-hidden />
              Student projects
            </Link>

            <header className="mt-6">
              <p className="text-[11px] font-semibold uppercase tracking-[0.18em] text-primary">College intake</p>
              <h1 className="mt-2 text-3xl font-bold tracking-tight text-foreground sm:text-4xl">
                Share your academic project
              </h1>
              <p className="mt-2 max-w-2xl text-sm leading-relaxed text-muted-foreground sm:text-base">
                Fill in your details first. Your form stays saved if the page refreshes. Nothing is
                submitted until you pay the {formatINR(COLLEGE_ADVANCE_INR)} advance on the last step.
              </p>
            </header>

            <form
              onSubmit={handleSubmit}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  const tag = (e.target as HTMLElement).tagName;
                  if (tag !== 'TEXTAREA') e.preventDefault();
                }
              }}
              className="mt-10 space-y-6 rounded-3xl border border-border bg-card p-5 shadow-soft sm:p-8"
            >
              <div>
                <div className="mb-2 flex items-center justify-between text-sm">
                  <span className="font-medium text-foreground">
                    Step {step} of {STEPS.length}
                  </span>
                  <span className="text-muted-foreground">{STEPS[step - 1].title}</span>
                </div>
                <Progress value={progress} className="h-2" />
                <p className="mt-2 text-xs text-muted-foreground">{STEPS[step - 1].description}</p>
              </div>

              <input
                type="text"
                name="tg_company_url"
                defaultValue=""
                tabIndex={-1}
                autoComplete="off"
                aria-hidden
                className="pointer-events-none absolute -left-[9999px] h-0 w-0 opacity-0"
              />

              {step === 1 && (
                <div className="grid gap-4 sm:grid-cols-2">
                  <Field label="Full name *">
                    <Input
                      value={form.studentName}
                      onChange={(e) => update('studentName', e.target.value)}
                      autoComplete="name"
                      className="h-11 rounded-xl"
                    />
                  </Field>
                  <Field label="Phone / WhatsApp *">
                    <Input
                      value={form.phone}
                      onChange={(e) => update('phone', e.target.value)}
                      autoComplete="tel"
                      className="h-11 rounded-xl"
                    />
                  </Field>
                  <Field label="Email *">
                    <Input
                      type="email"
                      value={form.email}
                      onChange={(e) => update('email', e.target.value)}
                      autoComplete="email"
                      className="h-11 rounded-xl"
                    />
                  </Field>
                  <Field label="Register / exam number *">
                    <Input
                      value={form.registerNumber}
                      onChange={(e) => update('registerNumber', e.target.value)}
                      className="h-11 rounded-xl"
                    />
                  </Field>
                  <Field label="College *">
                    <Input
                      value={form.college}
                      onChange={(e) => update('college', e.target.value)}
                      className="h-11 rounded-xl"
                    />
                  </Field>
                  <Field label="Course">
                    <Input
                      value={form.course}
                      onChange={(e) => update('course', e.target.value)}
                      placeholder="B.E. CSE"
                      className="h-11 rounded-xl"
                    />
                  </Field>
                  <Field label="Year / semester" className="sm:col-span-2">
                    <Input
                      value={form.yearOrSemester}
                      onChange={(e) => update('yearOrSemester', e.target.value)}
                      placeholder="Final year · 8th sem"
                      className="h-11 rounded-xl"
                    />
                  </Field>
                </div>
              )}

              {step === 2 && (
                <div className="space-y-4">
                  <Field label="Project title *">
                    <Input
                      value={form.projectTitle}
                      onChange={(e) => update('projectTitle', e.target.value)}
                      className="h-11 rounded-xl"
                    />
                  </Field>
                  <Field label="Guide name *">
                    <Input
                      value={form.guideName}
                      onChange={(e) => update('guideName', e.target.value)}
                      className="h-11 rounded-xl"
                    />
                  </Field>
                  <Field label="Preferred / current tech stack">
                    <Input
                      value={form.techStack}
                      onChange={(e) => update('techStack', e.target.value)}
                      placeholder="Python, Flask, MySQL · or ESP32 + sensors"
                      className="h-11 rounded-xl"
                    />
                  </Field>
                  <div className="grid gap-3 sm:grid-cols-3">
                    <Toggle
                      label="Topic finalized"
                      checked={form.topicFinalized}
                      onChange={(v) => update('topicFinalized', v)}
                    />
                    <Toggle
                      label="Tech stack finalized"
                      checked={form.techFinalized}
                      onChange={(v) => update('techFinalized', v)}
                    />
                    <Toggle
                      label="Guide authorized"
                      checked={form.guideAuthorized}
                      onChange={(v) => update('guideAuthorized', v)}
                    />
                  </div>
                </div>
              )}

              {step === 3 && (
                <div className="space-y-4">
                  <div className="grid gap-4 sm:grid-cols-3">
                    <Field label="1st review (optional)">
                      <Input
                        type="date"
                        value={form.firstReviewAt}
                        onChange={(e) => update('firstReviewAt', e.target.value)}
                        className="h-11 rounded-xl"
                      />
                    </Field>
                    <Field label="2nd review (optional)">
                      <Input
                        type="date"
                        value={form.secondReviewAt}
                        onChange={(e) => update('secondReviewAt', e.target.value)}
                        className="h-11 rounded-xl"
                      />
                    </Field>
                    <Field label="Final viva (optional)">
                      <Input
                        type="date"
                        value={form.vivaAt}
                        onChange={(e) => update('vivaAt', e.target.value)}
                        className="h-11 rounded-xl"
                      />
                    </Field>
                  </div>
                  <Field label="Abstract PDF (optional, max 5 MB)">
                    <label className="flex cursor-pointer items-center gap-3 rounded-xl border border-dashed border-border bg-muted/30 px-4 py-3 text-sm hover:bg-muted/50">
                      <FileUp className="h-4 w-4 text-primary" aria-hidden />
                      <span className="min-w-0 flex-1 truncate text-muted-foreground">
                        {abstractFile?.name || abstractRestoredName || 'Choose PDF file'}
                      </span>
                      <input
                        type="file"
                        accept="application/pdf,.pdf"
                        className="hidden"
                        onChange={(e) => setAbstract(e.target.files?.[0] ?? null)}
                      />
                    </label>
                  </Field>
                  <Field label="Notes / current stage">
                    <Textarea
                      value={form.notes}
                      onChange={(e) => update('notes', e.target.value)}
                      rows={4}
                      placeholder="What the guide asked for, team size, hardware notes…"
                      className="rounded-xl"
                    />
                  </Field>
                </div>
              )}

              {step === 4 && (
                <div className="space-y-4">
                  <div className="rounded-2xl border border-primary/20 bg-primary/5 p-4">
                    <div className="flex items-start gap-3">
                      <span className="mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-primary text-primary-foreground">
                        <Lock className="h-4 w-4" aria-hidden />
                      </span>
                      <div className="min-w-0 space-y-1.5 text-sm">
                        <p className="font-semibold text-foreground">
                          Pay {formatINR(COLLEGE_ADVANCE_INR)} to submit and go on track
                        </p>
                        <p className="leading-relaxed text-muted-foreground">
                          Package {formatINR(COLLEGE_PACKAGE_INR)} · advance {formatINR(COLLEGE_ADVANCE_INR)} now ·
                          remaining {formatINR(COLLEGE_BALANCE_INR)} before handover. Your project is submitted
                          only after this advance is paid.
                        </p>
                      </div>
                    </div>
                  </div>

                  <div className="rounded-2xl border border-border bg-muted/20 p-4 text-sm">
                    <p className="font-semibold text-foreground">{form.studentName}</p>
                    <p className="text-muted-foreground">
                      {form.email} · {form.phone}
                    </p>
                    <p className="mt-1 text-muted-foreground">{form.college}</p>
                    <p className="mt-3 font-medium text-foreground">{form.projectTitle}</p>
                    <p className="text-muted-foreground">Guide: {form.guideName}</p>
                    {abstractFile || abstractRestoredName ? (
                      <p className="mt-2 text-muted-foreground">
                        Abstract: {abstractFile?.name || abstractRestoredName}
                      </p>
                    ) : null}
                  </div>

                  {!IS_PAYMENTS_ENABLED ? (
                    <p className="rounded-xl bg-amber-500/10 p-3 text-sm text-amber-800">
                      Online payments are not available right now. Message us and we will share a payment link.
                    </p>
                  ) : null}

                  {turnstileRequired ? (
                    <div className="rounded-xl border border-border bg-muted/20 p-3">
                      <p className="mb-2 text-xs font-medium text-muted-foreground">Security check</p>
                      <TurnstileWidget
                        ref={turnstileRef}
                        siteKey={TURNSTILE_SITE_KEY}
                        action="college_intake"
                        onToken={onTurnstileToken}
                      />
                    </div>
                  ) : null}

                  {status === 'failed' && error ? (
                    <p role="alert" className="rounded-xl bg-destructive/10 p-3 text-sm text-destructive">
                      {error}
                    </p>
                  ) : null}
                </div>
              )}

              <div className="flex gap-3 border-t border-border pt-6">
                {step > 1 && (
                  <Button
                    type="button"
                    variant="outline"
                    className="h-11 flex-1 rounded-xl"
                    disabled={payBusy}
                    onClick={() => setStep((s) => Math.max(1, s - 1))}
                  >
                    <ArrowLeft className="h-4 w-4" aria-hidden />
                    Back
                  </Button>
                )}
                {step < STEPS.length ? (
                  <Button type="button" variant="gradient" className="h-11 flex-1 rounded-xl" onClick={handleNext}>
                    Continue
                    <ArrowRight className="h-4 w-4" aria-hidden />
                  </Button>
                ) : (
                  <Button
                    type="button"
                    variant="gradient"
                    className="h-11 flex-1 rounded-xl"
                    disabled={payBusy || !IS_PAYMENTS_ENABLED || (turnstileRequired && !turnstileToken)}
                    onClick={() => void startAdvancePayment()}
                  >
                    {payBusy ? (
                      <>
                        <Loader2 className="h-4 w-4 animate-spin" aria-hidden />
                        {payLabel}
                      </>
                    ) : (
                      <>
                        <Lock className="h-4 w-4" aria-hidden />
                        {payLabel}
                      </>
                    )}
                  </Button>
                )}
              </div>
              {step === STEPS.length && status === 'failed' ? (
                <button
                  type="button"
                  onClick={reset}
                  className="w-full text-center text-sm font-medium text-muted-foreground hover:text-foreground"
                >
                  Dismiss error
                </button>
              ) : null}
            </form>
          </PageContainer>
        </main>
        <Footer />
      </div>
    </>
  );
};

const Field = ({
  label,
  children,
  className,
}: {
  label: string;
  children: ReactNode;
  className?: string;
}) => (
  <div className={cn('space-y-1.5', className)}>
    <Label>{label}</Label>
    {children}
  </div>
);

const Toggle = ({
  label,
  checked,
  onChange,
}: {
  label: string;
  checked: boolean;
  onChange: (value: boolean) => void;
}) => (
  <button
    type="button"
    role="switch"
    aria-checked={checked}
    onClick={() => onChange(!checked)}
    className={cn(
      'rounded-xl border px-3 py-3 text-left text-sm font-medium transition',
      checked
        ? 'border-primary bg-primary/10 text-primary'
        : 'border-border bg-background text-foreground hover:border-primary/40'
    )}
  >
    {label}
  </button>
);

export default CollegeIntake;
