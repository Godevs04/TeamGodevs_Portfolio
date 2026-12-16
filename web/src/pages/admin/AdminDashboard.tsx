import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowRight } from 'lucide-react';
import toast from 'react-hot-toast';
import { formatINR } from '@/components/student-projects/data';
import { ApiError } from '@/lib/api';
import {
  bulkDeleteAdminEnrollments,
  deleteAdminEnrollment,
  fetchAdminDashboard,
  type AdminEnrollment,
  type AdminStats,
} from '@/lib/admin-api';
import { ADMIN_PATH } from '@/lib/features';
import { AdminPageHeader, AdminPanel, Avatar, StatusBadge } from '@/pages/admin/admin-ui';
import {
  AdminBulkDeleteBar,
  AdminDeleteConfirm,
  AdminRowDeleteButton,
  AdminSelectCheckbox,
  useAdminSelection,
} from '@/pages/admin/admin-delete-ui';
import { formatWhen } from '@/pages/admin/admin-utils';

type Kpi = {
  label: string;
  value: string;
  hint: string;
};

const emptyStats = (): AdminStats => ({
  total_students: 0,
  awaiting_payment: 0,
  paid: 0,
  in_delivery: 0,
  delivered: 0,
  cancelled: 0,
  today_intakes: 0,
  conversion_rate: 0,
  revenue_mtd_paise: 0,
  revenue_all_paise: 0,
  academic_total: 0,
  academic_awaiting_advance: 0,
  academic_active: 0,
  academic_advance_paise: 0,
  recent: [],
});

const normalizeStats = (raw: Partial<AdminStats> | null | undefined): AdminStats => {
  const base = emptyStats();
  if (!raw) return base;
  return {
    total_students: Number(raw.total_students) || 0,
    awaiting_payment: Number(raw.awaiting_payment) || 0,
    paid: Number(raw.paid) || 0,
    in_delivery: Number(raw.in_delivery) || 0,
    delivered: Number(raw.delivered) || 0,
    cancelled: Number(raw.cancelled) || 0,
    today_intakes: Number(raw.today_intakes) || 0,
    conversion_rate: Number(raw.conversion_rate) || 0,
    revenue_mtd_paise: Number(raw.revenue_mtd_paise) || 0,
    revenue_all_paise: Number(raw.revenue_all_paise) || 0,
    academic_total: Number(raw.academic_total) || 0,
    academic_awaiting_advance: Number(raw.academic_awaiting_advance) || 0,
    academic_active: Number(raw.academic_active) || 0,
    academic_advance_paise: Number(raw.academic_advance_paise) || 0,
    recent: Array.isArray(raw.recent) ? (raw.recent as AdminEnrollment[]) : [],
  };
};

const AdminDashboard = () => {
  const [stats, setStats] = useState<AdminStats | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [deleting, setDeleting] = useState(false);
  const [pendingDeleteIds, setPendingDeleteIds] = useState<string[] | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const data = await fetchAdminDashboard();
      setStats(normalizeStats(data.stats));
      setError(null);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Could not load dashboard.');
      setStats(emptyStats());
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const kpi = useMemo<Kpi[]>(() => {
    const s = stats ?? emptyStats();
    return [
      {
        label: 'Total students',
        value: String(s.total_students),
        hint: `${s.today_intakes} intake${s.today_intakes === 1 ? '' : 's'} today`,
      },
      {
        label: 'Awaiting payment',
        value: String(s.awaiting_payment),
        hint: 'Need follow-up',
      },
      {
        label: 'Paid / active',
        value: String(s.paid + s.in_delivery),
        hint: `${s.in_delivery} in delivery`,
      },
      {
        label: 'Delivered',
        value: String(s.delivered),
        hint: `${s.cancelled} cancelled`,
      },
      {
        label: 'Revenue MTD',
        value: formatINR(Math.round(s.revenue_mtd_paise / 100)),
        hint: `All-time ${formatINR(Math.round(s.revenue_all_paise / 100))}`,
      },
      {
        label: 'Academic projects',
        value: String(s.academic_total ?? 0),
        hint: `${s.academic_awaiting_advance ?? 0} awaiting advance · ${s.academic_active ?? 0} active`,
      },
      {
        label: 'Conversion',
        value: `${s.conversion_rate}%`,
        hint: 'Paid ÷ total intakes',
      },
    ];
  }, [stats]);

  const funnel = useMemo(() => {
    const s = stats ?? emptyStats();
    return [
      { label: 'Intake', value: s.total_students },
      { label: 'Awaiting', value: s.awaiting_payment },
      { label: 'Paid', value: s.paid },
      { label: 'Delivery', value: s.in_delivery },
      { label: 'Done', value: s.delivered },
    ];
  }, [stats]);

  const funnelMax = Math.max(...funnel.map((item) => item.value), 1);
  const recent = stats?.recent ?? [];
  const visibleIds = useMemo(() => recent.map((item) => item.enrollment_id), [recent]);
  const selection = useAdminSelection(visibleIds);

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
      selection.clear();
      setPendingDeleteIds(null);
      await load();
    } catch (error) {
      toast.error(error instanceof ApiError ? error.message : 'Could not delete student records.');
    } finally {
      setDeleting(false);
    }
  };

  return (
    <div className="space-y-5">
      <AdminPageHeader
        eyebrow="Overview"
        title="Dashboard"
        description="A live pulse of student intakes, payment conversion, and delivery workload."
        actions={
          <>
            <Link
              to={`${ADMIN_PATH}/pipeline`}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
            >
              Open pipeline
            </Link>
            <Link
              to={`${ADMIN_PATH}/academic`}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
            >
              Academic
            </Link>
            <Link
              to={`${ADMIN_PATH}/students`}
              className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-700 px-3 py-2 text-sm font-medium text-white hover:bg-emerald-800"
            >
              Manage students
              <ArrowRight className="h-4 w-4" aria-hidden />
            </Link>
          </>
        }
      />

      {error && <p className="rounded-lg border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-700">{error}</p>}

      <AdminPanel className="overflow-hidden">
        {loading ? (
          <div className="h-80 animate-pulse bg-slate-50" />
        ) : (
          <>
            <div className="grid lg:grid-cols-2">
              <div className="border-b border-slate-200 px-5 py-5 lg:border-b-0 lg:border-r">
                <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-slate-400">
                  {kpi[4]?.label}
                </p>
                <p className="mt-2 text-4xl font-semibold tabular-nums tracking-tight text-slate-900">
                  {kpi[4]?.value}
                </p>
                <p className="mt-2 text-sm text-slate-500">{kpi[4]?.hint}</p>
              </div>
              <div className="px-5 py-5">
                <div className="flex items-end justify-between gap-4">
                  <div>
                    <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-slate-400">
                      {kpi[6]?.label}
                    </p>
                    <p className="mt-2 text-4xl font-semibold tabular-nums tracking-tight text-slate-900">
                      {kpi[6]?.value}
                    </p>
                  </div>
                  <p className="pb-1 text-sm text-slate-500">{kpi[6]?.hint}</p>
                </div>
                <div className="mt-4 h-1.5 overflow-hidden rounded-full bg-slate-100">
                  <div
                    className="h-full rounded-full bg-emerald-600"
                    style={{ width: `${Math.min(100, Math.max(0, stats?.conversion_rate ?? 0))}%` }}
                  />
                </div>
              </div>
            </div>
            <div className="border-t border-slate-200">
              {kpi
                .filter((_, index) => index !== 4 && index !== 6)
                .map((card) => (
                  <div
                    key={card.label}
                    className="flex items-center justify-between gap-4 border-t border-slate-100 px-5 py-3 first:border-t-0"
                  >
                    <div className="min-w-0">
                      <p className="text-sm font-medium text-slate-700">{card.label}</p>
                      <p className="mt-0.5 text-xs text-slate-500 sm:hidden">{card.hint}</p>
                    </div>
                    <div className="shrink-0 text-right">
                      <p className="text-lg font-semibold tabular-nums tracking-tight text-slate-900">{card.value}</p>
                      <p className="mt-0.5 hidden text-xs text-slate-500 sm:block">{card.hint}</p>
                    </div>
                  </div>
                ))}
            </div>
          </>
        )}
      </AdminPanel>

      <AdminPanel className="p-5">
        <div className="flex items-center justify-between gap-3">
          <div>
            <p className="text-[11px] font-semibold uppercase tracking-[0.12em] text-slate-400">Conversion funnel</p>
            <h2 className="mt-1 text-base font-semibold text-slate-900">Where students sit today</h2>
          </div>
        </div>
        <div className="mt-5 grid gap-4 sm:grid-cols-5">
          {funnel.map((step) => (
            <div key={step.label}>
              <div className="mb-1.5 flex items-center justify-between text-sm">
                <span className="font-medium text-slate-700">{step.label}</span>
                <span className="tabular-nums text-slate-500">{step.value}</span>
              </div>
              <div className="h-1.5 overflow-hidden rounded-full bg-slate-100">
                <div
                  className="h-full rounded-full bg-emerald-600"
                  style={{ width: `${Math.max(6, (step.value / funnelMax) * 100)}%` }}
                />
              </div>
            </div>
          ))}
        </div>
      </AdminPanel>

      <div className="space-y-3">
        <div className="flex items-center justify-between gap-3">
          <div>
            <p className="text-[11px] font-semibold uppercase tracking-[0.12em] text-slate-400">Recent activity</p>
            <h2 className="mt-1 text-base font-semibold text-slate-900">Latest enrollments</h2>
          </div>
          <Link to={`${ADMIN_PATH}/students`} className="text-xs font-semibold text-emerald-700 hover:underline">
            View all
          </Link>
        </div>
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
              <thead className="text-[11px] uppercase tracking-[0.12em] text-slate-400">
                <tr>
                  <th className="px-4 py-2.5 font-semibold">
                    <AdminSelectCheckbox
                      checked={selection.allSelected}
                      onCheckedChange={selection.toggleAll}
                      label="Select all recent students"
                    />
                  </th>
                  <th className="px-4 py-2.5 font-semibold">Student</th>
                  <th className="px-4 py-2.5 font-semibold">Project</th>
                  <th className="px-4 py-2.5 font-semibold">Status</th>
                  <th className="px-4 py-2.5 font-semibold">Created</th>
                  <th className="px-4 py-2.5 font-semibold">Actions</th>
                </tr>
              </thead>
              <tbody>
                {recent.length === 0 ? (
                  <tr>
                    <td colSpan={6} className="px-4 py-10 text-center text-slate-500">
                      No enrollments yet.
                    </td>
                  </tr>
                ) : (
                  recent.map((item) => (
                    <tr key={item.enrollment_id} className="border-t border-slate-100 hover:bg-slate-50">
                      <td className="px-4 py-2.5">
                        <AdminSelectCheckbox
                          checked={selection.selectedSet.has(item.enrollment_id)}
                          onCheckedChange={() => selection.toggle(item.enrollment_id)}
                          label={`Select ${item.student.name}`}
                        />
                      </td>
                      <td className="px-4 py-2.5">
                        <Link
                          to={`${ADMIN_PATH}/students?open=${encodeURIComponent(item.enrollment_id)}`}
                          className="flex min-w-0 items-center gap-3"
                        >
                          <Avatar name={item.student.name} />
                          <p className="truncate font-medium text-slate-900">{item.student.name}</p>
                        </Link>
                      </td>
                      <td className="px-4 py-2.5 text-slate-600">{item.project.name}</td>
                      <td className="px-4 py-2.5">
                        <StatusBadge status={item.status} />
                      </td>
                      <td className="whitespace-nowrap px-4 py-2.5 text-slate-500">{formatWhen(item.created_at)}</td>
                      <td className="px-4 py-2.5">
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
      </div>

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

export default AdminDashboard;
