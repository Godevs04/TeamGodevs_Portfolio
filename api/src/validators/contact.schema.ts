import { z } from 'zod';
import { formatBudgetRange, resolvePricingRegion } from '../utils/pricing.js';

export const CONTACT_INQUIRY_KINDS = ['client', 'student'] as const;
export type ContactInquiryKind = (typeof CONTACT_INQUIRY_KINDS)[number];

export const COLLEGE_BUDGET_PLACEHOLDER = 'college-na';

function refineInquiry(
  data: {
    inquiryKind: ContactInquiryKind;
    budget: string;
    topic: string;
    stage: string;
    preferredStack: string;
  },
  ctx: z.RefinementCtx
) {
  if (data.inquiryKind === 'client') {
    if (!data.budget.trim()) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['budget'],
        message: 'Budget is required',
      });
    }
    return;
  }

  if (!data.topic.trim()) {
    ctx.addIssue({ code: z.ZodIssueCode.custom, path: ['topic'], message: 'Topic is required' });
  }
  if (!data.stage.trim()) {
    ctx.addIssue({ code: z.ZodIssueCode.custom, path: ['stage'], message: 'Current stage is required' });
  }
  if (!data.preferredStack.trim()) {
    ctx.addIssue({
      code: z.ZodIssueCode.custom,
      path: ['preferredStack'],
      message: 'Preferred tech stack is required',
    });
  }
}

/** Client payload — includes anti-bot fields stripped before persistence */
export const contactSubmissionBodySchema = z
  .object({
    name: z.string().trim().min(1, 'Name is required').max(120),
    email: z.string().trim().email('Valid email is required').max(254),
    inquiryKind: z.enum(CONTACT_INQUIRY_KINDS).default('client'),
    projectType: z.string().trim().min(1, 'Project type is required'),
    budget: z.string().trim().max(80).default(''),
    topic: z.string().trim().max(300).default(''),
    stage: z.string().trim().max(120).default(''),
    preferredStack: z.string().trim().max(300).default(''),
    message: z.string().trim().min(1, 'Message is required').max(5000),
    companyWebsite: z.string().max(200).optional().default(''),
    formStartedAt: z.number().int().positive().optional(),
  })
  .superRefine(refineInquiry);

export type ContactSubmissionParsed = z.output<typeof contactSubmissionBodySchema>;

export type ContactInquiryPayload = {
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

export function normalizeContactInquiry(
  data: Omit<ContactSubmissionParsed, 'companyWebsite' | 'formStartedAt'>
): ContactInquiryPayload {
  if (data.inquiryKind === 'student') {
    return {
      name: data.name,
      email: data.email,
      inquiryKind: 'student',
      projectType: data.projectType.trim() || 'student-project',
      budget: data.budget.trim() || COLLEGE_BUDGET_PLACEHOLDER,
      topic: data.topic.trim(),
      stage: data.stage.trim(),
      preferredStack: data.preferredStack.trim(),
      message: data.message,
    };
  }

  return {
    name: data.name,
    email: data.email,
    inquiryKind: 'client',
    projectType: data.projectType,
    budget: data.budget.trim(),
    topic: '',
    stage: '',
    preferredStack: '',
    message: data.message,
  };
}

export const PROJECT_TYPE_LABELS: Record<string, string> = {
  web: 'Web application',
  mobile: 'Mobile app',
  ecommerce: 'E-commerce',
  seo: 'SEO & growth',
  design: 'UI/UX & branding',
  other: 'Other / not sure',
  'student-project': 'Student / college project',
};

export const INQUIRY_KIND_LABELS: Record<ContactInquiryKind, string> = {
  client: 'Client / product work',
  student: 'Student / college project',
};

export const STUDENT_STAGE_LABELS: Record<string, string> = {
  exploring: 'Exploring topics / need ideas',
  'topic-ready': 'Topic decided — need build help',
  'in-progress': 'Partially built / stuck',
  'docs-viva': 'Docs, PPT or viva help',
  submission: 'Near submission / review',
};

const BUDGET_LABELS: Record<string, string> = {
  'under-50k': 'Under ₹50,000',
  '50k-1.5l': '₹50,000 – ₹1.5L',
  '1.5l-5l': '₹1.5L – ₹5L',
  '5l-plus': '₹5L+',
  undecided: 'Not sure yet',
  [COLLEGE_BUDGET_PLACEHOLDER]: 'College project (no budget)',
};

export function formatProjectType(value: string): string {
  return PROJECT_TYPE_LABELS[value] ?? value;
}

export function formatInquiryKind(value: string): string {
  return INQUIRY_KIND_LABELS[value as ContactInquiryKind] ?? value;
}

export function formatStudentStage(value: string): string {
  return STUDENT_STAGE_LABELS[value] ?? value;
}

export function formatBudget(value: string, countryCode?: string | null): string {
  if (value === COLLEGE_BUDGET_PLACEHOLDER) {
    return BUDGET_LABELS[COLLEGE_BUDGET_PLACEHOLDER];
  }
  if (countryCode) {
    return formatBudgetRange(value, resolvePricingRegion(countryCode));
  }
  return BUDGET_LABELS[value] ?? value;
}
