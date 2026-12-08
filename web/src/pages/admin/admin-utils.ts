export const statusLabel = (status: string) => status.replace(/_/g, ' ');

export const statusTone = (status: string) => {
  switch (status) {
    case 'paid':
      return 'bg-emerald-100 text-emerald-800 ring-emerald-200';
    case 'in_delivery':
      return 'bg-sky-100 text-sky-800 ring-sky-200';
    case 'delivered':
      return 'bg-teal-100 text-teal-800 ring-teal-200';
    case 'awaiting_payment':
      return 'bg-amber-100 text-amber-900 ring-amber-200';
    case 'cancelled':
      return 'bg-rose-100 text-rose-800 ring-rose-200';
    default:
      return 'bg-slate-100 text-slate-700 ring-slate-200';
  }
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
