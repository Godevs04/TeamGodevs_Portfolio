import { apiRequest } from '@/lib/api';

export type EnrollmentStudent = {
  name: string;
  email: string;
  phone: string;
  college: string;
  course: string | null;
  year_or_semester: string | null;
  roll_number: string | null;
};

export type EnrollmentProject = {
  id: string;
  name: string;
  code: string | null;
  tier: number | null;
  level: string | null;
};

export type EnrollmentRecord = {
  enrollment_id: string;
  checkout_key: string;
  status: string;
  student: EnrollmentStudent;
  project: EnrollmentProject;
  team_size: number;
  deadline: string | null;
  deliverables: string[];
  customizations: string | null;
  notes: string | null;
  amount_paise: number | null;
  razorpay_order_id: string | null;
  receipt: string | null;
  paid_at: string | null;
  created_at: string | null;
};

export type CreateEnrollmentPayload = {
  projectId: string;
  student: {
    name: string;
    email: string;
    phone: string;
    college: string;
    course?: string;
    yearOrSemester?: string;
    rollNumber?: string;
  };
  projectLevel?: 'mini' | 'final';
  teamSize: number;
  deadline?: string;
  deliverables: Array<'abstract' | 'documentation' | 'source' | 'ppt' | 'viva_support' | 'setup_help'>;
  customizations?: string;
  notes?: string;
};

export const createEnrollment = (payload: CreateEnrollmentPayload) =>
  apiRequest<{ ok: true; enrollment: EnrollmentRecord }>('/api/enrollments', {
    method: 'POST',
    json: payload,
  });

export const fetchEnrollment = (enrollmentId: string, checkoutKey: string) =>
  apiRequest<{ ok: true; enrollment: EnrollmentRecord }>(
    `/api/enrollments/${encodeURIComponent(enrollmentId)}?key=${encodeURIComponent(checkoutKey)}`
  );

export const resumeEnrollment = (payload: { email: string; phone: string; projectId?: string }) =>
  apiRequest<{ ok: true; enrollment: EnrollmentRecord }>('/api/enrollments/resume', {
    method: 'POST',
    json: payload,
  });
