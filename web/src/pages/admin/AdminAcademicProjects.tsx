import { useCallback, useEffect, useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import {
  CalendarClock,
  Copy,
  Download,
  FileText,
  Mail,
  MessageCircle,
  Phone,
  RefreshCw,
  Search,
  Send,
  X,
} from 'lucide-react';
import toast from 'react-hot-toast';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { formatINR } from '@/components/student-projects/data';
import { ApiError } from '@/lib/api';
import {
  bulkDeleteAdminAcademicProjects,
  createAdminAcademicPaymentRequest,
  deleteAdminAcademicProject,
  downloadAdminAcademicAbstract,
  downloadAdminAcademicConsolidatedInvoice,
  downloadAdminAcademicInvoice,
  downloadAdminAcademicOrderInvoice,
  exportAdminAcademicProjectsCsv,
  fetchAdminAcademicPaymentRequests,
  fetchAdminAcademicProject,
  fetchAdminAcademicProjects,
  resendAdminAcademicInvoice,
  resendAdminAcademicPaymentRequest,
  updateAdminAcademicProject,
  type AdminAcademicPaymentLedger,
  type AdminAcademicProject,
} from '@/lib/admin-api';
import { cn } from '@/lib/utils';
import {
  AdminPageHeader,
  AdminPanel,
  Avatar,
  CopyButton,
  StatusBadge,
} from '@/pages/admin/admin-ui';
import {
  AdminBulkDeleteBar,
  AdminDeleteConfirm,
  AdminRowDeleteButton,
  AdminSelectCheckbox,
  useAdminSelection,
} from '@/pages/admin/admin-delete-ui';
import { formatWhen, statusLabel, toDateInputValue } from '@/pages/admin/admin-utils';

const STATUS_OPTIONS = [
  'all',
  'awaiting_advance',
  'new',
  'topic_locked',
  'in_progress',
  'first_review',
  'second_review',
  'viva',
  'closed',
  'on_hold',
  'cancelled',
] as const;

const PAYMENT_OPTIONS = ['all', 'unpaid', 'partial', 'paid'] as const;

const PIPELINE_ACTIONS = [
  'awaiting_advance',
  'new',
  'topic_locked',
  'in_progress',
  'first_review',
  'second_review',
  'viva',
  'closed',
  'on_hold',
  'cancelled',
] as const;

type DetailForm = {
  internalNotes: string;
  firstReviewAt: string;
  secondReviewAt: string;
  vivaAt: string;
  amountAgreedInr: string;
  advanceAgreedInr: string;
  amountReceivedInr: string;
  paymentNotes: string;
  topicFinalized: boolean;
  techFinalized: boolean;
  guideAuthorized: boolean;
  techStack: string;
  guideName: string;
  projectTitle: string;
};

const emptyForm = (): DetailForm => ({
  internalNotes: '',
  firstReviewAt: '',
  secondReviewAt: '',
  vivaAt: '',
  amountAgreedInr: '2500',
  advanceAgreedInr: '1000',
  amountReceivedInr: '0',
  paymentNotes: '',
  topicFinalized: false,
  techFinalized: false,
  guideAuthorized: false,
  techStack: '',
  guideName: '',
  projectTitle: '',
});

const formFromProject = (project: AdminAcademicProject): DetailForm => ({
  internalNotes: project.internal_notes ?? '',
  firstReviewAt: toDateInputValue(project.milestones.first_review_at),
  secondReviewAt: toDateInputValue(project.milestones.second_review_at),
  vivaAt: toDateInputValue(project.milestones.viva_at),
  amountAgreedInr:
    project.payment.amount_agreed_inr != null ? String(project.payment.amount_agreed_inr) : '2500',
  advanceAgreedInr:
    project.payment.advance_agreed_inr != null ? String(project.payment.advance_agreed_inr) : '1000',
  amountReceivedInr: String(project.payment.amount_received_inr ?? 0),
  paymentNotes: project.payment.payment_notes ?? '',
  topicFinalized: project.project.topic_finalized,
  techFinalized: project.project.tech_finalized,
  guideAuthorized: project.project.guide_authorized,
  techStack: project.project.tech_stack ?? '',
  guideName: project.project.guide_name,
  projectTitle: project.project.title,
});

const AdminAcademicProjects = () => {
  const [params, setParams] = useSearchParams();
  const [q, setQ] = useState('');
  const [status, setStatus] = useState<string>('all');
  const [payment, setPayment] = useState<string>('all');
  const [items, setItems] = useState<AdminAcademicProject[]>([]);
  const [upcoming, setUpcoming] = useState<AdminAcademicProject[]>([]);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(true);
  const [selectedId, setSelectedId] = useState<string | null>(params.get('open'));
  const [detail, setDetail] = useState<AdminAcademicProject | null>(null);
  const [form, setForm] = useState<DetailForm>(emptyForm);
  const [busy, setBusy] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [pendingDeleteIds, setPendingDeleteIds] = useState<string[] | null>(null);
  const [ledger, setLedger] = useState<AdminAcademicPaymentLedger | null>(null);
  const [collectAmount, setCollectAmount] = useState('');
  const visibleIds = useMemo(() => items.map((item) => item.id), [items]);
  const selection = useAdminSelection(visibleIds);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const data = await fetchAdminAcademicProjects({
        q: q.trim() || undefined,
        status,
        payment,
        upcomingDays: 14,
      });
      const sorted = [...data.items].sort((a, b) => {
        const aTime = a.next_milestone_at
          ? new Date(a.next_milestone_at).getTime()
          : Number.MAX_SAFE_INTEGER;
        const bTime = b.next_milestone_at
          ? new Date(b.next_milestone_at).getTime()
          : Number.MAX_SAFE_INTEGER;
        if (aTime !== bTime) return aTime - bTime;
        const aCreated = a.created_at ? new Date(a.created_at).getTime() : 0;
        const bCreated = b.created_at ? new Date(b.created_at).getTime() : 0;
        return bCreated - aCreated;
      });
      setItems(sorted);
      setUpcoming(data.upcoming);
      setTotal(data.total);
    } catch (error) {
      toast.error(error instanceof ApiError ? error.message : 'Could not load academic projects.');
    } finally {
      setLoading(false);
    }
  }, [q, status, payment]);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      void load();
    }, 250);
    return () => window.clearTimeout(timer);
  }, [load]);

  useEffect(() => {
    const open = params.get('open');
    if (open) setSelectedId(open);
  }, [params]);

  useEffect(() => {
    if (!selectedId) {
      setDetail(null);
      setForm(emptyForm());
      setLedger(null);
      setCollectAmount('');
      return;
    }
    void fetchAdminAcademicProject(selectedId)
      .then((data) => {
        setDetail(data.project);
        setForm(formFromProject(data.project));
        setCollectAmount(
          data.project.payment.balance_inr != null && data.project.payment.balance_inr > 0
            ? String(data.project.payment.balance_inr)
            : ''
        );
      })
      .catch((error) =>
        toast.error(error instanceof ApiError ? error.message : 'Could not load detail.')
      );
    void fetchAdminAcademicPaymentRequests(selectedId)
      .then((data) => setLedger(data))
      .catch((error) =>
        toast.error(error instanceof ApiError ? error.message : 'Could not load payment links.')
      );
  }, [selectedId]);

  const closeDetail = () => {
    setSelectedId(null);
    const next = new URLSearchParams(params);
    next.delete('open');
    setParams(next, { replace: true });
  };

  const openDetail = (id: string) => {
    setSelectedId(id);
    const next = new URLSearchParams(params);
    next.set('open', id);
    setParams(next, { replace: true });
  };

  const whatsappUrl = useMemo(() => {
    if (!detail) return null;
    const digits = detail.student.phone.replace(/\D/g, '');
    const text = encodeURIComponent(
      ledger?.open?.whatsapp_text ??
        `Hi ${detail.student.name}, this is TeamGoDevs regarding ${detail.project.title}.`
    );
    return `https://wa.me/${digits}?text=${text}`;
  }, [detail, ledger]);

  const refreshLedger = async (projectId: string) => {
    const [project, payments] = await Promise.all([
      fetchAdminAcademicProject(projectId),
      fetchAdminAcademicPaymentRequests(projectId),
    ]);
    applyDetail(project.project);
    setLedger(payments);
  };

  const downloadBlob = (blob: Blob, filename: string) => {
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    a.click();
    URL.revokeObjectURL(url);
  };

  const generatePaymentLink = async (sendEmail: boolean) => {
    if (!detail) return;
    const amountInr = Number(collectAmount);
    if (!Number.isFinite(amountInr) || amountInr < 1) {
      toast.error('Enter a payment amount of at least ₹1.');
      return;
    }
    setBusy(true);
    try {
      const data = await createAdminAcademicPaymentRequest(detail.id, { amountInr, sendEmail });
      await refreshLedger(detail.id);
      toast.success(sendEmail ? 'Payment link emailed' : 'Payment link ready');
      if (!sendEmail) {
        try {
          await navigator.clipboard.writeText(data.request.pay_url);
          toast.success('Payment link copied');
        } catch {
          toast.error('Link created. Copy it from the open link below.');
        }
      }
    } catch (error) {
      toast.error(error instanceof ApiError ? error.message : 'Could not create the payment link.');
    } finally {
      setBusy(false);
    }
  };

  const applyDetail = (project: AdminAcademicProject) => {
    setDetail(project);
    setForm(formFromProject(project));
  };

  const confirmDelete = async () => {
    if (!pendingDeleteIds || pendingDeleteIds.length === 0) return;
    setDeleting(true);
    try {
      if (pendingDeleteIds.length === 1) {
        await deleteAdminAcademicProject(pendingDeleteIds[0]);
      } else {
        await bulkDeleteAdminAcademicProjects(pendingDeleteIds);
      }
      toast.success(
        pendingDeleteIds.length === 1
          ? 'Academic record deleted'
          : `${pendingDeleteIds.length} academic records deleted`
      );
      if (selectedId && pendingDeleteIds.includes(selectedId)) closeDetail();
      selection.clear();
      setPendingDeleteIds(null);
      void load();
    } catch (error) {
      toast.error(error instanceof ApiError ? error.message : 'Could not delete academic records.');
    } finally {
      setDeleting(false);
    }
  };

  const setPipeline = async (next: string) => {
    if (!detail) return;
    if (
      next !== 'awaiting_advance' &&
      next !== 'cancelled' &&
      !detail.payment.advance_paid
    ) {
      toast.error('Advance must be paid before moving into the pipeline.');
      return;
    }
    setBusy(true);
    try {
      const data = await updateAdminAcademicProject(detail.id, { status: next });
      applyDetail(data.project);
      toast.success(`Marked ${statusLabel(next)}`);
      void load();
    } catch (error) {
      toast.error(error instanceof ApiError ? error.message : 'Could not update status.');
    } finally {
      setBusy(false);
    }
  };

  const saveDetail = async () => {
    if (!detail) return;
    const agreedRaw = form.amountAgreedInr.trim();
    const advanceRaw = form.advanceAgreedInr.trim();
    const receivedRaw = form.amountReceivedInr.trim();
    const amountAgreedInr = agreedRaw === '' ? null : Number(agreedRaw);
    const advanceAgreedInr = advanceRaw === '' ? null : Number(advanceRaw);
    const amountReceivedInr = receivedRaw === '' ? 0 : Number(receivedRaw);
    if (amountAgreedInr != null && (Number.isNaN(amountAgreedInr) || amountAgreedInr < 0)) {
      toast.error('Agreed amount must be a non-negative number.');
      return;
    }
    if (advanceAgreedInr != null && (Number.isNaN(advanceAgreedInr) || advanceAgreedInr < 0)) {
      toast.error('Advance amount must be a non-negative number.');
      return;
    }
    if (Number.isNaN(amountReceivedInr) || amountReceivedInr < 0) {
      toast.error('Received amount must be a non-negative number.');
      return;
    }

    setBusy(true);
    try {
      const data = await updateAdminAcademicProject(detail.id, {
        internalNotes: form.internalNotes.trim() || null,
        firstReviewAt: form.firstReviewAt || null,
        secondReviewAt: form.secondReviewAt || null,
        vivaAt: form.vivaAt || null,
        amountAgreedInr,
        advanceAgreedInr,
        amountReceivedInr,
        paymentNotes: form.paymentNotes.trim() || null,
        topicFinalized: form.topicFinalized,
        techFinalized: form.techFinalized,
        guideAuthorized: form.guideAuthorized,
        techStack: form.techStack.trim() || null,
        guideName: form.guideName.trim(),
        projectTitle: form.projectTitle.trim(),
      });
      applyDetail(data.project);
      toast.success('Project saved');
      void load();
    } catch (error) {
      toast.error(error instanceof ApiError ? error.message : 'Could not save project.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-6">
      <AdminPageHeader
        eyebrow="College"
        title="Academic projects"
        description={`${total} intake${total === 1 ? '' : 's'} · reviews, viva, payments, and abstracts.`}
        actions={
          <>
            <Button
              type="button"
              variant="outline"
              className="rounded-xl border-emerald-900/10 bg-white"
              onClick={() => void load()}
            >
              <RefreshCw className="h-4 w-4" aria-hidden />
              Refresh
            </Button>
            <Button
              type="button"
              className="rounded-xl bg-emerald-700 text-white hover:bg-emerald-800"
              onClick={() => {
                void exportAdminAcademicProjectsCsv({
                  q: q.trim() || undefined,
                  status,
                  payment,
                })
                  .then((csv) => {
                    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8' });
                    const url = URL.createObjectURL(blob);
                    const a = document.createElement('a');
                    a.href = url;
                    a.download = 'teamgodevs-academic-projects.csv';
                    a.click();
                    URL.revokeObjectURL(url);
                  })
                  .catch((error) =>
                    toast.error(error instanceof ApiError ? error.message : 'Export failed.')
                  );
              }}
            >
              <Download className="h-4 w-4" aria-hidden />
              Export CSV
            </Button>
          </>
        }
      />

      {upcoming.length > 0 ? (
        <AdminPanel className="p-4">
          <div className="mb-3 flex items-center gap-2">
            <CalendarClock className="h-4 w-4 text-emerald-700" aria-hidden />
            <p className="text-sm font-semibold text-emerald-950">Upcoming in 14 days</p>
          </div>
          <div className="flex gap-3 overflow-x-auto pb-1">
            {upcoming.map((item) => (
              <button
                key={`upcoming-${item.id}`}
                type="button"
                onClick={() => openDetail(item.id)}
                className="min-w-[16rem] shrink-0 rounded-2xl border border-emerald-900/8 bg-[#f7fbf9] px-3.5 py-3 text-left transition hover:border-emerald-700/30 hover:bg-emerald-50"
              >
                <p className="truncate text-sm font-semibold text-emerald-950">{item.student.name}</p>
                <p className="mt-0.5 truncate text-xs text-emerald-900/55">{item.project.title}</p>
                <p className="mt-2 text-xs font-medium text-emerald-800">
                  {item.next_milestone_label ?? 'Review'} · {formatWhen(item.next_milestone_at)}
                </p>
              </button>
            ))}
          </div>
        </AdminPanel>
      ) : null}

      <AdminPanel className="p-3 sm:p-4">
        <div className="flex flex-col gap-3">
          <div className="relative min-w-0 flex-1">
            <Search
              className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-emerald-900/35"
              aria-hidden
            />
            <Input
              value={q}
              onChange={(e) => setQ(e.target.value)}
              placeholder="Search name, register no, college, title, guide…"
              className="h-11 rounded-xl border-emerald-900/10 bg-[#f7fbf9] pl-10"
            />
          </div>
          <div className="flex flex-wrap gap-1.5">
            {STATUS_OPTIONS.map((option) => (
              <button
                key={option}
                type="button"
                onClick={() => setStatus(option)}
                className={cn(
                  'rounded-full px-3 py-1.5 text-xs font-semibold capitalize transition',
                  status === option
                    ? 'bg-emerald-700 text-white shadow-sm'
                    : 'bg-emerald-50 text-emerald-800 hover:bg-emerald-100'
                )}
              >
                {option === 'all' ? 'All status' : statusLabel(option)}
              </button>
            ))}
          </div>
          <div className="flex flex-wrap gap-1.5">
            {PAYMENT_OPTIONS.map((option) => (
              <button
                key={option}
                type="button"
                onClick={() => setPayment(option)}
                className={cn(
                  'rounded-full px-3 py-1.5 text-xs font-semibold capitalize transition',
                  payment === option
                    ? 'bg-teal-700 text-white shadow-sm'
                    : 'bg-teal-50 text-teal-900 hover:bg-teal-100'
                )}
              >
                {option === 'all' ? 'All payment' : statusLabel(option)}
              </button>
            ))}
          </div>
        </div>
      </AdminPanel>

      <AdminBulkDeleteBar
        count={selection.selected.length}
        noun="academic project"
        disabled={deleting}
        onDelete={() => setPendingDeleteIds(selection.selected)}
        onClear={selection.clear}
      />

      <AdminPanel className="overflow-hidden">
        <div className="overflow-x-auto">
          <table className="min-w-full text-left text-sm">
            <thead className="bg-emerald-50/90 text-[11px] uppercase tracking-[0.12em] text-emerald-900/45">
              <tr>
                <th className="px-4 py-3 font-semibold">
                  <AdminSelectCheckbox
                    checked={selection.allSelected}
                    onCheckedChange={selection.toggleAll}
                    label="Select all academic projects"
                  />
                </th>
                <th className="px-4 py-3 font-semibold">Student</th>
                <th className="px-4 py-3 font-semibold">Project</th>
                <th className="px-4 py-3 font-semibold">Status</th>
                <th className="px-4 py-3 font-semibold">Payment</th>
                <th className="px-4 py-3 font-semibold">Next date</th>
                <th className="px-4 py-3 font-semibold">Created</th>
                <th className="px-4 py-3 font-semibold">Actions</th>
              </tr>
            </thead>
            <tbody>
              {loading ? (
                <tr>
                  <td colSpan={8} className="px-4 py-12 text-center text-emerald-900/45">
                    Loading academic projects…
                  </td>
                </tr>
              ) : items.length === 0 ? (
                <tr>
                  <td colSpan={8} className="px-4 py-12 text-center text-emerald-900/45">
                    No academic projects match this filter.
                  </td>
                </tr>
              ) : (
                items.map((item) => (
                  <tr
                    key={item.id}
                    className="cursor-pointer border-t border-emerald-900/5 transition hover:bg-emerald-50/60"
                    onClick={() => openDetail(item.id)}
                  >
                    <td className="px-4 py-3" onClick={(event) => event.stopPropagation()}>
                      <AdminSelectCheckbox
                        checked={selection.selectedSet.has(item.id)}
                        onCheckedChange={() => selection.toggle(item.id)}
                        label={`Select ${item.student.name}`}
                      />
                    </td>
                    <td className="px-4 py-3">
                      <div className="flex items-center gap-3">
                        <Avatar name={item.student.name} />
                        <div>
                          <p className="font-semibold text-emerald-950">{item.student.name}</p>
                          <p className="text-xs text-emerald-900/45">
                            {item.student.register_number} · {item.student.college}
                          </p>
                        </div>
                      </div>
                    </td>
                    <td className="px-4 py-3">
                      <p className="max-w-[14rem] truncate font-medium text-emerald-950">
                        {item.project.title}
                      </p>
                      <p className="text-xs text-emerald-900/45">Guide · {item.project.guide_name}</p>
                    </td>
                    <td className="px-4 py-3">
                      <StatusBadge status={item.status} />
                    </td>
                    <td className="px-4 py-3">
                      <StatusBadge status={item.payment.payment_status} />
                      <p className="mt-1 text-xs tabular-nums text-emerald-900/50">
                        {item.payment.amount_agreed_inr != null
                          ? `${formatINR(item.payment.amount_received_inr)} / ${formatINR(item.payment.amount_agreed_inr)}`
                          : formatINR(item.payment.amount_received_inr)}
                      </p>
                    </td>
                    <td className="px-4 py-3 text-emerald-900/60">
                      {item.next_milestone_at ? (
                        <>
                          <p className="text-xs font-medium text-emerald-800">
                            {item.next_milestone_label}
                          </p>
                          <p>{formatWhen(item.next_milestone_at)}</p>
                        </>
                      ) : (
                        '—'
                      )}
                    </td>
                    <td className="px-4 py-3 text-emerald-900/50">{formatWhen(item.created_at)}</td>
                    <td className="px-4 py-3" onClick={(event) => event.stopPropagation()}>
                      <AdminRowDeleteButton
                        disabled={deleting}
                        onClick={() => setPendingDeleteIds([item.id])}
                      />
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </AdminPanel>

      {detail && (
        <div className="fixed inset-0 z-50 flex justify-end bg-emerald-950/25 backdrop-blur-[3px]">
          <button type="button" className="flex-1" aria-label="Close" onClick={closeDetail} />
          <aside className="flex h-full w-full max-w-xl flex-col overflow-hidden border-l border-emerald-900/10 bg-white shadow-2xl">
            <div className="relative shrink-0 overflow-hidden border-b border-emerald-900/10 bg-gradient-to-br from-emerald-800 via-emerald-700 to-teal-700 px-5 py-6 text-white">
              <div className="flex items-start justify-between gap-3">
                <div className="flex items-start gap-3">
                  <Avatar name={detail.student.name} />
                  <div>
                    <p className="text-[11px] font-semibold uppercase tracking-[0.16em] text-emerald-100/80">
                      Academic project
                    </p>
                    <h2 className="mt-1 text-xl font-semibold tracking-tight text-white">{detail.student.name}</h2>
                    <p className="mt-1 text-sm text-emerald-50/80">{detail.project.title}</p>
                    <div className="mt-3 flex flex-wrap gap-2">
                      <StatusBadge status={detail.status} />
                      <StatusBadge status={detail.payment.payment_status} />
                    </div>
                  </div>
                </div>
                <button
                  type="button"
                  className="rounded-xl bg-white/10 p-2 text-white transition hover:bg-white/20"
                  onClick={closeDetail}
                >
                  <X className="h-4 w-4" aria-hidden />
                </button>
              </div>
            </div>

            <div className="min-h-0 flex-1 space-y-5 overflow-y-auto px-5 py-5 text-sm">
              <section className="grid gap-2 rounded-2xl border border-emerald-900/8 bg-[#f7fbf9] p-4">
                <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-emerald-900/45">
                  Contact
                </p>
                <div className="flex flex-wrap items-center gap-2">
                  <a
                    href={`mailto:${detail.student.email}`}
                    className="inline-flex items-center gap-1.5 rounded-lg bg-white px-2.5 py-1.5 text-xs font-semibold text-emerald-800 ring-1 ring-emerald-900/10"
                  >
                    <Mail className="h-3.5 w-3.5" aria-hidden />
                    {detail.student.email}
                  </a>
                  <CopyButton value={detail.student.email} label="Email" />
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <a
                    href={`tel:${detail.student.phone}`}
                    className="inline-flex items-center gap-1.5 rounded-lg bg-white px-2.5 py-1.5 text-xs font-semibold text-emerald-800 ring-1 ring-emerald-900/10"
                  >
                    <Phone className="h-3.5 w-3.5" aria-hidden />
                    {detail.student.phone}
                  </a>
                  <CopyButton value={detail.student.phone} label="Phone" />
                </div>
                <p className="text-emerald-900/65">
                  {[
                    detail.student.register_number,
                    detail.student.college,
                    detail.student.course,
                    detail.student.year_or_semester,
                  ]
                    .filter(Boolean)
                    .join(' · ')}
                </p>
              </section>

              <section className="space-y-3">
                <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-emerald-900/45">
                  Project
                </p>
                <div className="grid gap-2">
                  <div>
                    <Label className="text-xs text-emerald-900/55">Title</Label>
                    <Input
                      value={form.projectTitle}
                      onChange={(e) => setForm((prev) => ({ ...prev, projectTitle: e.target.value }))}
                      className="mt-1 rounded-xl border-emerald-900/10 bg-[#f7fbf9]"
                    />
                  </div>
                  <div>
                    <Label className="text-xs text-emerald-900/55">Guide</Label>
                    <Input
                      value={form.guideName}
                      onChange={(e) => setForm((prev) => ({ ...prev, guideName: e.target.value }))}
                      className="mt-1 rounded-xl border-emerald-900/10 bg-[#f7fbf9]"
                    />
                  </div>
                  <div>
                    <Label className="text-xs text-emerald-900/55">Tech stack</Label>
                    <Input
                      value={form.techStack}
                      onChange={(e) => setForm((prev) => ({ ...prev, techStack: e.target.value }))}
                      className="mt-1 rounded-xl border-emerald-900/10 bg-[#f7fbf9]"
                    />
                  </div>
                </div>
                <div className="flex flex-wrap gap-3">
                  {(
                    [
                      ['topicFinalized', 'Topic finalized'],
                      ['techFinalized', 'Tech finalized'],
                      ['guideAuthorized', 'Guide authorized'],
                    ] as const
                  ).map(([key, label]) => (
                    <label key={key} className="inline-flex items-center gap-2 text-xs font-medium text-emerald-900/75">
                      <input
                        type="checkbox"
                        checked={form[key]}
                        onChange={(e) => setForm((prev) => ({ ...prev, [key]: e.target.checked }))}
                        className="h-4 w-4 rounded border-emerald-900/20 text-emerald-700"
                      />
                      {label}
                    </label>
                  ))}
                </div>
                {detail.notes ? (
                  <p className="whitespace-pre-wrap rounded-xl border border-emerald-900/8 px-3 py-2 text-emerald-900/70">
                    {detail.notes}
                  </p>
                ) : null}
              </section>

              <section className="space-y-3">
                <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-emerald-900/45">
                  Review dates
                </p>
                <div className="grid gap-2 sm:grid-cols-3">
                  {(
                    [
                      ['firstReviewAt', '1st review'],
                      ['secondReviewAt', '2nd review'],
                      ['vivaAt', 'Viva'],
                    ] as const
                  ).map(([key, label]) => (
                    <div key={key}>
                      <Label className="text-xs text-emerald-900/55">{label}</Label>
                      <Input
                        type="date"
                        value={form[key]}
                        onChange={(e) => setForm((prev) => ({ ...prev, [key]: e.target.value }))}
                        className="mt-1 rounded-xl border-emerald-900/10 bg-[#f7fbf9]"
                      />
                    </div>
                  ))}
                </div>
              </section>

              <section className="space-y-3">
                <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-emerald-900/45">
                  Payment
                </p>
                <div className="grid gap-2 sm:grid-cols-2">
                  <div>
                    <Label className="text-xs text-emerald-900/55">Package total (₹)</Label>
                    <Input
                      inputMode="decimal"
                      value={form.amountAgreedInr}
                      onChange={(e) =>
                        setForm((prev) => ({ ...prev, amountAgreedInr: e.target.value }))
                      }
                      className="mt-1 rounded-xl border-emerald-900/10 bg-[#f7fbf9]"
                      placeholder="2500"
                    />
                  </div>
                  <div>
                    <Label className="text-xs text-emerald-900/55">Advance (₹)</Label>
                    <Input
                      inputMode="decimal"
                      value={form.advanceAgreedInr}
                      onChange={(e) =>
                        setForm((prev) => ({ ...prev, advanceAgreedInr: e.target.value }))
                      }
                      className="mt-1 rounded-xl border-emerald-900/10 bg-[#f7fbf9]"
                      placeholder="1000"
                    />
                  </div>
                  <div>
                    <Label className="text-xs text-emerald-900/55">Received (₹)</Label>
                    <Input
                      inputMode="decimal"
                      value={form.amountReceivedInr}
                      onChange={(e) =>
                        setForm((prev) => ({ ...prev, amountReceivedInr: e.target.value }))
                      }
                      className="mt-1 rounded-xl border-emerald-900/10 bg-[#f7fbf9]"
                    />
                  </div>
                </div>
                <p className="text-xs text-emerald-900/50">
                  Balance before handover ·{' '}
                  {detail.payment.balance_inr != null ? formatINR(detail.payment.balance_inr) : '—'}
                  {detail.payment.advance_paid
                    ? ` · Advance paid ${formatWhen(detail.advance_paid_at)}`
                    : ' · Advance unpaid'}
                </p>
                {detail.receipt ? (
                  <p className="font-mono text-[11px] text-emerald-900/45">
                    Receipt · {detail.receipt}
                    {detail.razorpay_order_id ? ` · ${detail.razorpay_order_id}` : ''}
                  </p>
                ) : null}
                <div>
                  <Label className="text-xs text-emerald-900/55">Payment notes</Label>
                  <Textarea
                    value={form.paymentNotes}
                    onChange={(e) => setForm((prev) => ({ ...prev, paymentNotes: e.target.value }))}
                    rows={2}
                    className="mt-1 rounded-xl border-emerald-900/10 bg-[#f7fbf9]"
                  />
                </div>
              </section>

              <section className="space-y-3 rounded-2xl border border-emerald-900/8 bg-[#f7fbf9] p-4">
                <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-emerald-900/45">
                  Collect payment
                </p>
                <p className="text-xs text-emerald-900/55">
                  Generate a Razorpay link for the remaining balance or a custom amount up to{' '}
                  {detail.payment.balance_inr != null ? formatINR(detail.payment.balance_inr) : '—'}.
                </p>
                {(detail.payment.balance_inr ?? 0) > 0 ? (
                  <>
                    <div>
                      <Label className="text-xs text-emerald-900/55">Amount (₹)</Label>
                      <Input
                        inputMode="decimal"
                        value={collectAmount}
                        onChange={(e) => setCollectAmount(e.target.value)}
                        className="mt-1 rounded-xl border-emerald-900/10 bg-white"
                      />
                    </div>
                    <div className="flex flex-wrap gap-2">
                      <Button
                        type="button"
                        disabled={busy}
                        className="rounded-xl bg-emerald-700 text-white hover:bg-emerald-800"
                        onClick={() => void generatePaymentLink(true)}
                      >
                        <Send className="h-4 w-4" aria-hidden />
                        Generate and email
                      </Button>
                      <Button
                        type="button"
                        variant="outline"
                        disabled={busy}
                        className="rounded-xl"
                        onClick={() => void generatePaymentLink(false)}
                      >
                        Generate link
                      </Button>
                    </div>
                  </>
                ) : (
                  <p className="text-xs text-emerald-800">Package paid in full.</p>
                )}
                {ledger?.open ? (
                  <div className="space-y-2 rounded-xl border border-emerald-900/8 bg-white p-3">
                    <p className="text-xs font-semibold text-emerald-950">
                      Open link · {formatINR(ledger.open.amount_inr)}
                    </p>
                    <p className="break-all font-mono text-[11px] text-emerald-900/60">{ledger.open.pay_url}</p>
                    <div className="flex flex-wrap gap-2">
                      <Button
                        type="button"
                        variant="outline"
                        className="rounded-xl"
                        onClick={() => {
                          void navigator.clipboard.writeText(ledger.open!.pay_url).then(() => {
                            toast.success('Payment link copied');
                          });
                        }}
                      >
                        <Copy className="h-4 w-4" aria-hidden />
                        Copy link
                      </Button>
                      <Button
                        type="button"
                        variant="outline"
                        className="rounded-xl"
                        onClick={() => {
                          void navigator.clipboard.writeText(ledger.open!.whatsapp_text).then(() => {
                            toast.success('WhatsApp message copied');
                          });
                        }}
                      >
                        <MessageCircle className="h-4 w-4" aria-hidden />
                        Copy WhatsApp message
                      </Button>
                      <Button
                        type="button"
                        variant="outline"
                        disabled={busy}
                        className="rounded-xl"
                        onClick={() => {
                          setBusy(true);
                          void resendAdminAcademicPaymentRequest(detail.id, ledger.open!.id)
                            .then(() => toast.success('Payment link emailed'))
                            .catch((error) =>
                              toast.error(error instanceof ApiError ? error.message : 'Could not send the email.')
                            )
                            .finally(() => setBusy(false));
                        }}
                      >
                        <Mail className="h-4 w-4" aria-hidden />
                        Resend email
                      </Button>
                    </div>
                  </div>
                ) : null}
                {ledger?.payments.length ? (
                  <div className="space-y-2">
                    <p className="text-xs font-semibold text-emerald-950">Payment history</p>
                    {ledger.payments.map((payment) => (
                      <div
                        key={payment.order_id}
                        className="flex items-center justify-between gap-3 rounded-xl bg-white px-3 py-2 text-xs"
                      >
                        <div>
                          <p className="font-semibold text-emerald-950">
                            {formatINR(payment.amount_inr)} · {payment.label}
                          </p>
                          <p className="text-emerald-900/45">
                            {payment.receipt}
                            {payment.paid_at ? ` · ${formatWhen(payment.paid_at)}` : ''}
                          </p>
                        </div>
                        <Button
                          type="button"
                          variant="outline"
                          className="h-8 rounded-lg px-2 text-xs"
                          onClick={() => {
                            void downloadAdminAcademicOrderInvoice(detail.id, payment.order_id)
                              .then((blob) => downloadBlob(blob, `invoice-${payment.receipt}.pdf`))
                              .catch((error) =>
                                toast.error(error instanceof ApiError ? error.message : 'Download failed.')
                              );
                          }}
                        >
                          Invoice
                        </Button>
                      </div>
                    ))}
                  </div>
                ) : null}
                {ledger?.fully_paid ? (
                  <Button
                    type="button"
                    variant="outline"
                    className="rounded-xl"
                    onClick={() => {
                      void downloadAdminAcademicConsolidatedInvoice(detail.id)
                        .then((blob) => downloadBlob(blob, `consolidated-${detail.student.name}.pdf`))
                        .catch((error) =>
                          toast.error(error instanceof ApiError ? error.message : 'Download failed.')
                        );
                    }}
                  >
                    <Download className="h-4 w-4" aria-hidden />
                    Consolidated invoice
                  </Button>
                ) : null}
              </section>

              <section className="space-y-2">
                <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-emerald-900/45">
                  Update status
                </p>
                <div className="flex flex-wrap gap-1.5">
                  {PIPELINE_ACTIONS.map((next) => {
                    const needsAdvance =
                      next !== 'awaiting_advance' &&
                      next !== 'cancelled' &&
                      !detail.payment.advance_paid;
                    return (
                      <button
                        key={next}
                        type="button"
                        disabled={busy || detail.status === next || needsAdvance}
                        title={
                          needsAdvance
                            ? 'Advance must be paid before moving into the pipeline'
                            : undefined
                        }
                        onClick={() => void setPipeline(next)}
                        className={cn(
                          'rounded-full px-3 py-1.5 text-xs font-semibold capitalize transition disabled:opacity-40',
                          detail.status === next
                            ? 'bg-emerald-700 text-white'
                            : 'bg-emerald-50 text-emerald-800 hover:bg-emerald-100'
                        )}
                      >
                        {statusLabel(next)}
                      </button>
                    );
                  })}
                </div>
                {!detail.payment.advance_paid ? (
                  <p className="text-xs text-amber-800/80">
                    Waiting on advance — delivery statuses unlock after Razorpay payment.
                  </p>
                ) : null}
              </section>

              <section className="space-y-2">
                <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-emerald-900/45">
                  Internal notes
                </p>
                <Textarea
                  value={form.internalNotes}
                  onChange={(e) => setForm((prev) => ({ ...prev, internalNotes: e.target.value }))}
                  rows={4}
                  className="rounded-xl border-emerald-900/10 bg-[#f7fbf9]"
                  placeholder="Guide follow-ups, viva prep, payment promises…"
                />
              </section>

              <div className="flex flex-wrap gap-2 border-t border-emerald-900/10 pt-4">
                <Button
                  type="button"
                  disabled={busy}
                  className="rounded-xl bg-emerald-700 text-white hover:bg-emerald-800"
                  onClick={() => void saveDetail()}
                >
                  Save changes
                </Button>
                {whatsappUrl && (
                  <Button asChild variant="outline" className="rounded-xl">
                    <a href={whatsappUrl} target="_blank" rel="noopener noreferrer">
                      <MessageCircle className="h-4 w-4" aria-hidden />
                      WhatsApp
                    </a>
                  </Button>
                )}
                {detail.has_abstract ? (
                  <Button
                    type="button"
                    variant="outline"
                    className="rounded-xl"
                    disabled={busy}
                    onClick={() => {
                      void downloadAdminAcademicAbstract(detail.id)
                        .then((blob) => {
                          const url = URL.createObjectURL(blob);
                          const a = document.createElement('a');
                          a.href = url;
                          a.download = detail.abstract_filename || `abstract-${detail.id}.pdf`;
                          a.click();
                          URL.revokeObjectURL(url);
                        })
                        .catch((error) =>
                          toast.error(error instanceof ApiError ? error.message : 'Download failed.')
                        );
                    }}
                  >
                    <FileText className="h-4 w-4" aria-hidden />
                    Abstract PDF
                  </Button>
                ) : null}
                {detail.razorpay_order_id ? (
                  <>
                    <Button
                      type="button"
                      variant="outline"
                      className="rounded-xl"
                      disabled={busy}
                      onClick={() => {
                        void downloadAdminAcademicInvoice(detail.id)
                          .then((blob) => {
                            const url = URL.createObjectURL(blob);
                            const a = document.createElement('a');
                            a.href = url;
                            a.download = `invoice-${detail.receipt ?? detail.id}.pdf`;
                            a.click();
                            URL.revokeObjectURL(url);
                          })
                          .catch((error) =>
                            toast.error(error instanceof ApiError ? error.message : 'Download failed.')
                          );
                      }}
                    >
                      <Download className="h-4 w-4" aria-hidden />
                      Advance invoice
                    </Button>
                    <Button
                      type="button"
                      variant="outline"
                      className="rounded-xl"
                      disabled={busy}
                      onClick={() => {
                        setBusy(true);
                        void resendAdminAcademicInvoice(detail.id)
                          .then(() => toast.success('Invoice resent'))
                          .catch((error) =>
                            toast.error(error instanceof ApiError ? error.message : 'Resend failed.')
                          )
                          .finally(() => setBusy(false));
                      }}
                    >
                      <Send className="h-4 w-4" aria-hidden />
                      Resend email
                    </Button>
                  </>
                ) : null}
                <Button
                  type="button"
                  variant="outline"
                  className="rounded-xl border-rose-200 text-rose-700 hover:bg-rose-50"
                  disabled={busy || deleting}
                  onClick={() => setPendingDeleteIds([detail.id])}
                >
                  Delete
                </Button>
              </div>
            </div>
          </aside>
        </div>
      )}

      <AdminDeleteConfirm
        open={pendingDeleteIds != null}
        count={pendingDeleteIds?.length ?? 0}
        noun="academic project"
        busy={deleting}
        onCancel={() => {
          if (!deleting) setPendingDeleteIds(null);
        }}
        onConfirm={() => void confirmDelete()}
      />
    </div>
  );
};

export default AdminAcademicProjects;
