import { useCallback, useEffect, useRef, useState, type FormEvent, type ReactNode } from 'react';
import { Link, Navigate, useNavigate } from 'react-router-dom';
import { ArrowLeft, ArrowRight, FileUp, Loader2, Lock, Send } from 'lucide-react';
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
import { submitAcademicProject } from '@/lib/academic-api';
import {
  COLLEGE_ADVANCE_INR,
  COLLEGE_BALANCE_INR,
  COLLEGE_PACKAGE_INR,
} from '@/lib/college-pricing';
import { academicCheckoutUrl, IS_COLLEGE_PROJECT, STUDENT_PROJECTS_PATH } from '@/lib/features';
import { SITE } from '@/lib/site';
import { cn } from '@/lib/utils';

const TURNSTILE_SITE_KEY = import.meta.env.VITE_TURNSTILE_SITE_KEY?.trim() ?? '';

const STEPS = [
  { id: 1, title: 'Student', description: 'Who you are' },
  { id: 2, title: 'Project', description: 'Title, guide & stack' },
  { id: 3, title: 'Reviews', description: 'Dates & abstract PDF' },
] as const;

type FormState = {
  studentName: string;
  phone: string;
  email: string;
  registerNumber: string;
  college: string;
  course: string;
  yearOrSemester: string;
  projectTitle: string;
  guideName: string;
  techStack: string;
  topicFinalized: boolean;
  techFinalized: boolean;
  guideAuthorized: boolean;
  firstReviewAt: string;
  secondReviewAt: string;
  vivaAt: string;
  notes: string;
};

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
  const navigate = useNavigate();
  const startedAt = useRef(Date.now());
  const [step, setStep] = useState(1);
  const [form, setForm] = useState<FormState>(initialForm);
  const [abstractFile, setAbstractFile] = useState<File | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [turnstileToken, setTurnstileToken] = useState<string | null>(null);
  const turnstileRef = useRef<TurnstileWidgetHandle | null>(null);
  const turnstileRequired = isTurnstileEnabled();
  const onTurnstileToken = useCallback((token: string | null) => {
    setTurnstileToken(token);
  }, []);

  useEffect(() => {
    window.scrollTo({ top: 0 });
  }, []);

  if (!IS_COLLEGE_PROJECT) {
    return <Navigate to="/" replace />;
  }

  const update = <K extends keyof FormState>(field: K, value: FormState[K]) => {
    setForm((prev) => ({ ...prev, [field]: value }));
  };

  const validateStep = (): boolean => {
    if (step === 1) {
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
    if (step === 2) {
      if (!form.projectTitle.trim() || !form.guideName.trim()) {
        toast.error('Project title and guide name are required.');
        return false;
      }
    }
    if (step === 3) {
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

  const submitIntake = async () => {
    // Explicit CTA only — never from native form submit / Enter / step transitions.
    if (step !== STEPS.length || submitting) return;
    if (!validateStep()) return;
    if (turnstileRequired && !turnstileToken) {
      toast.error('Please complete the security check before continuing.');
      return;
    }
    setSubmitting(true);
    try {
      // Always send empty honeypot from the SPA — password managers autofill
      // `companyWebsite` and were soft-blocking real students. API bots still caught.
      const result = await submitAcademicProject({
        ...form,
        abstractFile,
        companyWebsite: '',
        formStartedAt: startedAt.current,
        turnstileToken: turnstileToken ?? '',
      });
      if (result.ok === false) {
        toast.error(result.message);
        // Tokens are single-use — refresh Turnstile before retry.
        turnstileRef.current?.reset();
        return;
      }
      const { id, checkout_key: checkoutKey } = result.project;
      if (!id || !checkoutKey || id === 'blocked') {
        toast.error('Could not start checkout. Please try again or WhatsApp us.');
        turnstileRef.current?.reset();
        return;
      }
      toast.success('Intake saved — pay the advance to lock your slot.');
      navigate(academicCheckoutUrl(id, checkoutKey), { replace: true });
    } finally {
      setSubmitting(false);
    }
  };

  // Block native form submit entirely (Enter in inputs, accidental submit).
  // Payment checkout starts only from the last-step button click.
  const handleSubmit = (event: FormEvent) => {
    event.preventDefault();
  };

  const progress = (step / STEPS.length) * 100;

  return (
    <>
      <PageMeta
        title={`College intake | ${SITE.name}`}
        description="Submit your college project details — register number, guide, abstract PDF, and review dates."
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
                Tell us your register number, guide, topic status, and optional review dates. After submit,
                pay the {formatINR(COLLEGE_ADVANCE_INR)} advance to lock your slot — that is when we put
                your project on the delivery track for the dates you share.
              </p>
            </header>

            <form
                onSubmit={handleSubmit}
                onKeyDown={(e) => {
                  // Never let Enter submit the form — advance payment must be intentional.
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
                    <div className="rounded-2xl border border-primary/20 bg-primary/5 p-4">
                      <div className="flex items-start gap-3">
                        <span className="mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-primary text-primary-foreground">
                          <Lock className="h-4 w-4" aria-hidden />
                        </span>
                        <div className="min-w-0 space-y-1.5 text-sm">
                          <p className="font-semibold text-foreground">
                            Pay {formatINR(COLLEGE_ADVANCE_INR)} to go on track
                          </p>
                          <p className="leading-relaxed text-muted-foreground">
                            Package {formatINR(COLLEGE_PACKAGE_INR)} · advance {formatINR(COLLEGE_ADVANCE_INR)} now ·
                            remaining {formatINR(COLLEGE_BALANCE_INR)} before handover. After you submit this form
                            you will pay the advance — only then do we schedule delivery against your review /
                            viva dates.
                          </p>
                        </div>
                      </div>
                    </div>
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
                          {abstractFile ? abstractFile.name : 'Choose PDF file'}
                        </span>
                        <input
                          type="file"
                          accept="application/pdf,.pdf"
                          className="hidden"
                          onChange={(e) => setAbstractFile(e.target.files?.[0] ?? null)}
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
                    {turnstileRequired ? (
                      <div className="rounded-xl border border-border bg-muted/20 p-3">
                        <p className="mb-2 text-xs font-medium text-muted-foreground">
                          Security check
                        </p>
                        <TurnstileWidget
                          ref={turnstileRef}
                          siteKey={TURNSTILE_SITE_KEY}
                          action="college_intake"
                          onToken={onTurnstileToken}
                        />
                      </div>
                    ) : null}
                  </div>
                )}

                <div className="flex gap-3 border-t border-border pt-6">
                  {step > 1 && (
                    <Button
                      type="button"
                      variant="outline"
                      className="h-11 flex-1 rounded-xl"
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
                      disabled={submitting || (turnstileRequired && !turnstileToken)}
                      onClick={() => void submitIntake()}
                    >
                      {submitting ? (
                        <>
                          <Loader2 className="h-4 w-4 animate-spin" aria-hidden />
                          Sending…
                        </>
                      ) : (
                        <>
                          <Send className="h-4 w-4" aria-hidden />
                          Continue to advance payment
                        </>
                      )}
                    </Button>
                  )}
                </div>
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
