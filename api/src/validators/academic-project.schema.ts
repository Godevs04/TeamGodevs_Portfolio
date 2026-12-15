import { z } from 'zod';
import { ACADEMIC_PROJECT_STATUSES } from '../models/AcademicProject.js';

const phoneSchema = z
  .string()
  .trim()
  .regex(/^\+?[0-9\s-]{7,20}$/, 'Valid phone number is required');

function parseOptionalDate(value: unknown, ctx: z.RefinementCtx, path: string): Date | null {
  if (value == null || value === '') return null;
  if (value instanceof Date) {
    if (Number.isNaN(value.getTime())) {
      ctx.addIssue({ code: z.ZodIssueCode.custom, message: 'Invalid date', path: [path] });
      return null;
    }
    return value;
  }
  if (typeof value !== 'string') {
    ctx.addIssue({ code: z.ZodIssueCode.custom, message: 'Invalid date', path: [path] });
    return null;
  }
  const date = new Date(value.trim());
  if (Number.isNaN(date.getTime())) {
    ctx.addIssue({ code: z.ZodIssueCode.custom, message: 'Invalid date', path: [path] });
    return null;
  }
  return date;
}

const boolFromForm = z.union([z.boolean(), z.string(), z.undefined()]).transform((value) => {
  if (typeof value === 'boolean') return value;
  if (typeof value === 'string') {
    const normalized = value.trim().toLowerCase();
    return normalized === 'true' || normalized === '1' || normalized === 'yes' || normalized === 'on';
  }
  return false;
});

export const createAcademicProjectSchema = z
  .object({
    studentName: z.string().trim().min(1, 'Name is required').max(120),
    phone: phoneSchema,
    email: z.string().trim().email('Valid email is required').max(254),
    registerNumber: z.string().trim().min(1, 'Register number is required').max(80),
    college: z.string().trim().min(1, 'College is required').max(200),
    course: z.string().trim().max(120).optional().default(''),
    yearOrSemester: z.string().trim().max(60).optional().default(''),
    projectTitle: z.string().trim().min(1, 'Project title is required').max(240),
    guideName: z.string().trim().min(1, 'Guide name is required').max(120),
    techStack: z.string().trim().max(300).optional().default(''),
    topicFinalized: boolFromForm,
    techFinalized: boolFromForm,
    guideAuthorized: boolFromForm,
    firstReviewAt: z.union([z.string(), z.null(), z.undefined()]).optional(),
    secondReviewAt: z.union([z.string(), z.null(), z.undefined()]).optional(),
    vivaAt: z.union([z.string(), z.null(), z.undefined()]).optional(),
    notes: z.string().trim().max(2000).optional().default(''),
    companyWebsite: z.string().max(200).optional().default(''),
    formStartedAt: z.coerce.number().int().positive().optional(),
    /** Cloudflare Turnstile response token (also accepted as cf-turnstile-response). */
    turnstileToken: z.string().trim().max(2048).optional().default(''),
    'cf-turnstile-response': z.string().trim().max(2048).optional(),
  })
  .transform((data, ctx) => {
    const firstReviewAt = parseOptionalDate(data.firstReviewAt, ctx, 'firstReviewAt');
    const secondReviewAt = parseOptionalDate(data.secondReviewAt, ctx, 'secondReviewAt');
    const vivaAt = parseOptionalDate(data.vivaAt, ctx, 'vivaAt');

    if (firstReviewAt && secondReviewAt && firstReviewAt.getTime() >= secondReviewAt.getTime()) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: '1st review must be before the 2nd review.',
        path: ['secondReviewAt'],
      });
    }
    if (firstReviewAt && vivaAt && firstReviewAt.getTime() >= vivaAt.getTime()) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: '1st review must be before the final viva.',
        path: ['vivaAt'],
      });
    }
    if (secondReviewAt && vivaAt && secondReviewAt.getTime() >= vivaAt.getTime()) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: '2nd review must be before the final viva.',
        path: ['vivaAt'],
      });
    }

    const turnstileToken = data.turnstileToken || data['cf-turnstile-response'] || '';

    return {
      studentName: data.studentName,
      phone: data.phone,
      email: data.email,
      registerNumber: data.registerNumber,
      college: data.college,
      course: data.course,
      yearOrSemester: data.yearOrSemester,
      projectTitle: data.projectTitle,
      guideName: data.guideName,
      techStack: data.techStack,
      topicFinalized: data.topicFinalized,
      techFinalized: data.techFinalized,
      guideAuthorized: data.guideAuthorized,
      firstReviewAt,
      secondReviewAt,
      vivaAt,
      notes: data.notes,
      companyWebsite: data.companyWebsite,
      formStartedAt: data.formStartedAt,
      turnstileToken,
    };
  });

export type CreateAcademicProjectInput = z.output<typeof createAcademicProjectSchema>;

export const updateAcademicProjectAdminSchema = z
  .object({
    status: z.enum(ACADEMIC_PROJECT_STATUSES).optional(),
    internalNotes: z.string().trim().max(4000).optional().nullable(),
    notes: z.string().trim().max(2000).optional().nullable(),
    projectTitle: z.string().trim().min(1).max(240).optional(),
    guideName: z.string().trim().min(1).max(120).optional(),
    techStack: z.string().trim().max(300).optional().nullable(),
    topicFinalized: z.boolean().optional(),
    techFinalized: z.boolean().optional(),
    guideAuthorized: z.boolean().optional(),
    firstReviewAt: z.union([z.string(), z.null(), z.undefined()]).optional(),
    secondReviewAt: z.union([z.string(), z.null(), z.undefined()]).optional(),
    vivaAt: z.union([z.string(), z.null(), z.undefined()]).optional(),
    amountAgreedInr: z.number().min(0).nullable().optional(),
    advanceAgreedInr: z.number().min(0).nullable().optional(),
    amountReceivedInr: z.number().min(0).optional(),
    paymentNotes: z.string().trim().max(1000).optional().nullable(),
    studentName: z.string().trim().min(1).max(120).optional(),
    phone: phoneSchema.optional(),
    email: z.string().trim().email().max(254).optional(),
    registerNumber: z.string().trim().min(1).max(80).optional(),
    college: z.string().trim().min(1).max(200).optional(),
    course: z.string().trim().max(120).optional().nullable(),
    yearOrSemester: z.string().trim().max(60).optional().nullable(),
  })
  .transform((data, ctx) => {
    const next = { ...data };
    if ('firstReviewAt' in data) {
      (next as { firstReviewAt: Date | null }).firstReviewAt = parseOptionalDate(
        data.firstReviewAt,
        ctx,
        'firstReviewAt'
      );
    }
    if ('secondReviewAt' in data) {
      (next as { secondReviewAt: Date | null }).secondReviewAt = parseOptionalDate(
        data.secondReviewAt,
        ctx,
        'secondReviewAt'
      );
    }
    if ('vivaAt' in data) {
      (next as { vivaAt: Date | null }).vivaAt = parseOptionalDate(data.vivaAt, ctx, 'vivaAt');
    }
    return next as typeof data & {
      firstReviewAt?: Date | null;
      secondReviewAt?: Date | null;
      vivaAt?: Date | null;
    };
  });

export type UpdateAcademicProjectAdminInput = z.output<typeof updateAcademicProjectAdminSchema>;

export const ACADEMIC_STATUS_LABELS: Record<(typeof ACADEMIC_PROJECT_STATUSES)[number], string> = {
  awaiting_advance: 'Awaiting advance',
  new: 'New',
  topic_locked: 'Topic locked',
  in_progress: 'In progress',
  first_review: 'First review',
  second_review: 'Second review',
  viva: 'Viva',
  closed: 'Closed',
  on_hold: 'On hold',
  cancelled: 'Cancelled',
};
