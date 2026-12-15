export const statusLabel = (status: string) => status.replace(/_/g, ' ');

export const statusTone = (status: string) => {
  switch (status) {
    case 'paid':
    case 'closed':
      return 'bg-emerald-100 text-emerald-800 ring-emerald-200';
    case 'in_delivery':
    case 'in_progress':
    case 'first_review':
    case 'second_review':
      return 'bg-sky-100 text-sky-800 ring-sky-200';
    case 'delivered':
    case 'viva':
      return 'bg-teal-100 text-teal-800 ring-teal-200';
    case 'awaiting_payment':
    case 'awaiting_advance':
    case 'new':
    case 'topic_locked':
      return 'bg-amber-100 text-amber-900 ring-amber-200';
    case 'on_hold':
      return 'bg-orange-100 text-orange-900 ring-orange-200';
    case 'cancelled':
      return 'bg-rose-100 text-rose-800 ring-rose-200';
    case 'unpaid':
      return 'bg-rose-50 text-rose-800 ring-rose-200';
    case 'partial':
      return 'bg-amber-50 text-amber-900 ring-amber-200';
    default:
      return 'bg-slate-100 text-slate-700 ring-slate-200';
  }
};

export const toDateInputValue = (value: string | null | undefined) => {
  if (!value) return '';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '';
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
};

export const initials = (name: string) =>
  name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase() ?? '')
    .join('') || '?';

export const formatWhen = (value: string | null | undefined) => {
  if (!value) return '—';
  return new Intl.DateTimeFormat('en-IN', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  }).format(new Date(value));
};
