import { z } from 'zod';
import { DELIVERABLE_OPTIONS, PROJECT_LEVELS } from '../models/Enrollment.js';

const phoneSchema = z
  .string()
  .trim()
  .regex(/^\+?[0-9\s-]{7,20}$/, 'Valid phone number is required');

export const createEnrollmentSchema = z.object({
  projectId: z.string().trim().min(1, 'Project is required').max(120),
  student: z.object({
    name: z.string().trim().min(1, 'Name is required').max(120),
    email: z.string().trim().email('Valid email is required').max(254),
    phone: phoneSchema,
    college: z.string().trim().min(1, 'College is required').max(200),
    course: z.string().trim().max(120).optional(),
    yearOrSemester: z.string().trim().max(60).optional(),
    rollNumber: z.string().trim().max(60).optional(),
  }),
  projectLevel: z.enum(PROJECT_LEVELS).optional(),
  teamSize: z.coerce.number().int().min(1).max(10).default(1),
  deadline: z.string().trim().max(120).optional(),
  deliverables: z.array(z.enum(DELIVERABLE_OPTIONS)).max(10).default([]),
  customizations: z.string().trim().max(1000).optional(),
  notes: z.string().trim().max(1000).optional(),
});

export type CreateEnrollmentInput = z.infer<typeof createEnrollmentSchema>;

export const resumeEnrollmentSchema = z.object({
  email: z.string().trim().email().max(254),
  phone: phoneSchema,
  projectId: z.string().trim().min(1).max(120).optional(),
});

export type ResumeEnrollmentInput = z.infer<typeof resumeEnrollmentSchema>;

export const updateEnrollmentAdminSchema = z.object({
  status: z
    .enum(['intake_submitted', 'awaiting_payment', 'paid', 'in_delivery', 'delivered', 'cancelled'])
    .optional(),
  internalNotes: z.string().trim().max(4000).optional(),
});

export type UpdateEnrollmentAdminInput = z.infer<typeof updateEnrollmentAdminSchema>;
