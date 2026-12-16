import { useCallback, useEffect, useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import {
  Download,
  Mail,
  MessageCircle,
  Phone,
  RefreshCw,
  Search,
  Send,
} from 'lucide-react';
import toast from 'react-hot-toast';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { formatINR } from '@/components/student-projects/data';
import { ApiError } from '@/lib/api';
import {
  bulkDeleteAdminEnrollments,
  deleteAdminEnrollment,
  downloadAdminInvoice,
  exportAdminEnrollmentsCsv,
  fetchAdminEnrollment,
  fetchAdminEnrollments,
  resendAdminInvoice,
  updateAdminEnrollment,
  type AdminEnrollment,
} from '@/lib/admin-api';
import { cn } from '@/lib/utils';
import {
  AdminDrawer,
  AdminDrawerHeader,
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
import { formatWhen, statusLabel } from '@/pages/admin/admin-utils';

const STATUS_OPTIONS = [
  'all',
  'awaiting_payment',
  'paid',
  'in_delivery',
  'delivered',
  'cancelled',
  'intake_submitted',
] as const;

const PIPELINE_ACTIONS = ['awaiting_payment', 'paid', 'in_delivery', 'delivered', 'cancelled'] as const;

const AdminStudents = () => {
  const [params, setParams] = useSearchParams();
  const [q, setQ] = useState('');
  const [status, setStatus] = useState<string>('all');
  const [items, setItems] = useState<AdminEnrollment[]>([]);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(true);
  const [selectedId, setSelectedId] = useState<string | null>(params.get('open'));
  const [detail, setDetail] = useState<AdminEnrollment | null>(null);
  const [notes, setNotes] = useState('');
  const [busy, setBusy] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [pendingDeleteIds, setPendingDeleteIds] = useState<string[] | null>(null);
  const visibleIds = useMemo(() => items.map((item) => item.enrollment_id), [items]);
  const selection = useAdminSelection(visibleIds);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const data = await fetchAdminEnrollments({ q: q.trim() || undefined, status });
      setItems(data.items);
      setTotal(data.total);
    } catch (error) {
      toast.error(error instanceof ApiError ? error.message : 'Could not load students.');
    } finally {
      setLoading(false);
    }
  }, [q, status]);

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
      return;
    }
    void fetchAdminEnrollment(selectedId)
      .then((data) => {
        setDetail(data.enrollment);
        setNotes(data.enrollment.internal_notes ?? '');
      })
      .catch((error) => toast.error(error instanceof ApiError ? error.message : 'Could not load detail.'));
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
      `Hi ${detail.student.name}, this is TeamGoDevs regarding ${detail.project.name}.`
    );
    return `https://wa.me/${digits}?text=${text}`;
  }, [detail]);

  const saveNotes = async () => {
    if (!detail) return;
    setBusy(true);
    try {
      const data = await updateAdminEnrollment(detail.enrollment_id, { internalNotes: notes });
      setDetail(data.enrollment);
      toast.success('Notes saved');
      void load();
    } catch (error) {
      toast.error(error instanceof ApiError ? error.message : 'Could not save notes.');
    } finally {
      setBusy(false);
    }
  };

  const confirmDelete = async () => {
    if (!pendingDeleteIds || pendingDeleteIds.length === 0) return;
    setDeleting(true);
    try {
      if (pendingDeleteIds.length === 1) {
        await deleteAdminEnrollment(pendingDeleteIds[0]);
      } else {
        await bulkDeleteAdminEnrollments(pendingDeleteIds);
      }
      toast.success(
        pendingDeleteIds.length === 1
          ? 'Student record deleted'
          : `${pendingDeleteIds.length} student records deleted`
      );
      if (selectedId && pendingDeleteIds.includes(selectedId)) closeDetail();
      selection.clear();
      setPendingDeleteIds(null);
      void load();
    } catch (error) {
      toast.error(error instanceof ApiError ? error.message : 'Could not delete student records.');
    } finally {
      setDeleting(false);
    }
  };

  const setPipeline = async (next: string) => {
    if (!detail) return;
    setBusy(true);
    try {
      const data = await updateAdminEnrollment(detail.enrollment_id, { status: next });
      setDetail(data.enrollment);
      toast.success(`Marked ${statusLabel(next)}`);
      void load();
    } catch (error) {
      toast.error(error instanceof ApiError ? error.message : 'Could not update status.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-6">
      <AdminPageHeader
        eyebrow="CRM"
        title="Students"
        description={`${total} enrollment${total === 1 ? '' : 's'} · search, filter, update delivery, and reach out.`}
        actions={
          <>
            <Button
              type="button"
              variant="outline"
              className="rounded-lg border-slate-200 bg-white"
              onClick={() => void load()}
            >
              <RefreshCw className="h-4 w-4" aria-hidden />
              Refresh
            </Button>
            <Button
              type="button"
              className="rounded-lg bg-emerald-700 text-white hover:bg-emerald-800"
              onClick={() => {
                void exportAdminEnrollmentsCsv({ q: q.trim() || undefined, status })
                  .then((csv) => {
                    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8' });
                    const url = URL.createObjectURL(blob);
                    const a = document.createElement('a');
                    a.href = url;
                    a.download = 'teamgodevs-students.csv';
                    a.click();
                    URL.revokeObjectURL(url);
                  })
                  .catch((error) => toast.error(error instanceof ApiError ? error.message : 'Export failed.'));
              }}
            >
              <Download className="h-4 w-4" aria-hidden />
              Export CSV
            </Button>
          </>
        }
      />

      <AdminPanel className="p-3 sm:p-4">
        <div className="flex flex-col gap-3 lg:flex-row lg:items-center">
          <div className="relative min-w-0 flex-1">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" aria-hidden />
            <Input
              value={q}
              onChange={(e) => setQ(e.target.value)}
              placeholder="Search name, email, college, project, receipt…"
              className="h-11 rounded-lg border-slate-200 bg-slate-50 pl-10"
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
                    ? 'bg-emerald-700 text-white '
                    : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
                )}
              >
                {option === 'all' ? 'All' : statusLabel(option)}
              </button>
            ))}
          </div>
        </div>
      </AdminPanel>

      <AdminBulkDeleteBar
        count={selection.selected.length}
        noun="student"
        disabled={deleting}
        onDelete={() => setPendingDeleteIds(selection.selected)}
        onClear={selection.clear}
      />

      <AdminPanel className="overflow-hidden">
        <div className="overflow-x-auto">
          <table className="admin-table min-w-full text-left text-sm">
            <thead className="bg-slate-50 text-[11px] uppercase tracking-[0.12em] text-slate-500">
              <tr>
                <th className="px-4 py-2.5 font-semibold">
                  <AdminSelectCheckbox
                    checked={selection.allSelected}
                    onCheckedChange={selection.toggleAll}
                    label="Select all students"
                  />
                </th>
                <th className="px-4 py-2.5 font-semibold">Student</th>
                <th className="px-4 py-2.5 font-semibold">College</th>
                <th className="px-4 py-2.5 font-semibold">Project</th>
                <th className="px-4 py-2.5 font-semibold">Status</th>
                <th className="px-4 py-2.5 text-right font-semibold">Amount</th>
                <th className="px-4 py-2.5 font-semibold">Created</th>
                <th className="px-4 py-2.5 font-semibold">Actions</th>
              </tr>
            </thead>
            <tbody>
              {loading ? (
                <tr>
                  <td colSpan={8} className="px-4 py-12 text-center text-slate-500">
                    Loading students…
                  </td>
                </tr>
              ) : items.length === 0 ? (
                <tr>
                  <td colSpan={8} className="px-4 py-12 text-center text-slate-500">
                    No students match this filter.
                  </td>
                </tr>
              ) : (
                items.map((item) => (
                  <tr
                    key={item.enrollment_id}
                    className="cursor-pointer border-t border-slate-100 transition hover:bg-slate-50"
                    onClick={() => openDetail(item.enrollment_id)}
                  >
                    <td className="px-4 py-2.5" onClick={(event) => event.stopPropagation()}>
                      <AdminSelectCheckbox
                        checked={selection.selectedSet.has(item.enrollment_id)}
                        onCheckedChange={() => selection.toggle(item.enrollment_id)}
                        label={`Select ${item.student.name}`}
                      />
                    </td>
                    <td className="px-4 py-2.5">
                      <div className="flex items-center gap-3">
                        <Avatar name={item.student.name} />
                        <div>
                          <p className="font-semibold text-slate-900">{item.student.name}</p>
                          <p className="text-xs text-slate-500">{item.student.email}</p>
                        </div>
                      </div>
                    </td>
                    <td className="px-4 py-2.5 text-slate-600">
                      <p className="max-w-[12rem] truncate">{item.student.college}</p>
                      <p className="text-xs text-slate-400">{item.student.phone}</p>
                    </td>
                    <td className="px-4 py-2.5">
                      <p className="font-medium text-slate-900">{item.project.name}</p>
                      <p className="text-xs text-slate-500">{item.project.code}</p>
                    </td>
                    <td className="px-4 py-2.5">
                      <StatusBadge status={item.status} />
                    </td>
                    <td className="px-4 py-2.5 text-right tabular-nums font-medium">
                      {item.amount_paise != null ? formatINR(Math.round(item.amount_paise / 100)) : '—'}
                    </td>
                    <td className="whitespace-nowrap px-4 py-2.5 text-slate-500">{formatWhen(item.created_at)}</td>
                    <td className="px-4 py-2.5" onClick={(event) => event.stopPropagation()}>
                      <AdminRowDeleteButton
                        disabled={deleting}
                        onClick={() => setPendingDeleteIds([item.enrollment_id])}
                      />
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </AdminPanel>

      <AdminDrawer open={Boolean(detail)} onClose={closeDetail}>
        {detail ? (
          <>
            <AdminDrawerHeader
              eyebrow="Enrollment"
              title={detail.student.name}
              subtitle={detail.project.name}
              badges={<StatusBadge status={detail.status} />}
              onClose={closeDetail}
            />

            <div className="min-h-0 flex-1 space-y-5 overflow-y-auto px-5 py-5 text-sm">
              <section className="grid gap-2 rounded-lg border border-slate-200 bg-slate-50 p-4">
                <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-slate-500">Contact</p>
                <div className="flex flex-wrap items-center gap-2">
                  <a
                    href={`mailto:${detail.student.email}`}
                    className="inline-flex items-center gap-1.5 rounded-lg bg-white px-2.5 py-1.5 text-xs font-semibold text-slate-700 ring-1 ring-slate-200"
                  >
                    <Mail className="h-3.5 w-3.5" aria-hidden />
                    {detail.student.email}
                  </a>
                  <CopyButton value={detail.student.email} label="Email" />
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <a
                    href={`tel:${detail.student.phone}`}
                    className="inline-flex items-center gap-1.5 rounded-lg bg-white px-2.5 py-1.5 text-xs font-semibold text-slate-700 ring-1 ring-slate-200"
                  >
                    <Phone className="h-3.5 w-3.5" aria-hidden />
                    {detail.student.phone}
                  </a>
                  <CopyButton value={detail.student.phone} label="Phone" />
                </div>
                <p className="text-slate-600">
                  {[detail.student.college, detail.student.course, detail.student.year_or_semester, detail.student.roll_number]
                    .filter(Boolean)
                    .join(' · ')}
                </p>
              </section>

              <section className="space-y-2">
                <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-slate-500">Intake details</p>
                <div className="grid gap-2 sm:grid-cols-2">
                  <InfoChip label="Team" value={`Size ${detail.team_size}`} />
                  <InfoChip label="Level" value={detail.project.level ?? '—'} />
                  <InfoChip label="Deadline" value={detail.deadline ?? '—'} />
                  <InfoChip label="Amount" value={detail.amount_paise != null ? formatINR(Math.round(detail.amount_paise / 100)) : '—'} />
                </div>
                <p className="rounded-lg bg-slate-50 px-3 py-2 text-slate-600">
                  Deliverables · {detail.deliverables?.join(', ') || '—'}
                </p>
                {detail.customizations ? (
                  <p className="whitespace-pre-wrap rounded-lg border border-slate-200 px-3 py-2 text-slate-600">
                    {detail.customizations}
                  </p>
                ) : null}
                {detail.notes ? (
                  <p className="whitespace-pre-wrap text-slate-600">{detail.notes}</p>
                ) : null}
              </section>

              <section className="space-y-2">
                <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-slate-500">Payment</p>
                <p>
                  {detail.receipt ? (
                    <span className="mr-2 font-mono text-xs">{detail.receipt}</span>
                  ) : (
                    'No receipt yet'
                  )}
                  {detail.receipt ? <CopyButton value={detail.receipt} label="Receipt" /> : null}
                </p>
                {detail.razorpay_order_id ? (
                  <p className="break-all font-mono text-[11px] text-slate-500">{detail.razorpay_order_id}</p>
                ) : null}
                <p className="text-xs text-slate-500">Paid · {formatWhen(detail.paid_at)}</p>
              </section>

              <section className="space-y-2">
                <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-slate-500">Update status</p>
                <div className="flex flex-wrap gap-1.5">
                  {PIPELINE_ACTIONS.map((next) => (
                    <button
                      key={next}
                      type="button"
                      disabled={busy || detail.status === next}
                      onClick={() => void setPipeline(next)}
                      className={cn(
                        'rounded-full px-3 py-1.5 text-xs font-semibold capitalize transition disabled:opacity-40',
                        detail.status === next
                          ? 'bg-emerald-700 text-white'
                          : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
                      )}
                    >
                      {statusLabel(next)}
                    </button>
                  ))}
                </div>
              </section>

              <section className="space-y-2">
                <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-slate-500">Internal notes</p>
                <Textarea
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  rows={4}
                  className="rounded-lg border-slate-200 bg-slate-50"
                  placeholder="Guide follow-ups, viva dates, payment promises…"
                />
                <Button
                  type="button"
                  disabled={busy}
                  className="rounded-lg bg-emerald-700 text-white hover:bg-emerald-800"
                  onClick={() => void saveNotes()}
                >
                  Save notes
                </Button>
              </section>

              <div className="flex flex-wrap gap-2 border-t border-slate-200 pt-4">
                {whatsappUrl && (
                  <Button asChild variant="outline" className="rounded-lg">
                    <a href={whatsappUrl} target="_blank" rel="noopener noreferrer">
                      <MessageCircle className="h-4 w-4" aria-hidden />
                      WhatsApp
                    </a>
                  </Button>
                )}
                {detail.razorpay_order_id && (
                  <>
                    <Button
                      type="button"
                      variant="outline"
                      className="rounded-lg"
                      disabled={busy}
                      onClick={() => {
                        void downloadAdminInvoice(detail.enrollment_id)
                          .then((blob) => {
                            const url = URL.createObjectURL(blob);
                            const a = document.createElement('a');
                            a.href = url;
                            a.download = `invoice-${detail.receipt ?? detail.enrollment_id}.pdf`;
                            a.click();
                            URL.revokeObjectURL(url);
                          })
                          .catch((error) =>
                            toast.error(error instanceof ApiError ? error.message : 'Download failed.')
                          );
                      }}
                    >
                      <Download className="h-4 w-4" aria-hidden />
                      Invoice PDF
                    </Button>
                    <Button
                      type="button"
                      variant="outline"
                      className="rounded-lg"
                      disabled={busy}
                      onClick={() => {
                        setBusy(true);
                        void resendAdminInvoice(detail.enrollment_id)
                          .then(() => toast.success('Invoice email resent'))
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
                )}
                <Button
                  type="button"
                  variant="outline"
                  className="rounded-lg border-rose-200 text-rose-700 hover:bg-rose-50"
                  disabled={busy || deleting}
                  onClick={() => setPendingDeleteIds([detail.enrollment_id])}
                >
                  Delete
                </Button>
              </div>
            </div>
          </>
        ) : null}
      </AdminDrawer>

      <AdminDeleteConfirm
        open={pendingDeleteIds != null}
        count={pendingDeleteIds?.length ?? 0}
        noun="student"
        busy={deleting}
        onCancel={() => {
          if (!deleting) setPendingDeleteIds(null);
        }}
        onConfirm={() => void confirmDelete()}
      />
    </div>
  );
};

const InfoChip = ({ label, value }: { label: string; value: string }) => (
  <div className="rounded-lg border border-slate-200 bg-white px-3 py-2">
    <p className="text-[10px] font-semibold uppercase tracking-[0.12em] text-slate-400">{label}</p>
    <p className="mt-0.5 font-medium capitalize text-slate-900">{value}</p>
  </div>
);

export default AdminStudents;
