import { useCallback, useEffect, useMemo, useState } from 'react';
import { Download, RefreshCw, Send } from 'lucide-react';
import toast from 'react-hot-toast';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { formatINR } from '@/components/student-projects/data';
import { ApiError } from '@/lib/api';
import {
  downloadAdminInvoice,
  exportAdminEnrollmentsCsv,
  fetchAdminEnrollments,
  resendAdminInvoice,
  type AdminEnrollment,
} from '@/lib/admin-api';
import {
  AdminPageHeader,
  AdminPanel,
  Avatar,
  CopyButton,
  StatusBadge,
} from '@/pages/admin/admin-ui';
import { formatWhen } from '@/pages/admin/admin-utils';

const PAID_STATUSES = new Set(['paid', 'in_delivery', 'delivered']);

const AdminPayments = () => {
  const [items, setItems] = useState<AdminEnrollment[]>([]);
  const [q, setQ] = useState('');
  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const data = await fetchAdminEnrollments({ q: q.trim() || undefined, status: 'all' });
      setItems(data.items.filter((item) => PAID_STATUSES.has(item.status) || item.receipt));
    } catch (error) {
      toast.error(error instanceof ApiError ? error.message : 'Could not load payments.');
    } finally {
      setLoading(false);
    }
  }, [q]);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      void load();
    }, 250);
    return () => window.clearTimeout(timer);
  }, [load]);

  const totals = useMemo(() => {
    const revenue = items.reduce((sum, item) => sum + (item.amount_paise ?? 0), 0);
    return {
      count: items.length,
      revenueInr: Math.round(revenue / 100),
    };
  }, [items]);

  return (
    <div className="space-y-6">
      <AdminPageHeader
        eyebrow="Finance"
        title="Payments & invoices"
        description="Paid enrollments with receipt IDs, invoice PDF download, and one-click email resend."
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
                void exportAdminEnrollmentsCsv({ q: q.trim() || undefined, status: 'paid' })
                  .then((csv) => {
                    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8' });
                    const url = URL.createObjectURL(blob);
                    const a = document.createElement('a');
                    a.href = url;
                    a.download = 'teamgodevs-payments.csv';
                    a.click();
                    URL.revokeObjectURL(url);
                  })
                  .catch((error) => toast.error(error instanceof ApiError ? error.message : 'Export failed.'));
              }}
            >
              <Download className="h-4 w-4" aria-hidden />
              Export paid CSV
            </Button>
          </>
        }
      />

      <div className="grid gap-3 sm:grid-cols-2">
        <AdminPanel className="p-5">
          <p className="text-xs font-semibold uppercase tracking-[0.14em] text-emerald-900/45">Paid records</p>
          <p className="mt-2 text-3xl font-semibold tabular-nums text-emerald-950">{totals.count}</p>
        </AdminPanel>
        <AdminPanel className="p-5">
          <p className="text-xs font-semibold uppercase tracking-[0.14em] text-emerald-900/45">Collected (filtered)</p>
          <p className="mt-2 text-3xl font-semibold tabular-nums text-emerald-950">{formatINR(totals.revenueInr)}</p>
        </AdminPanel>
      </div>

      <Input
        value={q}
        onChange={(e) => setQ(e.target.value)}
        placeholder="Search receipt, name, email, project…"
        className="h-11 max-w-lg rounded-xl border-emerald-900/10 bg-white"
      />

      <AdminPanel className="overflow-hidden">
        <div className="overflow-x-auto">
          <table className="min-w-full text-left text-sm">
            <thead className="bg-emerald-50/90 text-[11px] uppercase tracking-[0.12em] text-emerald-900/45">
              <tr>
                <th className="px-4 py-3 font-semibold">Student</th>
                <th className="px-4 py-3 font-semibold">Receipt</th>
                <th className="px-4 py-3 font-semibold">Amount</th>
                <th className="px-4 py-3 font-semibold">Status</th>
                <th className="px-4 py-3 font-semibold">Paid</th>
                <th className="px-4 py-3 font-semibold">Actions</th>
              </tr>
            </thead>
            <tbody>
              {loading ? (
                <tr>
                  <td colSpan={6} className="px-4 py-12 text-center text-emerald-900/45">
                    Loading payments…
                  </td>
                </tr>
              ) : items.length === 0 ? (
                <tr>
                  <td colSpan={6} className="px-4 py-12 text-center text-emerald-900/45">
                    No paid enrollments yet.
                  </td>
                </tr>
              ) : (
                items.map((item) => (
                  <tr key={item.enrollment_id} className="border-t border-emerald-900/5">
                    <td className="px-4 py-3">
                      <div className="flex items-center gap-3">
                        <Avatar name={item.student.name} />
                        <div>
                          <p className="font-semibold text-emerald-950">{item.student.name}</p>
                          <p className="text-xs text-emerald-900/45">{item.project.name}</p>
                        </div>
                      </div>
                    </td>
                    <td className="px-4 py-3">
                      <div className="flex items-center gap-2">
                        <span className="font-mono text-xs text-emerald-900">{item.receipt ?? '—'}</span>
                        {item.receipt ? <CopyButton value={item.receipt} label="ID" /> : null}
                      </div>
                    </td>
                    <td className="px-4 py-3 font-medium tabular-nums">
                      {item.amount_paise != null ? formatINR(Math.round(item.amount_paise / 100)) : '—'}
                    </td>
                    <td className="px-4 py-3">
                      <StatusBadge status={item.status} />
                    </td>
                    <td className="px-4 py-3 text-emerald-900/55">{formatWhen(item.paid_at)}</td>
                    <td className="px-4 py-3">
                      <div className="flex flex-wrap gap-1.5">
                        <Button
                          type="button"
                          size="sm"
                          variant="outline"
                          className="h-8 rounded-lg"
                          disabled={busyId === item.enrollment_id || !item.razorpay_order_id}
                          onClick={() => {
                            setBusyId(item.enrollment_id);
                            void downloadAdminInvoice(item.enrollment_id)
                              .then((blob) => {
                                const url = URL.createObjectURL(blob);
                                const a = document.createElement('a');
                                a.href = url;
                                a.download = `invoice-${item.receipt ?? item.enrollment_id}.pdf`;
                                a.click();
                                URL.revokeObjectURL(url);
                              })
                              .catch((error) =>
                                toast.error(error instanceof ApiError ? error.message : 'Download failed.')
                              )
                              .finally(() => setBusyId(null));
                          }}
                        >
                          <Download className="h-3.5 w-3.5" aria-hidden />
                          PDF
                        </Button>
                        <Button
                          type="button"
                          size="sm"
                          variant="outline"
                          className="h-8 rounded-lg"
                          disabled={busyId === item.enrollment_id || !item.razorpay_order_id}
                          onClick={() => {
                            setBusyId(item.enrollment_id);
                            void resendAdminInvoice(item.enrollment_id)
                              .then(() => toast.success('Invoice resent'))
                              .catch((error) =>
                                toast.error(error instanceof ApiError ? error.message : 'Resend failed.')
                              )
                              .finally(() => setBusyId(null));
                          }}
                        >
                          <Send className="h-3.5 w-3.5" aria-hidden />
                          Email
                        </Button>
                      </div>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </AdminPanel>
    </div>
  );
};

export default AdminPayments;
