/**
 * Build-time feature flags (read from Vite env — must be prefixed with VITE_).
 * Changing a flag on Vercel requires a redeploy.
 */
const isTruthy = (value: string | undefined) =>
  typeof value === 'string' && ['true', '1', 'yes', 'on'].includes(value.trim().toLowerCase());

/**
 * Show student / college project surfaces:
 * nav + footer links, home teaser, /student-projects + /enroll + /college-intake routes,
 * and the college vs client branch on the contact form.
 */
export const IS_COLLEGE_PROJECT = isTruthy(import.meta.env.VITE_IS_COLLEGE_PROJECT);

export const STUDENT_PROJECTS_PATH = '/student-projects';
export const COLLEGE_INTAKE_PATH = '/college-intake';

/** Online payments (Razorpay) — enabled when the public key id is configured. */
export const IS_PAYMENTS_ENABLED = Boolean(import.meta.env.VITE_RAZORPAY_KEY_ID?.trim());

export const PAYMENT_PATH = '/payment';
export const ENROLL_PATH = '/enroll';
export const ADMIN_PATH = '/admin';

/** Student projects go through intake before checkout. */
export const studentProjectPaymentUrl = (projectId: string) =>
  `${ENROLL_PATH}?project=${encodeURIComponent(projectId)}`;

export const enrollmentCheckoutUrl = (enrollmentId: string, checkoutKey: string) =>
  `${PAYMENT_PATH}?enrollment=${encodeURIComponent(enrollmentId)}&key=${encodeURIComponent(checkoutKey)}`;

export const academicCheckoutUrl = (academicProjectId: string, checkoutKey: string) =>
  `${PAYMENT_PATH}?academic=${encodeURIComponent(academicProjectId)}&key=${encodeURIComponent(checkoutKey)}`;
