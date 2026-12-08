import { useCallback, useEffect, useMemo, useState } from 'react';
import { Download, MessageCircle, RefreshCw, Send, X } from 'lucide-react';
import toast from 'react-hot-toast';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { formatINR } from '@/components/student-projects/data';
import { ApiError } from '@/lib/api';
import {
  downloadAdminInvoice,
  exportAdminEnrollmentsCsv,
  fetchAdminEnrollment,
  fetchAdminEnrollments,
  resendAdminInvoice,
  updateAdminEnrollment,
  type AdminEnrollment,
} from '@/lib/admin-api';
import { cn } from '@/lib/utils';

const STATUS_OPTIONS = [
  'all',
  'awaiting_payment',
  'paid',
  'in_delivery',
  'delivered',
  'cancelled',
  'intake_submitted',
] as const;

const statusLabel = (status: string) => status.replaceAll('_', ' ');

const AdminStudents = () => {
  const [q, setQ] = useState('');
  const [status, setStatus] = useState<string>('all');
  const [items, setItems] = useState<AdminEnrollment[]>([]);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(true);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [detail, setDetail] = useState<AdminEnrollment | null>(null);
  const [notes, setNotes] = useState('');
  const [busy, setBusy] = useState(false);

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
    <div className="space-y-5">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-emerald-950">Students</h1>
          <p className="mt-1 text-sm text-emerald-900/55">{total} records · intake + payment pipeline</p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button
            type="button"
            variant="outline"
            className="rounded-xl border-emerald-900/10"
            onClick={() => void load()}
          >
            <RefreshCw className="h-4 w-4" aria-hidden />
            Refresh
          </Button>
          <Button
            type="button"
            className="rounded-xl bg-emerald-700 text-white hover:bg-emerald-800"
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
        </div>
      </div>

      <div className="flex flex-wrap gap-2">
        <Input
          value={q}
          onChange={(e) => setQ(e.target.value)}
          placeholder="Search name, email, college, project…"
          className="h-10 max-w-md rounded-xl border-emerald-900/10 bg-white"
        />
        <select
          value={status}
          onChange={(e) => setStatus(e.target.value)}
          className="h-10 rounded-xl border border-emerald-900/10 bg-white px-3 text-sm"
        >
          {STATUS_OPTIONS.map((option) => (
            <option key={option} value={option}>
              {option === 'all' ? 'All statuses' : statusLabel(option)}
            </option>
          ))}
        </select>
      </div>

      <div className="overflow-hidden rounded-2xl border border-emerald-900/10 bg-white">
        <div className="overflow-x-auto">
          <table className="min-w-full text-left text-sm">
            <thead className="bg-emerald-50/80 text-xs uppercase tracking-[0.12em] text-emerald-900/50">
              <tr>
                <th className="px-4 py-3 font-semibold">Student</th>
                <th className="px-4 py-3 font-semibold">Project</th>
                <th className="px-4 py-3 font-semibold">Status</th>
                <th className="px-4 py-3 font-semibold">Amount</th>
                <th className="px-4 py-3 font-semibold">Created</th>
              </tr>
            </thead>
            <tbody>
              {loading ? (
                <tr>
                  <td colSpan={5} className="px-4 py-10 text-center text-emerald-900/50">
                    Loading…
                  </td>
                </tr>
              ) : items.length === 0 ? (
                <tr>
                  <td colSpan={5} className="px-4 py-10 text-center text-emerald-900/50">
                    No students match this filter.
                  </td>
                </tr>
              ) : (
                items.map((item) => (
                  <tr
                    key={item.enrollment_id}
                    className="cursor-pointer border-t border-emerald-900/5 transition hover:bg-emerald-50/50"
                    onClick={() => setSelectedId(item.enrollment_id)}
                  >
                    <td className="px-4 py-3">
                      <p className="font-medium text-emerald-950">{item.student.name}</p>
                      <p className="text-xs text-emerald-900/50">{item.student.email}</p>
                    </td>
                    <td className="px-4 py-3">
                      <p className="font-medium text-emerald-950">{item.project.name}</p>
                      <p className="text-xs text-emerald-900/50">{item.project.code}</p>
                    </td>
                    <td className="px-4 py-3">
                      <span
                        className={cn(
                          'inline-flex rounded-full px-2.5 py-1 text-[11px] font-semibold capitalize',
                          item.status === 'paid' || item.status === 'delivered' || item.status === 'in_delivery'
                            ? 'bg-emerald-100 text-emerald-800'
                            : item.status === 'awaiting_payment'
                              ? 'bg-amber-100 text-amber-800'
                              : 'bg-slate-100 text-slate-700'
                        )}
                      >
                        {statusLabel(item.status)}
                      </span>
                    </td>
                    <td className="px-4 py-3 tabular-nums">
                      {item.amount_paise != null ? formatINR(Math.round(item.amount_paise / 100)) : '—'}
                    </td>
                    <td className="px-4 py-3 text-emerald-900/55">
                      {item.created_at ? new Date(item.created_at).toLocaleDateString('en-IN') : '—'}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      {detail && (
        <div className="fixed inset-0 z-50 flex justify-end bg-emerald-950/20 backdrop-blur-[2px]">
          <button type="button" className="flex-1" aria-label="Close" onClick={() => setSelectedId(null)} />
          <aside className="flex h-full w-full max-w-lg flex-col overflow-y-auto border-l border-emerald-900/10 bg-white shadow-2xl">
            <div className="flex items-start justify-between border-b border-emerald-900/10 px-5 py-4">
              <div>
                <p className="text-xs font-semibold uppercase tracking-[0.14em] text-emerald-900/45">Enrollment</p>
                <h2 className="mt-1 text-xl font-semibold text-emerald-950">{detail.student.name}</h2>
                <p className="text-sm text-emerald-900/55">{detail.project.name}</p>
              </div>
              <button
                type="button"
                className="rounded-lg p-2 text-emerald-900/50 hover:bg-emerald-50"
                onClick={() => setSelectedId(null)}
              >
                <X className="h-4 w-4" aria-hidden />
              </button>
            </div>

            <div className="space-y-5 px-5 py-5 text-sm">
              <section className="space-y-1">
                <p className="text-xs font-semibold uppercase tracking-[0.14em] text-emerald-900/45">Contact</p>
                <p>{detail.student.email}</p>
                <p>{detail.student.phone}</p>
                <p className="text-emerald-900/60">
                  {[detail.student.college, detail.student.course, detail.student.year_or_semester, detail.student.roll_number]
                    .filter(Boolean)
                    .join(' · ')}
                </p>
              </section>

              <section className="space-y-1">
                <p className="text-xs font-semibold uppercase tracking-[0.14em] text-emerald-900/45">Intake</p>
                <p>Team size · {detail.team_size}</p>
                {detail.deadline ? <p>Deadline · {detail.deadline}</p> : null}
                <p>Deliverables · {detail.deliverables?.join(', ') || '—'}</p>
                {detail.customizations ? <p className="whitespace-pre-wrap">{detail.customizations}</p> : null}
                {detail.notes ? <p className="whitespace-pre-wrap text-emerald-900/70">{detail.notes}</p> : null}
              </section>

              <section className="space-y-1">
                <p className="text-xs font-semibold uppercase tracking-[0.14em] text-emerald-900/45">Payment</p>
                <p className="capitalize">{statusLabel(detail.status)}</p>
                <p>
                  {detail.amount_paise != null ? formatINR(Math.round(detail.amount_paise / 100)) : '—'}
                  {detail.receipt ? ` · ${detail.receipt}` : ''}
                </p>
                {detail.razorpay_order_id ? <p className="break-all font-mono text-xs">{detail.razorpay_order_id}</p> : null}
              </section>

              <section className="space-y-2">
                <p className="text-xs font-semibold uppercase tracking-[0.14em] text-emerald-900/45">Pipeline</p>
                <div className="flex flex-wrap gap-2">
                  {['in_delivery', 'delivered', 'cancelled'].map((next) => (
                    <button
                      key={next}
                      type="button"
                      disabled={busy || detail.status === next}
                      onClick={() => void setPipeline(next)}
                      className="rounded-full border border-emerald-900/10 px-3 py-1.5 text-xs font-semibold capitalize text-emerald-900 hover:bg-emerald-50 disabled:opacity-40"
                    >
                      {statusLabel(next)}
                    </button>
                  ))}
                </div>
              </section>

              <section className="space-y-2">
                <p className="text-xs font-semibold uppercase tracking-[0.14em] text-emerald-900/45">Internal notes</p>
                <Textarea value={notes} onChange={(e) => setNotes(e.target.value)} rows={4} className="rounded-xl" />
                <Button
                  type="button"
                  disabled={busy}
                  className="rounded-xl bg-emerald-700 text-white hover:bg-emerald-800"
                  onClick={() => void saveNotes()}
                >
                  Save notes
                </Button>
              </section>

              <div className="flex flex-wrap gap-2 border-t border-emerald-900/10 pt-4">
                {whatsappUrl && (
                  <Button asChild variant="outline" className="rounded-xl">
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
                      className="rounded-xl"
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
                      className="rounded-xl"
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
              </div>
            </div>
          </aside>
        </div>
      )}
    </div>
  );
};

export default AdminStudents;
