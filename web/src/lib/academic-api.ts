import { apiRequest, apiUrl } from '@/lib/api';

export type AcademicProjectCreatePayload = {
  studentName: string;
  phone: string;
  email: string;
  registerNumber: string;
  college: string;
  course?: string;
  yearOrSemester?: string;
  projectTitle: string;
  guideName: string;
  techStack?: string;
  topicFinalized: boolean;
  techFinalized: boolean;
  guideAuthorized: boolean;
  firstReviewAt?: string;
  secondReviewAt?: string;
  vivaAt?: string;
  notes?: string;
  companyWebsite?: string;
  formStartedAt?: number;
  turnstileToken?: string;
  abstractFile?: File | null;
};

export type AcademicProjectCheckout = {
  id: string;
  checkout_key: string | null;
  status: string;
  student: {
    name: string;
    phone: string;
    email: string;
    register_number: string;
    college: string;
    course: string | null;
    year_or_semester: string | null;
  };
  project: {
    title: string;
    guide_name: string;
    tech_stack: string | null;
    topic_finalized: boolean;
    tech_finalized: boolean;
    guide_authorized: boolean;
  };
  payment: {
    amount_agreed_inr: number | null;
    advance_agreed_inr: number | null;
    amount_received_inr: number;
    balance_inr: number | null;
    advance_paise: number;
    advance_paid: boolean;
  };
  razorpay_order_id: string | null;
  receipt: string | null;
  advance_paid_at: string | null;
};

type AcademicApiResult =
  | { ok: true; project: AcademicProjectCheckout }
  | { ok: false; message: string };

export async function submitAcademicProject(
  payload: AcademicProjectCreatePayload
): Promise<AcademicApiResult> {
  const form = new FormData();
  form.append('studentName', payload.studentName);
  form.append('phone', payload.phone);
  form.append('email', payload.email);
  form.append('registerNumber', payload.registerNumber);
  form.append('college', payload.college);
  if (payload.course) form.append('course', payload.course);
  if (payload.yearOrSemester) form.append('yearOrSemester', payload.yearOrSemester);
  form.append('projectTitle', payload.projectTitle);
  form.append('guideName', payload.guideName);
  if (payload.techStack) form.append('techStack', payload.techStack);
  form.append('topicFinalized', String(payload.topicFinalized));
  form.append('techFinalized', String(payload.techFinalized));
  form.append('guideAuthorized', String(payload.guideAuthorized));
  if (payload.firstReviewAt) form.append('firstReviewAt', payload.firstReviewAt);
  if (payload.secondReviewAt) form.append('secondReviewAt', payload.secondReviewAt);
  if (payload.vivaAt) form.append('vivaAt', payload.vivaAt);
  if (payload.notes) form.append('notes', payload.notes);
  form.append('companyWebsite', payload.companyWebsite ?? '');
  if (payload.formStartedAt) form.append('formStartedAt', String(payload.formStartedAt));
  if (payload.turnstileToken) {
    form.append('turnstileToken', payload.turnstileToken);
    form.append('cf-turnstile-response', payload.turnstileToken);
  }
  if (payload.abstractFile) form.append('abstract', payload.abstractFile);

  try {
    const response = await fetch(apiUrl('/api/academic-projects'), {
      method: 'POST',
      body: form,
    });
    const data = (await response.json().catch(() => null)) as
      | { message?: string; error?: string; project?: AcademicProjectCheckout }
      | null;
    if (!response.ok) {
      return {
        ok: false,
        message: data?.message ?? data?.error ?? 'Could not submit your intake. Please try again.',
      };
    }
    if (!data?.project?.id || !data.project.checkout_key) {
      return {
        ok: false,
        message: 'Intake saved but checkout could not start. Please contact us on WhatsApp.',
      };
    }
    return { ok: true, project: data.project };
  } catch {
    return {
      ok: false,
      message: 'Network error. Check your connection or WhatsApp us directly.',
    };
  }
}

export const fetchAcademicProjectCheckout = (id: string, checkoutKey: string) =>
  apiRequest<{ ok: true; project: AcademicProjectCheckout }>(
    `/api/academic-projects/${encodeURIComponent(id)}?key=${encodeURIComponent(checkoutKey)}`
  );

export type AcademicCheckoutDraft = {
  id: string;
  checkout_key: string;
  status: string;
  academic_project_id: string | null;
  student: AcademicProjectCheckout['student'];
  project: AcademicProjectCheckout['project'];
  payment: {
    amount_agreed_inr: number;
    advance_agreed_inr: number;
    advance_paise: number;
    advance_paid: boolean;
  };
  razorpay_order_id: string | null;
  receipt: string | null;
  has_abstract: boolean;
};

type AcademicCheckoutResult =
  | { ok: true; checkout: AcademicCheckoutDraft }
  | { ok: false; message: string };

export async function startAcademicCheckout(
  payload: AcademicProjectCreatePayload
): Promise<AcademicCheckoutResult> {
  const form = new FormData();
  form.append('studentName', payload.studentName);
  form.append('phone', payload.phone);
  form.append('email', payload.email);
  form.append('registerNumber', payload.registerNumber);
  form.append('college', payload.college);
  if (payload.course) form.append('course', payload.course);
  if (payload.yearOrSemester) form.append('yearOrSemester', payload.yearOrSemester);
  form.append('projectTitle', payload.projectTitle);
  form.append('guideName', payload.guideName);
  if (payload.techStack) form.append('techStack', payload.techStack);
  form.append('topicFinalized', String(payload.topicFinalized));
  form.append('techFinalized', String(payload.techFinalized));
  form.append('guideAuthorized', String(payload.guideAuthorized));
  if (payload.firstReviewAt) form.append('firstReviewAt', payload.firstReviewAt);
  if (payload.secondReviewAt) form.append('secondReviewAt', payload.secondReviewAt);
  if (payload.vivaAt) form.append('vivaAt', payload.vivaAt);
  if (payload.notes) form.append('notes', payload.notes);
  form.append('companyWebsite', payload.companyWebsite ?? '');
  if (payload.formStartedAt) form.append('formStartedAt', String(payload.formStartedAt));
  if (payload.turnstileToken) {
    form.append('turnstileToken', payload.turnstileToken);
    form.append('cf-turnstile-response', payload.turnstileToken);
  }
  if (payload.abstractFile) form.append('abstract', payload.abstractFile);

  try {
    const response = await fetch(apiUrl('/api/academic-projects/checkout'), {
      method: 'POST',
      body: form,
    });
    const data = (await response.json().catch(() => null)) as
      | { message?: string; error?: string; checkout?: AcademicCheckoutDraft }
      | null;
    if (!response.ok) {
      return {
        ok: false,
        message: data?.message ?? data?.error ?? 'Could not start advance payment. Please try again.',
      };
    }
    if (!data?.checkout?.id || !data.checkout.checkout_key) {
      return {
        ok: false,
        message: 'Could not start checkout. Please try again or WhatsApp us.',
      };
    }
    return { ok: true, checkout: data.checkout };
  } catch {
    return {
      ok: false,
      message: 'Network error. Check your connection or WhatsApp us directly.',
    };
  }
}

export const fetchAcademicCheckoutDraft = (id: string, checkoutKey: string) =>
  apiRequest<{ ok: true; checkout: AcademicCheckoutDraft }>(
    `/api/academic-checkout/${encodeURIComponent(id)}?key=${encodeURIComponent(checkoutKey)}`
  );
