import type { ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { Check, Copy, X } from 'lucide-react';
import { useState } from 'react';
import { AnimatePresence, motion, useReducedMotion } from 'framer-motion';
import toast from 'react-hot-toast';
import { cn } from '@/lib/utils';
import { initials, statusLabel, statusTone } from '@/pages/admin/admin-utils';

export const StatusBadge = ({ status }: { status: string }) => (
  <span
    className={cn(
      'inline-flex items-center rounded-md px-2 py-0.5 text-[11px] font-semibold capitalize ring-1 ring-inset',
      statusTone(status)
    )}
  >
    {statusLabel(status)}
  </span>
);

export const AdminPageHeader = ({
  eyebrow,
  title,
  description,
  actions,
}: {
  eyebrow?: string;
  title: string;
  description?: string;
  actions?: ReactNode;
}) => (
  <div className="flex flex-wrap items-end justify-between gap-4">
    <div className="min-w-0">
      {eyebrow ? (
        <p className="text-[11px] font-semibold uppercase tracking-[0.16em] text-slate-400">{eyebrow}</p>
      ) : null}
      <h1 className="mt-1 text-2xl font-semibold tracking-tight text-slate-900">{title}</h1>
      {description ? <p className="mt-1 max-w-2xl text-sm text-slate-500">{description}</p> : null}
    </div>
    {actions ? <div className="flex flex-wrap items-center gap-2">{actions}</div> : null}
  </div>
);

export const AdminPanel = ({
  children,
  className,
}: {
  children: ReactNode;
  className?: string;
}) => (
  <div className={cn('rounded-xl border border-slate-200 bg-white', className)}>{children}</div>
);

export const CopyButton = ({ value, label = 'Copy' }: { value: string; label?: string }) => {
  const [copied, setCopied] = useState(false);
  return (
    <button
      type="button"
      className="inline-flex items-center gap-1 rounded-md border border-slate-200 bg-white px-2 py-1 text-[11px] font-semibold text-slate-600 transition hover:bg-slate-50"
      onClick={() => {
        void navigator.clipboard.writeText(value).then(() => {
          setCopied(true);
          toast.success(`${label} copied`);
          window.setTimeout(() => setCopied(false), 1200);
        });
      }}
    >
      {copied ? <Check className="h-3 w-3" aria-hidden /> : <Copy className="h-3 w-3" aria-hidden />}
      {copied ? 'Copied' : label}
    </button>
  );
};

export const Avatar = ({ name }: { name: string }) => (
  <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-slate-900 text-[11px] font-semibold text-white">
    {initials(name)}
  </span>
);

export const AdminDrawer = ({
  open,
  onClose,
  children,
}: {
  open: boolean;
  onClose: () => void;
  children: ReactNode;
}) => {
  const reduceMotion = useReducedMotion();
  const duration = reduceMotion ? 0 : 0.2;
  if (typeof document === 'undefined') return null;

  return createPortal(
    <div className="admin-console">
    <AnimatePresence>
      {open ? (
        <motion.div
          className="fixed inset-0 z-50 flex justify-end bg-slate-950/40"
          initial={reduceMotion ? false : { opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration }}
        >
          <button type="button" className="min-w-0 flex-1" aria-label="Close" onClick={onClose} />
          <motion.aside
            role="dialog"
            aria-modal="true"
            className="flex h-dvh w-full max-w-xl flex-col overflow-hidden border-l border-slate-200 bg-white shadow-xl"
            initial={reduceMotion ? false : { x: 28 }}
            animate={{ x: 0 }}
            exit={reduceMotion ? undefined : { x: 28 }}
            transition={{ duration, ease: 'easeOut' }}
          >
            {children}
          </motion.aside>
        </motion.div>
      ) : null}
    </AnimatePresence>
    </div>,
    document.body
  );
};

export const AdminDrawerHeader = ({
  eyebrow,
  title,
  subtitle,
  badges,
  onClose,
}: {
  eyebrow: string;
  title: string;
  subtitle?: string;
  badges?: ReactNode;
  onClose: () => void;
}) => (
  <div className="flex shrink-0 items-start justify-between gap-3 border-b border-slate-200 bg-white px-5 py-4">
    <div className="flex min-w-0 items-start gap-3">
      <Avatar name={title} />
      <div className="min-w-0">
        <p className="text-[11px] font-semibold uppercase tracking-[0.16em] text-slate-400">{eyebrow}</p>
        <h2 className="mt-1 truncate text-lg font-semibold tracking-tight text-slate-900">{title}</h2>
        {subtitle ? <p className="mt-1 truncate text-sm text-slate-500">{subtitle}</p> : null}
        {badges ? <div className="mt-3 flex flex-wrap gap-2">{badges}</div> : null}
      </div>
    </div>
    <button
      type="button"
      className="rounded-md p-2 text-slate-500 transition hover:bg-slate-100 hover:text-slate-900"
      onClick={onClose}
    >
      <X className="h-4 w-4" aria-hidden />
    </button>
  </div>
);
