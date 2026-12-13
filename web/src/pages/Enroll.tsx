import { useEffect, useMemo, useState, type ReactNode } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { ArrowLeft, ArrowRight, Check, Loader2, Sparkles } from 'lucide-react';
import toast from 'react-hot-toast';
import Navbar from '@/components/Navbar';
import Footer from '@/components/Footer';
import PageContainer from '@/components/layout/PageContainer';
import PageMeta from '@/components/seo/PageMeta';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { Progress } from '@/components/ui/progress';
import IotHardwareNotice from '@/components/student-projects/IotHardwareNotice';
import {
  DOMAIN_BY_ID,
  isIotStudentProject,
  LEVEL_LABELS,
  STUDENT_PROJECTS,
  formatINR,
} from '@/components/student-projects/data';
import { ApiError } from '@/lib/api';
import { createEnrollment, resumeEnrollment } from '@/lib/enrollment-api';
import {
  ENROLL_PATH,
  enrollmentCheckoutUrl,
  IS_COLLEGE_PROJECT,
  STUDENT_PROJECTS_PATH,
} from '@/lib/features';
import { SITE } from '@/lib/site';
import { cn } from '@/lib/utils';

const STEPS = [
  { id: 1, title: 'About you', description: 'How can we reach you?' },
  { id: 2, title: 'College', description: 'Campus & course details' },
  { id: 3, title: 'Project needs', description: 'Deadline, team & extras' },
  { id: 4, title: 'Review', description: 'Confirm before payment' },
] as const;

const DELIVERABLE_OPTIONS = [
  { id: 'abstract' as const, label: 'Abstract' },
  { id: 'documentation' as const, label: 'Documentation' },
  { id: 'source' as const, label: 'Source code' },
  { id: 'ppt' as const, label: 'PPT / reviews' },
  { id: 'viva_support' as const, label: 'Viva support' },
  { id: 'setup_help' as const, label: 'Setup help' },
];

type FormState = {
  name: string;
  email: string;
  phone: string;
  college: string;
  course: string;
  yearOrSemester: string;
  rollNumber: string;
  projectLevel: 'mini' | 'final' | '';
  teamSize: string;
  deadline: string;
  deliverables: string[];
  customizations: string;
  notes: string;
};

const initialForm: FormState = {
  name: '',
  email: '',
  phone: '',
  college: '',
  course: '',
  yearOrSemester: '',
  rollNumber: '',
  projectLevel: '',
  teamSize: '1',
  deadline: '',
  deliverables: ['abstract', 'documentation', 'source'],
  customizations: '',
  notes: '',
};

const Enroll = () => {
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const projectId = params.get('project') ?? '';
  const project = useMemo(
    () => STUDENT_PROJECTS.find((item) => item.id === projectId) ?? null,
    [projectId]
  );

  const [step, setStep] = useState(1);
  const [form, setForm] = useState<FormState>(initialForm);
  const [submitting, setSubmitting] = useState(false);
  const [resuming, setResuming] = useState(false);

  useEffect(() => {
    window.scrollTo({ top: 0 });
  }, [step]);

  useEffect(() => {
    if (!project) return;
    setForm((prev) => ({
      ...prev,
      projectLevel: project.level === 'final-year' ? 'final' : 'mini',
    }));
  }, [project]);

  const update = <K extends keyof FormState>(field: K, value: FormState[K]) => {
    setForm((prev) => ({ ...prev, [field]: value }));
  };

  const toggleDeliverable = (id: FormState['deliverables'][number]) => {
    setForm((prev) => ({
      ...prev,
      deliverables: prev.deliverables.includes(id)
        ? prev.deliverables.filter((item) => item !== id)
        : [...prev.deliverables, id],
    }));
  };

  const validateStep = (): boolean => {
    if (step === 1) {
      if (!form.name.trim() || !form.email.trim() || !form.phone.trim()) {
        toast.error('Please enter your name, email and phone.');
        return false;
      }
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(form.email)) {
        toast.error('Please enter a valid email address.');
        return false;
      }
      if (!/^\+?[0-9\s-]{7,20}$/.test(form.phone)) {
        toast.error('Please enter a valid phone / WhatsApp number.');
        return false;
      }
    }
    if (step === 2 && !form.college.trim()) {
      toast.error('College name is required.');
      return false;
    }
    if (step === 3) {
      const team = Number(form.teamSize);
      if (!Number.isFinite(team) || team < 1 || team > 10) {
        toast.error('Team size must be between 1 and 10.');
        return false;
      }
    }
    return true;
  };

  const handleResume = async () => {
    if (!form.email.trim() || !form.phone.trim()) {
      toast.error('Enter the email and phone you used earlier to resume.');
      return;
    }
    setResuming(true);
    try {
      const { enrollment } = await resumeEnrollment({
        email: form.email.trim(),
        phone: form.phone.trim(),
        projectId: project?.id,
      });
      toast.success('Open enrollment found — continuing to payment.');
      navigate(enrollmentCheckoutUrl(enrollment.enrollment_id, enrollment.checkout_key));
    } catch (error) {
      toast.error(error instanceof ApiError ? error.message : 'No open enrollment found.');
    } finally {
      setResuming(false);
    }
  };

  const handleSubmit = async () => {
    if (!project || !validateStep()) return;
    setSubmitting(true);
    try {
      const { enrollment } = await createEnrollment({
        projectId: project.id,
        student: {
          name: form.name.trim(),
          email: form.email.trim(),
          phone: form.phone.trim(),
          college: form.college.trim(),
          ...(form.course.trim() ? { course: form.course.trim() } : {}),
          ...(form.yearOrSemester.trim() ? { yearOrSemester: form.yearOrSemester.trim() } : {}),
          ...(form.rollNumber.trim() ? { rollNumber: form.rollNumber.trim() } : {}),
        },
        ...(form.projectLevel ? { projectLevel: form.projectLevel } : {}),
        teamSize: Number(form.teamSize) || 1,
        ...(form.deadline.trim() ? { deadline: form.deadline.trim() } : {}),
        deliverables: form.deliverables as CreateEnrollmentPayloadDeliverables,
        ...(form.customizations.trim() ? { customizations: form.customizations.trim() } : {}),
        ...(form.notes.trim() ? { notes: form.notes.trim() } : {}),
      });
      toast.success('Details saved — continue to secure payment.');
      navigate(enrollmentCheckoutUrl(enrollment.enrollment_id, enrollment.checkout_key));
    } catch (error) {
      toast.error(error instanceof ApiError ? error.message : 'Could not save your details.');
    } finally {
      setSubmitting(false);
    }
  };

  if (!IS_COLLEGE_PROJECT) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-background px-4 text-center">
        <div>
          <p className="text-lg font-semibold text-foreground">Enrollment is unavailable</p>
          <Button asChild className="mt-4" variant="cta">
            <Link to="/">Back home</Link>
          </Button>
        </div>
      </div>
    );
  }

  if (!project) {
    return (
      <>
        <Navbar />
        <main className="mx-auto max-w-lg px-4 pb-20 pt-32 text-center">
          <p className="text-lg font-semibold text-foreground">Pick a project first</p>
          <p className="mt-2 text-sm text-muted-foreground">
            Enrollment starts from the student projects catalog.
          </p>
          <Button asChild className="mt-6" variant="cta">
            <Link to={STUDENT_PROJECTS_PATH}>Browse projects</Link>
          </Button>
        </main>
        <Footer />
      </>
    );
  }

  const progress = (step / STEPS.length) * 100;

  return (
    <>
      <PageMeta
        title={`Enroll · ${project.title} | ${SITE.name}`}
        description={`Share your college project details before paying for ${project.title}.`}
        canonicalPath={ENROLL_PATH}
        noIndex
      />
      <div className="relative min-h-screen overflow-hidden bg-background">
        <div
          aria-hidden
          className="pointer-events-none absolute inset-0 bg-[radial-gradient(ellipse_at_top,_hsl(var(--primary)/0.1),_transparent_55%)]"
        />
        <Navbar />
        <main className="relative pb-20 pt-28 sm:pt-32">
          <PageContainer>
            <div className="mx-auto max-w-2xl">
              <Link
                to={STUDENT_PROJECTS_PATH}
                className="inline-flex items-center gap-1.5 text-sm text-muted-foreground transition hover:text-foreground"
              >
                <ArrowLeft className="h-4 w-4" aria-hidden />
                Back to projects
              </Link>

              <div className="mt-6 rounded-[1.75rem] border border-border bg-card p-5 shadow-soft sm:p-8">
                <div className="flex flex-wrap items-start justify-between gap-3 border-b border-border/70 pb-5">
                  <div>
                    <p className="text-xs font-semibold uppercase tracking-[0.16em] text-primary">Student intake</p>
                    <h1 className="mt-1 text-2xl font-bold tracking-tight text-foreground">{project.title}</h1>
                    <p className="mt-1 text-sm text-muted-foreground">
                      {project.code} · {DOMAIN_BY_ID[project.domain].label} · {LEVEL_LABELS[project.level]}
                    </p>
                  </div>
                  <div className="rounded-xl border border-primary/20 bg-primary/5 px-3 py-2 text-right">
                    <p className="text-xs text-muted-foreground">Project fee</p>
                    <p className="text-lg font-bold tabular-nums text-foreground">{formatINR(project.price)}</p>
                  </div>
                </div>

                <div className="mt-5 space-y-2">
                  <div className="flex items-center justify-between text-xs font-medium text-muted-foreground">
                    <span>
                      Step {step} of {STEPS.length} · {STEPS[step - 1].title}
                    </span>
                    <span>{Math.round(progress)}%</span>
                  </div>
                  <Progress value={progress} className="h-2" />
                </div>

                {project && isIotStudentProject(project) && (
                  <div className="mb-6">
                    <IotHardwareNotice variant="compact" />
                  </div>
                )}

                <div className="mt-6 space-y-4">
                  {step === 1 && (
                    <>
                      <Field label="Full name *">
                        <Input
                          value={form.name}
                          onChange={(e) => update('name', e.target.value)}
                          maxLength={120}
                          className="payment-field"
                        />
                      </Field>
                      <div className="grid gap-4 sm:grid-cols-2">
                        <Field label="Email *">
                          <Input
                            type="email"
                            value={form.email}
                            onChange={(e) => update('email', e.target.value)}
                            maxLength={254}
                            className="payment-field"
                          />
                        </Field>
                        <Field label="Phone / WhatsApp *">
                          <Input
                            type="tel"
                            value={form.phone}
                            onChange={(e) => update('phone', e.target.value)}
                            maxLength={20}
                            placeholder="+91 98765 43210"
                            className="payment-field"
                          />
                        </Field>
                      </div>
                      <button
                        type="button"
                        onClick={() => void handleResume()}
                        disabled={resuming}
                        className="text-sm font-medium text-primary underline-offset-4 hover:underline"
                      >
                        {resuming ? 'Looking up…' : 'Already started? Resume with email + phone'}
                      </button>
                    </>
                  )}

                  {step === 2 && (
                    <>
                      <Field label="College *">
                        <Input
                          value={form.college}
                          onChange={(e) => update('college', e.target.value)}
                          maxLength={200}
                          className="payment-field"
                        />
                      </Field>
                      <div className="grid gap-4 sm:grid-cols-2">
                        <Field label="Course / branch">
                          <Input
                            value={form.course}
                            onChange={(e) => update('course', e.target.value)}
                            maxLength={120}
                            placeholder="B.E. CSE"
                            className="payment-field"
                          />
                        </Field>
                        <Field label="Year / semester">
                          <Input
                            value={form.yearOrSemester}
                            onChange={(e) => update('yearOrSemester', e.target.value)}
                            maxLength={60}
                            placeholder="3rd year / Sem 6"
                            className="payment-field"
                          />
                        </Field>
                      </div>
                      <Field label="Roll number (optional)">
                        <Input
                          value={form.rollNumber}
                          onChange={(e) => update('rollNumber', e.target.value)}
                          maxLength={60}
                          className="payment-field"
                        />
                      </Field>
                    </>
                  )}

                  {step === 3 && (
                    <>
                      <div className="grid gap-4 sm:grid-cols-2">
                        <Field label="Project level">
                          <div className="grid grid-cols-2 gap-2">
                            {(['mini', 'final'] as const).map((level) => (
                              <button
                                key={level}
                                type="button"
                                onClick={() => update('projectLevel', level)}
                                className={cn(
                                  'rounded-xl border px-3 py-2.5 text-sm font-medium transition',
                                  form.projectLevel === level
                                    ? 'border-primary bg-primary/10 text-primary'
                                    : 'border-border bg-background text-muted-foreground hover:border-primary/40'
                                )}
                              >
                                {level === 'mini' ? 'Mini project' : 'Final year'}
                              </button>
                            ))}
                          </div>
                        </Field>
                        <Field label="Team size">
                          <Input
                            type="number"
                            min={1}
                            max={10}
                            value={form.teamSize}
                            onChange={(e) => update('teamSize', e.target.value)}
                            className="payment-field"
                          />
                        </Field>
                      </div>
                      <Field label="Submission / review deadline">
                        <Input
                          value={form.deadline}
                          onChange={(e) => update('deadline', e.target.value)}
                          placeholder="e.g. 20 Apr 2026 · 2nd review"
                          maxLength={120}
                          className="payment-field"
                        />
                      </Field>
                      <div>
                        <p className="mb-2 text-sm font-medium text-foreground">Deliverables needed</p>
                        <div className="flex flex-wrap gap-2">
                          {DELIVERABLE_OPTIONS.map((option) => {
                            const active = form.deliverables.includes(option.id);
                            return (
                              <button
                                key={option.id}
                                type="button"
                                onClick={() => toggleDeliverable(option.id)}
                                className={cn(
                                  'inline-flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-xs font-medium transition',
                                  active
                                    ? 'border-primary bg-primary/10 text-primary'
                                    : 'border-border text-muted-foreground hover:border-primary/40'
                                )}
                              >
                                {active && <Check className="h-3 w-3" aria-hidden />}
                                {option.label}
                              </button>
                            );
                          })}
                        </div>
                      </div>
                      <Field label="Custom changes">
                        <Textarea
                          rows={3}
                          value={form.customizations}
                          onChange={(e) => update('customizations', e.target.value)}
                          maxLength={1000}
                          placeholder="Extra modules, UI tweaks, dataset preferences…"
                          className="payment-field"
                        />
                      </Field>
                      <Field label="Notes for our team">
                        <Textarea
                          rows={2}
                          value={form.notes}
                          onChange={(e) => update('notes', e.target.value)}
                          maxLength={1000}
                          className="payment-field"
                        />
                      </Field>
                    </>
                  )}

                  {step === 4 && (
                    <div className="space-y-4 rounded-2xl border border-border/80 bg-muted/20 p-4">
                      <ReviewRow label="Student" value={`${form.name} · ${form.email} · ${form.phone}`} />
                      <ReviewRow
                        label="College"
                        value={[form.college, form.course, form.yearOrSemester, form.rollNumber]
                          .filter(Boolean)
                          .join(' · ')}
                      />
                      <ReviewRow
                        label="Needs"
                        value={[
                          form.projectLevel === 'final' ? 'Final year' : form.projectLevel === 'mini' ? 'Mini' : null,
                          `Team of ${form.teamSize}`,
                          form.deadline ? `Deadline ${form.deadline}` : null,
                          form.deliverables.join(', '),
                        ]
                          .filter(Boolean)
                          .join(' · ')}
                      />
                      {(form.customizations || form.notes) && (
                        <ReviewRow label="Notes" value={[form.customizations, form.notes].filter(Boolean).join('\n')} />
                      )}
                      <div className="rounded-xl border border-primary/25 bg-primary/5 p-3 text-sm text-foreground">
                        <Sparkles className="mb-1 inline h-4 w-4 text-primary" aria-hidden /> After you confirm, you&apos;ll
                        land on secure checkout for {formatINR(project.price)}. Referral codes apply on the next step.
                      </div>
                    </div>
                  )}
                </div>

                <div className="mt-8 flex items-center justify-between gap-3">
                  <Button
                    type="button"
                    variant="ghost"
                    disabled={step === 1 || submitting}
                    onClick={() => setStep((s) => Math.max(1, s - 1))}
                  >
                    <ArrowLeft aria-hidden />
                    Back
                  </Button>
                  {step < STEPS.length ? (
                    <Button
                      type="button"
                      variant="cta"
                      onClick={() => {
                        if (!validateStep()) return;
                        setStep((s) => Math.min(STEPS.length, s + 1));
                      }}
                    >
                      Continue
                      <ArrowRight aria-hidden />
                    </Button>
                  ) : (
                    <Button type="button" variant="cta" disabled={submitting} onClick={() => void handleSubmit()}>
                      {submitting ? <Loader2 className="animate-spin" aria-hidden /> : null}
                      {submitting ? 'Saving…' : 'Save & continue to payment'}
                    </Button>
                  )}
                </div>
              </div>
            </div>
          </PageContainer>
        </main>
        <Footer />
      </div>
    </>
  );
};

type CreateEnrollmentPayloadDeliverables = Array<
  'abstract' | 'documentation' | 'source' | 'ppt' | 'viva_support' | 'setup_help'
>;

const Field = ({ label, children }: { label: string; children: ReactNode }) => (
  <div className="space-y-1.5">
    <Label className="text-sm font-medium text-foreground">{label}</Label>
    {children}
  </div>
);

const ReviewRow = ({ label, value }: { label: string; value: string }) => (
  <div>
    <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-muted-foreground">{label}</p>
    <p className="mt-1 whitespace-pre-wrap text-sm text-foreground">{value}</p>
  </div>
);

export default Enroll;
