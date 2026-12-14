import { useRef, useState } from 'react';
import { ArrowLeft, ArrowRight, Send, Sparkles } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { Progress } from '@/components/ui/progress';
import { Card, CardContent } from '@/components/ui/card';
import OptionPicker from '@/components/contact/OptionPicker';
import { INQUIRY_KINDS, PROJECT_TYPES, STUDENT_STAGES } from './constants';
import { useLocalePricing } from '@/hooks/use-locale-pricing';
import { CLARITY_EVENTS, trackClarityEvent } from '@/lib/clarity';
import { submitContactInquiry } from '@/lib/contact-api';
import type { ContactInquiryKind } from '@/lib/contact-form';
import { IS_COLLEGE_PROJECT } from '@/lib/features';
import { cn } from '@/lib/utils';
import toast from 'react-hot-toast';
import { captureEvent, identifyUser } from '@/lib/captureEvent';
import { scrollToSection } from '@/lib/scroll';

export type LeadFormData = {
  name: string;
  email: string;
  inquiryKind: ContactInquiryKind;
  projectType: string;
  budget: string;
  topic: string;
  stage: string;
  preferredStack: string;
  message: string;
};

const initialData: LeadFormData = {
  name: '',
  email: '',
  inquiryKind: 'client',
  projectType: '',
  budget: '',
  topic: '',
  stage: '',
  preferredStack: '',
  message: '',
};

const STEPS = [
  { id: 1, title: 'About you', description: 'How can we reach you?' },
  { id: 2, title: 'Your project', description: 'What are you building?' },
  { id: 3, title: 'Details', description: 'Tell us more' },
];

type MultiStepFormProps = {
  onBookCall?: () => void;
};

const toastStyle = {
  background: 'hsl(var(--card))',
  color: 'hsl(var(--foreground))',
  border: '1px solid hsl(var(--primary))',
};

const MultiStepForm = ({ onBookCall }: MultiStepFormProps) => {
  const { getBudgetRangeOptions } = useLocalePricing();
  const budgetRanges = getBudgetRangeOptions();
  const formStartedAt = useRef(Date.now());
  const [step, setStep] = useState(1);
  const [formData, setFormData] = useState<LeadFormData>(initialData);
  const [companyWebsite, setCompanyWebsite] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);

  const isStudentPath = IS_COLLEGE_PROJECT && formData.inquiryKind === 'student';
  const progress = (step / STEPS.length) * 100;

  const updateField = <K extends keyof LeadFormData>(field: K, value: LeadFormData[K]) => {
    setFormData((prev) => ({ ...prev, [field]: value }));
  };

  const setInquiryKind = (kind: ContactInquiryKind) => {
    setFormData((prev) => ({
      ...prev,
      inquiryKind: kind,
      projectType: kind === 'student' ? 'student-project' : prev.inquiryKind === 'student' ? '' : prev.projectType,
      budget: kind === 'student' ? '' : prev.budget,
      topic: kind === 'client' ? '' : prev.topic,
      stage: kind === 'client' ? '' : prev.stage,
      preferredStack: kind === 'client' ? '' : prev.preferredStack,
    }));
  };

  const validateStep = (): boolean => {
    if (step === 1) {
      if (!formData.name.trim() || !formData.email.trim()) {
        toast.error('Please enter your name and email.');
        return false;
      }
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(formData.email)) {
        toast.error('Please enter a valid email address.');
        return false;
      }
    }
    if (step === 2) {
      if (IS_COLLEGE_PROJECT && !formData.inquiryKind) {
        toast.error('Please choose what you need help with.');
        return false;
      }
      if (isStudentPath) {
        if (!formData.topic.trim() || !formData.stage || !formData.preferredStack.trim()) {
          toast.error('Please share your topic, current stage, and preferred tech stack.');
          return false;
        }
      } else if (!formData.projectType || !formData.budget) {
        toast.error('Please select project type and budget range.');
        return false;
      }
    }
    if (step === 3 && !formData.message.trim()) {
      toast.error(
        isStudentPath
          ? 'Please share what you have discussed so far and any deadlines.'
          : 'Please tell us about your project.'
      );
      return false;
    }
    return true;
  };

  const handleNext = () => {
    if (!validateStep()) return;
    captureEvent('contact_form_step_completed', {
      step_completed: step,
      step_title: STEPS[step - 1].title,
      inquiry_kind: formData.inquiryKind,
    });
    setStep((s) => Math.min(s + 1, STEPS.length));
  };

  const handleBack = () => setStep((s) => Math.max(s - 1, 1));

  const offerBookCall = () => {
    toast.error(
      "We couldn't save your inquiry just now. Book a free call instead — pick a time that works.",
      { duration: 7000, style: toastStyle }
    );
    onBookCall?.();
    scrollToSection('contact');
  };

  const handleSubmit = async () => {
    if (!validateStep()) return;

    setIsSubmitting(true);
    try {
      const result = await submitContactInquiry({
        name: formData.name,
        email: formData.email,
        inquiryKind: isStudentPath ? 'student' : 'client',
        projectType: isStudentPath ? 'student-project' : formData.projectType,
        budget: isStudentPath ? '' : formData.budget,
        topic: isStudentPath ? formData.topic : '',
        stage: isStudentPath ? formData.stage : '',
        preferredStack: isStudentPath ? formData.preferredStack : '',
        message: formData.message,
        companyWebsite,
        formStartedAt: formStartedAt.current,
      });
      if (result.ok === false) {
        if (result.fallback === 'book_call') {
          offerBookCall();
        } else {
          toast.error(result.message);
        }
        return;
      }

      trackClarityEvent(CLARITY_EVENTS.CONTACT_SUBMIT, {
        project_type: isStudentPath ? 'student-project' : formData.projectType,
        budget: isStudentPath ? 'college-na' : formData.budget,
        inquiry_kind: isStudentPath ? 'student' : 'client',
      });
      captureEvent('contact_form_submitted', {
        project_type: isStudentPath ? 'student-project' : formData.projectType,
        budget: isStudentPath ? 'college-na' : formData.budget,
        inquiry_kind: isStudentPath ? 'student' : 'client',
      });
      identifyUser(formData.email, { name: formData.name, email: formData.email });
      toast.success("You're in! We'll reply within 2 hours with next steps.", {
        duration: 5000,
        style: toastStyle,
      });
      setFormData(initialData);
      setCompanyWebsite('');
      formStartedAt.current = Date.now();
      setStep(1);
    } catch {
      offerBookCall();
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <Card variant="elevated" className="shadow-large">
      <CardContent className="p-4 sm:p-6 md:p-10">
        <div className="mb-8">
          <div className="mb-3 flex items-center justify-between text-sm">
            <span className="font-medium text-foreground">
              Step {step} of {STEPS.length}
            </span>
            <span className="text-muted-foreground">{STEPS[step - 1].title}</span>
          </div>
          <Progress value={progress} className="h-2" />
          <p className="text-caption mt-2 text-muted-foreground">{STEPS[step - 1].description}</p>
        </div>

        <form onSubmit={(e) => e.preventDefault()}>
          <input
            type="text"
            name="companyWebsite"
            value={companyWebsite}
            onChange={(e) => setCompanyWebsite(e.target.value)}
            tabIndex={-1}
            autoComplete="off"
            aria-hidden="true"
            className="pointer-events-none absolute -left-[9999px] h-0 w-0 opacity-0"
          />
          <div key={step} className={cn(step === 2 && 'space-y-8')}>
            {step === 1 && (
              <div className="space-y-5">
                <div>
                  <label htmlFor="lead-name" className="mb-2 block text-sm font-medium">
                    Full name <span className="text-destructive">*</span>
                  </label>
                  <Input
                    id="lead-name"
                    value={formData.name}
                    onChange={(e) => updateField('name', e.target.value)}
                    placeholder="Your name"
                    autoComplete="name"
                    className="h-12 rounded-xl"
                  />
                </div>
                <div>
                  <label htmlFor="lead-email" className="mb-2 block text-sm font-medium">
                    {IS_COLLEGE_PROJECT ? 'Email' : 'Work email'}{' '}
                    <span className="text-destructive">*</span>
                  </label>
                  <Input
                    id="lead-email"
                    type="email"
                    value={formData.email}
                    onChange={(e) => updateField('email', e.target.value)}
                    placeholder={IS_COLLEGE_PROJECT ? 'you@college.edu or you@company.com' : 'you@company.com'}
                    autoComplete="email"
                    className="h-12 rounded-xl"
                  />
                </div>
              </div>
            )}

            {step === 2 && (
              <>
                {IS_COLLEGE_PROJECT && (
                  <OptionPicker
                    label="What do you need?"
                    required
                    value={formData.inquiryKind}
                    options={INQUIRY_KINDS}
                    onChange={(v) => setInquiryKind(v as ContactInquiryKind)}
                    columns={2}
                  />
                )}

                {isStudentPath ? (
                  <>
                    <div>
                      <label htmlFor="lead-topic" className="mb-2 block text-sm font-medium">
                        Project topic / title <span className="text-destructive">*</span>
                      </label>
                      <Input
                        id="lead-topic"
                        value={formData.topic}
                        onChange={(e) => updateField('topic', e.target.value)}
                        placeholder="e.g. IoT smart irrigation / ML fake news detector"
                        className="h-12 rounded-xl"
                      />
                    </div>
                    <OptionPicker
                      label="Where are you right now?"
                      required
                      value={formData.stage}
                      options={STUDENT_STAGES}
                      onChange={(v) => updateField('stage', v)}
                    />
                    <div>
                      <label htmlFor="lead-stack" className="mb-2 block text-sm font-medium">
                        Preferred tech stack <span className="text-destructive">*</span>
                      </label>
                      <Input
                        id="lead-stack"
                        value={formData.preferredStack}
                        onChange={(e) => updateField('preferredStack', e.target.value)}
                        placeholder="e.g. Python, Flask, MySQL · or ESP32 + sensors"
                        className="h-12 rounded-xl"
                      />
                    </div>
                  </>
                ) : (
                  <>
                    <OptionPicker
                      label="Project type"
                      required
                      value={formData.projectType}
                      options={PROJECT_TYPES}
                      onChange={(v) => updateField('projectType', v)}
                      columns={2}
                    />
                    <OptionPicker
                      label="Budget range"
                      required
                      value={formData.budget}
                      options={budgetRanges}
                      onChange={(v) => updateField('budget', v)}
                    />
                  </>
                )}
              </>
            )}

            {step === 3 && (
              <div>
                <label htmlFor="lead-message" className="mb-2 block text-sm font-medium">
                  {isStudentPath ? 'What have you discussed so far?' : 'Project details'}{' '}
                  <span className="text-destructive">*</span>
                </label>
                <Textarea
                  id="lead-message"
                  value={formData.message}
                  onChange={(e) => updateField('message', e.target.value)}
                  placeholder={
                    isStudentPath
                      ? 'Guide discussions, college requirements, deadline, team size, hardware/kit notes…'
                      : 'Goals, timeline, links to references...'
                  }
                  rows={6}
                  className="resize-none rounded-xl"
                />
                <p className="text-caption mt-3 flex items-center gap-1.5 text-muted-foreground">
                  <Sparkles className="h-3.5 w-3.5 text-primary" aria-hidden />
                  {isStudentPath
                    ? 'No budget needed here — we reply with the right student-project path'
                    : 'Free consultation included'}
                </p>
              </div>
            )}
          </div>

          <div className="mt-8 flex gap-3 border-t border-border pt-6">
            {step > 1 && (
              <Button
                type="button"
                variant="outline"
                onClick={handleBack}
                className="h-12 flex-1 rounded-xl"
              >
                <ArrowLeft className="h-4 w-4" />
                Back
              </Button>
            )}
            {step < 3 ? (
              <Button
                type="button"
                variant="gradient"
                onClick={handleNext}
                className="h-12 flex-1 rounded-xl"
              >
                Continue
                <ArrowRight className="h-4 w-4" />
              </Button>
            ) : (
              <Button
                type="button"
                variant="gradient"
                disabled={isSubmitting}
                onClick={handleSubmit}
                className="h-12 flex-1 rounded-xl"
              >
                {isSubmitting ? (
                  <>
                    <span className="h-5 w-5 animate-spin rounded-full border-2 border-white/30 border-t-white" />
                    Sending...
                  </>
                ) : (
                  <>
                    <Send className="h-5 w-5" />
                    Submit inquiry
                  </>
                )}
              </Button>
            )}
          </div>
        </form>

        <p className="text-caption mt-6 border-t border-border pt-6 text-center text-muted-foreground">
          By submitting, you agree to our Privacy Policy. We never share your data.
        </p>
      </CardContent>
    </Card>
  );
};

export default MultiStepForm;
