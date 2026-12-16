import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { Download, RefreshCw, Send } from 'lucide-react';
import toast from 'react-hot-toast';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { formatINR } from '@/components/student-projects/data';
import { ApiError } from '@/lib/api';
import {
  bulkDeleteAdminAcademicProjects,
  bulkDeleteAdminEnrollments,
  downloadAdminAcademicInvoice,
  downloadAdminInvoice,
  exportAdminAcademicProjectsCsv,
  exportAdminEnrollmentsCsv,
  fetchAdminAcademicProjects,
  fetchAdminEnrollments,
  resendAdminAcademicInvoice,
  resendAdminInvoice,
  type AdminAcademicProject,
  type AdminEnrollment,
} from '@/lib/admin-api';
import { ADMIN_PATH } from '@/lib/features';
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
import { formatWhen } from '@/pages/admin/admin-utils';
import { useAdminLiveRefresh } from '@/hooks/use-admin-live-refresh';

const PAID_STATUSES = new Set(['paid', 'in_delivery', 'delivered']);

type PaymentRow =
  | {
      kind: 'enrollment';
      id: string;
      name: string;
      subtitle: string;
      receipt: string | null;
      amountInr: number | null;
      status: string;
      paidAt: string | null;
      canInvoice: boolean;
    }
  | {
      kind: 'academic';
      id: string;
      name: string;
      subtitle: string;
      receipt: string | null;
      amountInr: number | null;
      status: string;
      paidAt: string | null;
      canInvoice: boolean;
      paymentStatus: string;
    };

const paymentRowKey = (row: PaymentRow) => `${row.kind}:${row.id}`;

const AdminPayments = () => {
  const [enrollments, setEnrollments] = useState<AdminEnrollment[]>([]);
  const [academic, setAcademic] = useState<AdminAcademicProject[]>([]);
  const [q, setQ] = useState('');
  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [pendingDeleteKeys, setPendingDeleteKeys] = useState<string[] | null>(null);

  const load = useCallback(async (opts?: { silent?: boolean }) => {
    if (!opts?.silent) setLoading(true);
    try {
      const [enrollData, academicData] = await Promise.all([
        fetchAdminEnrollments({ q: q.trim() || undefined, status: 'all' }),
        fetchAdminAcademicProjects({ q: q.trim() || undefined, status: 'all' }),
      ]);
      setEnrollments(
        enrollData.items.filter((item) => PAID_STATUSES.has(item.status) || item.receipt)
      );
      setAcademic(
        academicData.items.filter(
          (item) => item.payment.advance_paid || item.payment.amount_received_inr > 0
        )
      );
    } catch (error) {
      if (!opts?.silent) {
        toast.error(error instanceof ApiError ? error.message : 'Could not load payments.');
      }
    } finally {
      if (!opts?.silent) setLoading(false);
    }
  }, [q]);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      void load();
    }, 250);
    return () => window.clearTimeout(timer);
  }, [load]);

  const silentRefresh = useCallback(() => load({ silent: true }), [load]);
  useAdminLiveRefresh(silentRefresh);

  const rows = useMemo((): PaymentRow[] => {
    const enrollRows: PaymentRow[] = enrollments.map((item) => ({
      kind: 'enrollment',
      id: item.enrollment_id,
      name: item.student.name,
      subtitle: item.project.name,
      receipt: item.receipt,
      amountInr: item.amount_paise != null ? Math.round(item.amount_paise / 100) : null,
      status: item.status,
      paidAt: item.paid_at,
      canInvoice: Boolean(item.razorpay_order_id),
    }));
    const academicRows: PaymentRow[] = academic.map((item) => ({
      kind: 'academic',
      id: item.id,
      name: item.student.name,
      subtitle: item.project.title,
      receipt: item.receipt,
      amountInr: item.payment.amount_received_inr,
      status: item.status,
      paidAt: item.advance_paid_at,
      canInvoice: Boolean(item.razorpay_order_id),
      paymentStatus: item.payment.payment_status,
    }));
    return [...enrollRows, ...academicRows].sort((a, b) => {
      const aTime = a.paidAt ? new Date(a.paidAt).getTime() : 0;
      const bTime = b.paidAt ? new Date(b.paidAt).getTime() : 0;
      return bTime - aTime;
    });
  }, [enrollments, academic]);

  const totals = useMemo(() => {
    const revenue = rows.reduce((sum, row) => sum + (row.amountInr ?? 0), 0);
    return {
      count: rows.length,
      revenueInr: revenue,
      academicCount: academic.length,
      enrollCount: enrollments.length,
    };
  }, [rows, academic.length, enrollments.length]);

  const visibleIds = useMemo(() => rows.map(paymentRowKey), [rows]);
  const selection = useAdminSelection(visibleIds);

  const downloadPdf = async (row: PaymentRow) => {
    setBusyId(row.id);
    try {
      const blob =
        row.kind === 'enrollment'
          ? await downloadAdminInvoice(row.id)
          : await downloadAdminAcademicInvoice(row.id);
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `invoice-${row.receipt ?? row.id}.pdf`;
      a.click();
      URL.revokeObjectURL(url);
    } catch (error) {
      toast.error(error instanceof ApiError ? error.message : 'Download failed.');
    } finally {
      setBusyId(null);
    }
  };

  const confirmDelete = async () => {
    if (!pendingDeleteKeys || pendingDeleteKeys.length === 0) return;
    const selectedRows = rows.filter((row) => pendingDeleteKeys.includes(paymentRowKey(row)));
    const enrollmentIds = selectedRows.filter((row) => row.kind === 'enrollment').map((row) => row.id);
    const academicIds = selectedRows.filter((row) => row.kind === 'academic').map((row) => row.id);
    setDeleting(true);
    try {
      if (enrollmentIds.length > 0) await bulkDeleteAdminEnrollments(enrollmentIds);
      if (academicIds.length > 0) await bulkDeleteAdminAcademicProjects(academicIds);
      toast.success(
        selectedRows.length === 1
          ? 'Payment record deleted'
          : `${selectedRows.length} payment records deleted`
      );
      selection.clear();
      setPendingDeleteKeys(null);
      void load();
    } catch (error) {
      toast.error(error instanceof ApiError ? error.message : 'Could not delete payment records.');
    } finally {
      setDeleting(false);
    }
  };

  const resendEmail = async (row: PaymentRow) => {
    setBusyId(row.id);
    try {
      if (row.kind === 'enrollment') await resendAdminInvoice(row.id);
      else await resendAdminAcademicInvoice(row.id);
      toast.success('Invoice resent');
    } catch (error) {
      toast.error(error instanceof ApiError ? error.message : 'Resend failed.');
    } finally {
      setBusyId(null);
    }
  };

  return (
    <div className="space-y-6">
      <AdminPageHeader
        eyebrow="Finance"
        title="Payments & invoices"
        description="Catalog enrollments and college advance payments — receipts, PDF invoices, and email resend."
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
                void Promise.all([
                  exportAdminEnrollmentsCsv({ q: q.trim() || undefined, status: 'paid' }),
                  exportAdminAcademicProjectsCsv({ q: q.trim() || undefined }),
                ])
                  .then(([enrollCsv, academicCsv]) => {
                    const combined = `${enrollCsv.trim()}\n\n# Academic advances\n${academicCsv.trim()}\n`;
                    const blob = new Blob([combined], { type: 'text/csv;charset=utf-8' });
                    const url = URL.createObjectURL(blob);
                    const a = document.createElement('a');
                    a.href = url;
                    a.download = 'teamgodevs-payments.csv';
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

      <div className="grid gap-3 sm:grid-cols-3">
        <AdminPanel className="p-5">
          <p className="text-xs font-semibold uppercase tracking-[0.14em] text-slate-500">
            Paid records
          </p>
          <p className="mt-2 text-3xl font-semibold tabular-nums text-slate-900">{totals.count}</p>
          <p className="mt-1 text-xs text-slate-500">
            {totals.enrollCount} catalog · {totals.academicCount} academic
          </p>
        </AdminPanel>
        <AdminPanel className="p-5">
          <p className="text-xs font-semibold uppercase tracking-[0.14em] text-slate-500">
            Collected (filtered)
          </p>
          <p className="mt-2 text-3xl font-semibold tabular-nums text-slate-900">
            {formatINR(totals.revenueInr)}
          </p>
        </AdminPanel>
        <AdminPanel className="p-5">
          <p className="text-xs font-semibold uppercase tracking-[0.14em] text-slate-500">
            Quick links
          </p>
          <div className="mt-3 flex flex-col gap-1.5 text-sm">
            <Link to={`${ADMIN_PATH}/students`} className="font-semibold text-emerald-700 hover:underline">
              Catalog students →
            </Link>
            <Link to={`${ADMIN_PATH}/academic`} className="font-semibold text-emerald-700 hover:underline">
              Academic projects →
            </Link>
          </div>
        </AdminPanel>
      </div>

      <Input
        value={q}
        onChange={(e) => setQ(e.target.value)}
        placeholder="Search receipt, name, email, project…"
        className="h-11 max-w-lg rounded-lg border-slate-200 bg-white"
      />

      <AdminBulkDeleteBar
        count={selection.selected.length}
        noun="payment record"
        disabled={deleting}
        onDelete={() => setPendingDeleteKeys(selection.selected)}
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
                    label="Select all payment records"
                  />
                </th>
                <th className="px-4 py-2.5 font-semibold">Student</th>
                <th className="px-4 py-2.5 font-semibold">Source</th>
                <th className="px-4 py-2.5 font-semibold">Receipt</th>
                <th className="px-4 py-2.5 text-right font-semibold">Amount</th>
                <th className="px-4 py-2.5 font-semibold">Status</th>
                <th className="px-4 py-2.5 font-semibold">Paid</th>
                <th className="px-4 py-2.5 font-semibold">Actions</th>
              </tr>
            </thead>
            <tbody>
              {loading ? (
                <tr>
                  <td colSpan={8} className="px-4 py-12 text-center text-slate-500">
                    Loading payments…
                  </td>
                </tr>
              ) : rows.length === 0 ? (
                <tr>
                  <td colSpan={8} className="px-4 py-12 text-center text-slate-500">
                    No paid records yet.
                  </td>
                </tr>
              ) : (
                rows.map((row) => (
                  <tr key={`${row.kind}-${row.id}`} className="border-t border-slate-100 hover:bg-slate-50">
                    <td className="px-4 py-2.5">
                      <AdminSelectCheckbox
                        checked={selection.selectedSet.has(paymentRowKey(row))}
                        onCheckedChange={() => selection.toggle(paymentRowKey(row))}
                        label={`Select ${row.name}`}
                      />
                    </td>
                    <td className="px-4 py-2.5">
                      <div className="flex items-center gap-3">
                        <Avatar name={row.name} />
                        <div>
                          <p className="font-semibold text-slate-900">{row.name}</p>
                          <p className="text-xs text-slate-500">{row.subtitle}</p>
                        </div>
                      </div>
                    </td>
                    <td className="px-4 py-2.5">
                      <span
                        className={`inline-flex rounded-full px-2 py-0.5 text-[11px] font-semibold ${
                          row.kind === 'academic'
                            ? 'bg-slate-100 text-slate-700 ring-1 ring-slate-200'
                            : 'bg-slate-100 text-slate-700 ring-1 ring-slate-200'
                        }`}
                      >
                        {row.kind === 'academic' ? 'Academic' : 'Catalog'}
                      </span>
                    </td>
                    <td className="px-4 py-2.5">
                      <div className="flex items-center gap-2">
                        <span className="font-mono text-xs text-slate-700">{row.receipt ?? '—'}</span>
                        {row.receipt ? <CopyButton value={row.receipt} label="ID" /> : null}
                      </div>
                    </td>
                    <td className="px-4 py-2.5 text-right font-medium tabular-nums">
                      {row.amountInr != null ? formatINR(row.amountInr) : '—'}
                    </td>
                    <td className="px-4 py-2.5">
                      <div className="flex flex-wrap gap-1.5">
                        <StatusBadge status={row.status} />
                        {row.kind === 'academic' ? (
                          <StatusBadge status={row.paymentStatus} />
                        ) : null}
                      </div>
                    </td>
                    <td className="whitespace-nowrap px-4 py-2.5 text-slate-500">{formatWhen(row.paidAt)}</td>
                    <td className="px-4 py-2.5">
                      <div className="flex flex-wrap gap-1.5">
                        <Button
                          type="button"
                          size="sm"
                          variant="outline"
                          className="h-8 rounded-lg"
                          disabled={busyId === row.id || !row.canInvoice}
                          onClick={() => void downloadPdf(row)}
                        >
                          <Download className="h-3.5 w-3.5" aria-hidden />
                          PDF
                        </Button>
                        <Button
                          type="button"
                          size="sm"
                          variant="outline"
                          className="h-8 rounded-lg"
                          disabled={busyId === row.id || !row.canInvoice}
                          onClick={() => void resendEmail(row)}
                        >
                          <Send className="h-3.5 w-3.5" aria-hidden />
                          Email
                        </Button>
                        <AdminRowDeleteButton
                          disabled={deleting}
                          onClick={() => setPendingDeleteKeys([paymentRowKey(row)])}
                        />
                      </div>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </AdminPanel>

      <AdminDeleteConfirm
        open={pendingDeleteKeys != null}
        count={pendingDeleteKeys?.length ?? 0}
        noun="payment record"
        busy={deleting}
        onCancel={() => {
          if (!deleting) setPendingDeleteKeys(null);
        }}
        onConfirm={() => void confirmDelete()}
      />
    </div>
  );
};

export default AdminPayments;
