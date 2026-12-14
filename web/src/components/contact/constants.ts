import { SITE } from '@/lib/site';

/** Replace with your Calendly embed URL when ready */
export const CALENDLY_EMBED_URL = 'https://calendly.com/godevsteam/30min';

export const WHATSAPP_NUMBER = '919677723429';
export const WHATSAPP_MESSAGE = encodeURIComponent(
  "Hi TeamGoDevs! I'd like to discuss a project."
);
export const WHATSAPP_URL = `https://wa.me/${WHATSAPP_NUMBER}?text=${WHATSAPP_MESSAGE}`;

export const PROJECT_TYPES = [
  { value: 'web', label: 'Web application' },
  { value: 'mobile', label: 'Mobile app' },
  { value: 'ecommerce', label: 'E-commerce' },
  { value: 'seo', label: 'SEO & growth' },
  { value: 'design', label: 'UI/UX & branding' },
  { value: 'other', label: 'Other / not sure' },
] as const;

/** Shown only when `VITE_IS_COLLEGE_PROJECT` is enabled. */
export const INQUIRY_KINDS = [
  {
    value: 'client',
    label: 'Client / product work',
  },
  {
    value: 'student',
    label: 'Student / college project',
  },
] as const;

export const STUDENT_STAGES = [
  { value: 'exploring', label: 'Exploring topics / need ideas' },
  { value: 'topic-ready', label: 'Topic decided — need build help' },
  { value: 'in-progress', label: 'Partially built / stuck' },
  { value: 'docs-viva', label: 'Docs, PPT or viva help' },
  { value: 'submission', label: 'Near submission / review' },
] as const;

export const BUDGET_RANGE_KEYS = [
  'under-50k',
  '50k-1.5l',
  '1.5l-5l',
  '5l-plus',
  'undecided',
] as const;

export const QUICK_BENEFITS = [
  'Free 30-min discovery call',
  'Fixed quote within 48 hours',
  'NDA available on request',
  'No commitment to start',
];

export const CONTACT_DETAILS = {
  email: SITE.email,
  phone: SITE.phone,
  address: SITE.addressDisplay,
  hours: SITE.hours,
};
