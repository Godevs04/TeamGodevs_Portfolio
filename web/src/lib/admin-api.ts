import { ApiError, apiUrl } from '@/lib/api';

async function adminRequest<T>(path: string, init: RequestInit & { json?: unknown } = {}): Promise<T> {
  const { json, headers, ...rest } = init;
  let response: Response;
  try {
    response = await fetch(apiUrl(path), {
      ...rest,
      credentials: 'include',
      headers: {
        Accept: 'application/json',
        ...(json !== undefined ? { 'Content-Type': 'application/json' } : {}),
        ...headers,
      },
      ...(json !== undefined ? { body: JSON.stringify(json) } : {}),
    });
  } catch {
    throw new ApiError(0, 'Network error. Check your connection and try again.', null);
  }

  if (response.headers.get('content-type')?.includes('text/csv')) {
    const text = await response.text();
    if (!response.ok) throw new ApiError(response.status, 'Export failed.', null);
    return text as T;
  }

  if (response.headers.get('content-type')?.includes('application/pdf')) {
    const blob = await response.blob();
    if (!response.ok) throw new ApiError(response.status, 'Download failed.', null);
    return blob as T;
  }

  const data = (await response.json().catch(() => null)) as (T & { message?: string; error?: string }) | null;
  if (!response.ok) {
    throw new ApiError(response.status, data?.message ?? data?.error ?? 'Request failed.', data);
  }
  return data as T;
}

export type AdminEnrollment = {
  enrollment_id: string;
  checkout_key: string;
  status: string;
  student: {
    name: string;
    email: string;
    phone: string;
    college: string;
    course: string | null;
    year_or_semester: string | null;
    roll_number: string | null;
  };
  project: {
    id: string;
    name: string;
    code: string | null;
    tier: number | null;
    level: string | null;
  };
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
  internal_notes: string | null;
  order_id: string | null;
};

export type AdminStats = {
  total_students: number;
  awaiting_payment: number;
  paid: number;
  in_delivery: number;
  delivered: number;
  cancelled: number;
  today_intakes: number;
  conversion_rate: number;
  revenue_mtd_paise: number;
  revenue_all_paise: number;
  academic_total?: number;
  academic_awaiting_advance?: number;
  academic_active?: number;
  academic_advance_paise?: number;
  recent: AdminEnrollment[];
};

export const adminLogin = (password: string) =>
  adminRequest<{ ok: true }>('/api/admin/login', { method: 'POST', json: { password } });

export const adminLogout = () => adminRequest<{ ok: true }>('/api/admin/logout', { method: 'POST' });

export const adminMe = () =>
  adminRequest<{ ok: boolean; admin: boolean; configured: boolean }>('/api/admin/me');

export const fetchAdminDashboard = () =>
  adminRequest<{ ok: true; stats: AdminStats }>('/api/admin/dashboard');

export const fetchAdminEnrollments = (params: { q?: string; status?: string } = {}) => {
  const search = new URLSearchParams();
  if (params.q) search.set('q', params.q);
  if (params.status) search.set('status', params.status);
  const qs = search.toString();
  return adminRequest<{ ok: true; total: number; items: AdminEnrollment[] }>(
    `/api/admin/enrollments${qs ? `?${qs}` : ''}`
  );
};

export const fetchAdminEnrollment = (id: string) =>
  adminRequest<{ ok: true; enrollment: AdminEnrollment }>(`/api/admin/enrollments/${encodeURIComponent(id)}`);

export const updateAdminEnrollment = (
  id: string,
  payload: { status?: string; internalNotes?: string }
) =>
  adminRequest<{ ok: true; enrollment: AdminEnrollment }>(`/api/admin/enrollments/${encodeURIComponent(id)}`, {
    method: 'PATCH',
    json: payload,
  });

export const exportAdminEnrollmentsCsv = (params: { q?: string; status?: string } = {}) => {
  const search = new URLSearchParams();
  if (params.q) search.set('q', params.q);
  if (params.status) search.set('status', params.status);
  const qs = search.toString();
  return adminRequest<string>(`/api/admin/enrollments/export.csv${qs ? `?${qs}` : ''}`);
};

export const resendAdminInvoice = (id: string) =>
  adminRequest<{ ok: true }>(`/api/admin/enrollments/${encodeURIComponent(id)}/resend-invoice`, {
    method: 'POST',
  });

export const downloadAdminInvoice = (id: string) =>
  adminRequest<Blob>(`/api/admin/enrollments/${encodeURIComponent(id)}/invoice.pdf`);

export const deleteAdminEnrollment = (id: string) =>
  adminRequest<{ ok: true; deleted: number }>(`/api/admin/enrollments/${encodeURIComponent(id)}`, {
    method: 'DELETE',
  });

export const bulkDeleteAdminEnrollments = (ids: string[]) =>
  adminRequest<{ ok: true; deleted: number }>('/api/admin/enrollments/bulk-delete', {
    method: 'POST',
    json: { ids },
  });

export type AdminReferral = {
  code: string;
  label: string;
  discount_inr: number;
  headline: string | null;
  limit: number | null;
  used: number;
  remaining: number | null;
  public: boolean;
  active: boolean;
  available: boolean;
  created_at: string | null;
  updated_at: string | null;
};

export type UpsertAdminReferral = {
  code: string;
  discountInr: number;
  label: string;
  limit?: number | null;
  headline?: string | null;
  public?: boolean;
  active?: boolean;
};

export type PatchAdminReferral = {
  discountInr?: number;
  label?: string;
  limit?: number | null;
  headline?: string | null;
  public?: boolean;
  active?: boolean;
  used?: number;
};

export const fetchAdminReferrals = () =>
  adminRequest<{ ok: true; referrals: AdminReferral[] }>('/api/admin/referrals');

export const createAdminReferral = (payload: UpsertAdminReferral) =>
  adminRequest<{ ok: true; referral: AdminReferral }>('/api/admin/referrals', {
    method: 'POST',
    json: payload,
  });

export const updateAdminReferral = (code: string, payload: PatchAdminReferral) =>
  adminRequest<{ ok: true; referral: AdminReferral }>(`/api/admin/referrals/${encodeURIComponent(code)}`, {
    method: 'PATCH',
    json: payload,
  });

export const deleteAdminReferral = (code: string) =>
  adminRequest<{ ok: true }>(`/api/admin/referrals/${encodeURIComponent(code)}`, {
    method: 'DELETE',
  });

export const bulkDeleteAdminReferrals = (codes: string[]) =>
  adminRequest<{ ok: true; deleted: number }>('/api/admin/referrals/bulk-delete', {
    method: 'POST',
    json: { codes },
  });

export type AdminAcademicProject = {
  id: string;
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
  milestones: {
    first_review_at: string | null;
    second_review_at: string | null;
    viva_at: string | null;
  };
  notes: string | null;
  has_abstract: boolean;
  created_at: string | null;
  internal_notes: string | null;
  payment: {
    amount_agreed_inr: number | null;
    advance_agreed_inr: number | null;
    amount_received_inr: number;
    balance_inr: number | null;
    advance_paise: number;
    advance_paid: boolean;
    payment_status: 'unpaid' | 'partial' | 'paid';
    payment_notes: string | null;
  };
  abstract_filename: string | null;
  next_milestone_at: string | null;
  next_milestone_label: string | null;
  updated_at: string | null;
  enrollment_id: string | null;
  order_id: string | null;
  razorpay_order_id: string | null;
  receipt: string | null;
  advance_paid_at: string | null;
  checkout_key: string | null;
};

export type UpdateAdminAcademicProject = {
  status?: string;
  internalNotes?: string | null;
  notes?: string | null;
  projectTitle?: string;
  guideName?: string;
  techStack?: string | null;
  topicFinalized?: boolean;
  techFinalized?: boolean;
  guideAuthorized?: boolean;
  firstReviewAt?: string | null;
  secondReviewAt?: string | null;
  vivaAt?: string | null;
  amountAgreedInr?: number | null;
  advanceAgreedInr?: number | null;
  amountReceivedInr?: number;
  paymentNotes?: string | null;
  studentName?: string;
  phone?: string;
  email?: string;
  registerNumber?: string;
  college?: string;
  course?: string | null;
  yearOrSemester?: string | null;
};

export const fetchAdminAcademicProjects = (
  params: {
    q?: string;
    status?: string;
    payment?: string;
    upcomingDays?: number;
  } = {}
) => {
  const search = new URLSearchParams();
  if (params.q) search.set('q', params.q);
  if (params.status) search.set('status', params.status);
  if (params.payment) search.set('payment', params.payment);
  if (params.upcomingDays != null) search.set('upcomingDays', String(params.upcomingDays));
  const qs = search.toString();
  return adminRequest<{
    ok: true;
    total: number;
    items: AdminAcademicProject[];
    upcoming: AdminAcademicProject[];
  }>(`/api/admin/academic-projects${qs ? `?${qs}` : ''}`);
};

export const fetchAdminAcademicProject = (id: string) =>
  adminRequest<{ ok: true; project: AdminAcademicProject }>(
    `/api/admin/academic-projects/${encodeURIComponent(id)}`
  );

export const updateAdminAcademicProject = (id: string, payload: UpdateAdminAcademicProject) =>
  adminRequest<{ ok: true; project: AdminAcademicProject }>(
    `/api/admin/academic-projects/${encodeURIComponent(id)}`,
    { method: 'PATCH', json: payload }
  );

export const exportAdminAcademicProjectsCsv = (
  params: { q?: string; status?: string; payment?: string } = {}
) => {
  const search = new URLSearchParams();
  if (params.q) search.set('q', params.q);
  if (params.status) search.set('status', params.status);
  if (params.payment) search.set('payment', params.payment);
  const qs = search.toString();
  return adminRequest<string>(`/api/admin/academic-projects/export.csv${qs ? `?${qs}` : ''}`);
};

export const downloadAdminAcademicAbstract = (id: string) =>
  adminRequest<Blob>(`/api/admin/academic-projects/${encodeURIComponent(id)}/abstract`);

export const downloadAdminAcademicInvoice = (id: string) =>
  adminRequest<Blob>(`/api/admin/academic-projects/${encodeURIComponent(id)}/invoice.pdf`);

export const resendAdminAcademicInvoice = (id: string) =>
  adminRequest<{ ok: true }>(`/api/admin/academic-projects/${encodeURIComponent(id)}/resend-invoice`, {
    method: 'POST',
  });

export const deleteAdminAcademicProject = (id: string) =>
  adminRequest<{ ok: true; deleted: number }>(`/api/admin/academic-projects/${encodeURIComponent(id)}`, {
    method: 'DELETE',
  });

export const bulkDeleteAdminAcademicProjects = (ids: string[]) =>
  adminRequest<{ ok: true; deleted: number }>('/api/admin/academic-projects/bulk-delete', {
    method: 'POST',
    json: { ids },
  });

export type AdminAcademicPaymentLink = {
  id: string;
  amount_inr: number;
  status: string;
  pay_url: string;
  whatsapp_text: string;
  created_at: string | null;
  email_sent_at: string | null;
};

export type AdminAcademicPaymentHistoryItem = {
  order_id: string;
  razorpay_order_id: string;
  receipt: string;
  amount_inr: number;
  purpose: string;
  label: string;
  paid_at: string | null;
};

export type AdminAcademicPaymentLedger = {
  open: AdminAcademicPaymentLink | null;
  payments: AdminAcademicPaymentHistoryItem[];
  fully_paid: boolean;
  package_inr: number;
  received_inr: number;
  balance_inr: number;
};

export const fetchAdminAcademicPaymentRequests = (id: string) =>
  adminRequest<{ ok: true } & AdminAcademicPaymentLedger>(
    `/api/admin/academic-projects/${encodeURIComponent(id)}/payment-requests`
  );

export const createAdminAcademicPaymentRequest = (
  id: string,
  payload: { amountInr: number; sendEmail: boolean }
) =>
  adminRequest<{ ok: true; request: AdminAcademicPaymentLink }>(
    `/api/admin/academic-projects/${encodeURIComponent(id)}/payment-requests`,
    { method: 'POST', json: payload }
  );

export const resendAdminAcademicPaymentRequest = (id: string, requestId: string) =>
  adminRequest<{ ok: true; request: AdminAcademicPaymentLink }>(
    `/api/admin/academic-projects/${encodeURIComponent(id)}/payment-requests/${encodeURIComponent(requestId)}/send`,
    { method: 'POST' }
  );

export const downloadAdminAcademicOrderInvoice = (id: string, orderId: string) =>
  adminRequest<Blob>(
    `/api/admin/academic-projects/${encodeURIComponent(id)}/payments/${encodeURIComponent(orderId)}/invoice.pdf`
  );

export const downloadAdminAcademicConsolidatedInvoice = (id: string) =>
  adminRequest<Blob>(`/api/admin/academic-projects/${encodeURIComponent(id)}/consolidated-invoice.pdf`);
