import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  ArrowRight,
  Banknote,
  BookOpen,
  CheckCircle2,
  Clock3,
  PackageCheck,
  Percent,
  TrendingUp,
  Users,
  type LucideIcon,
} from 'lucide-react';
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
import {
  AdminPageHeader,
  AdminPanel,
  Avatar,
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

type KpiCard = {
  label: string;
  value: string;
  hint: string;
  icon: LucideIcon;
  tone: string;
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

  const kpi = useMemo<KpiCard[]>(() => {
    const s = stats ?? emptyStats();
    return [
      {
        label: 'Total students',
        value: String(s.total_students),
        hint: `${s.today_intakes} intake${s.today_intakes === 1 ? '' : 's'} today`,
        icon: Users,
        tone: 'from-emerald-600/15 to-transparent',
      },
      {
        label: 'Awaiting payment',
        value: String(s.awaiting_payment),
        hint: 'Need follow-up',
        icon: Clock3,
        tone: 'from-amber-500/15 to-transparent',
      },
      {
        label: 'Paid / active',
        value: String(s.paid + s.in_delivery),
        hint: `${s.in_delivery} in delivery`,
        icon: CheckCircle2,
        tone: 'from-sky-500/15 to-transparent',
      },
      {
        label: 'Delivered',
        value: String(s.delivered),
        hint: `${s.cancelled} cancelled`,
        icon: PackageCheck,
        tone: 'from-teal-500/15 to-transparent',
      },
      {
        label: 'Revenue MTD',
        value: formatINR(Math.round(s.revenue_mtd_paise / 100)),
        hint: `All-time ${formatINR(Math.round(s.revenue_all_paise / 100))}`,
        icon: Banknote,
        tone: 'from-emerald-500/20 to-transparent',
      },
      {
        label: 'Academic projects',
        value: String(s.academic_total ?? 0),
        hint: `${s.academic_awaiting_advance ?? 0} awaiting advance · ${s.academic_active ?? 0} active`,
        icon: BookOpen,
        tone: 'from-teal-500/15 to-transparent',
      },
      {
        label: 'Conversion',
        value: `${s.conversion_rate}%`,
        hint: 'Paid ÷ total intakes',
        icon: Percent,
        tone: 'from-lime-500/15 to-transparent',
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
    <div className="space-y-6">
      <AdminPageHeader
        eyebrow="Overview"
        title="Dashboard"
        description="A live pulse of student intakes, payment conversion, and delivery workload."
        actions={
          <>
            <Link
              to={`${ADMIN_PATH}/pipeline`}
              className="inline-flex items-center gap-1.5 rounded-xl border border-emerald-900/10 bg-white px-3.5 py-2 text-sm font-semibold text-emerald-900 hover:bg-emerald-50"
            >
              Open pipeline
            </Link>
            <Link
              to={`${ADMIN_PATH}/academic`}
              className="inline-flex items-center gap-1.5 rounded-xl border border-emerald-900/10 bg-white px-3.5 py-2 text-sm font-semibold text-emerald-900 hover:bg-emerald-50"
            >
              Academic
            </Link>
            <Link
              to={`${ADMIN_PATH}/students`}
              className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-700 px-3.5 py-2 text-sm font-semibold text-white shadow-md shadow-emerald-700/20 hover:bg-emerald-800"
            >
              Manage students
              <ArrowRight className="h-4 w-4" aria-hidden />
            </Link>
          </>
        }
      />

      {error && <p className="rounded-2xl bg-rose-50 px-4 py-3 text-sm text-rose-700">{error}</p>}

      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
        {loading
          ? Array.from({ length: 7 }).map((_, index) => (
              <AdminPanel key={index} className="h-32 animate-pulse bg-white/60 p-5">
                <div className="h-full rounded-xl bg-emerald-50/80" />
              </AdminPanel>
            ))
          : kpi.map((card) => {
              const Icon = card.icon;
              return (
                <AdminPanel key={card.label} className={`relative overflow-hidden bg-gradient-to-br ${card.tone} p-5`}>
                  <div className="flex items-start justify-between gap-3">
                    <div>
                      <p className="text-xs font-semibold uppercase tracking-[0.14em] text-emerald-900/45">
                        {card.label}
                      </p>
                      <p className="mt-3 text-3xl font-semibold tracking-tight text-emerald-950">{card.value}</p>
                      <p className="mt-1 text-xs text-emerald-900/50">{card.hint}</p>
                    </div>
                    <span className="flex h-10 w-10 items-center justify-center rounded-2xl bg-white/80 text-emerald-700 shadow-sm">
                      <Icon className="h-4 w-4" aria-hidden />
                    </span>
                  </div>
                </AdminPanel>
              );
            })}
      </div>

      <div className="grid gap-4 xl:grid-cols-[1.1fr_0.9fr]">
        <AdminPanel className="p-5 sm:p-6">
          <div className="flex items-center justify-between gap-3">
            <div>
              <p className="text-xs font-semibold uppercase tracking-[0.14em] text-emerald-900/45">Conversion funnel</p>
              <h2 className="mt-1 text-lg font-semibold text-emerald-950">Where students sit today</h2>
            </div>
            <TrendingUp className="h-5 w-5 text-emerald-600" aria-hidden />
          </div>
          <div className="mt-6 space-y-3">
            {funnel.map((step) => (
              <div key={step.label}>
                <div className="mb-1.5 flex items-center justify-between text-sm">
                  <span className="font-medium text-emerald-950">{step.label}</span>
                  <span className="tabular-nums text-emerald-900/55">{step.value}</span>
                </div>
                <div className="h-2.5 overflow-hidden rounded-full bg-emerald-50">
                  <div
                    className="h-full rounded-full bg-gradient-to-r from-emerald-600 to-teal-400 transition-all"
                    style={{ width: `${Math.max(6, (step.value / funnelMax) * 100)}%` }}
                  />
                </div>
              </div>
            ))}
          </div>
        </AdminPanel>

        <AdminPanel className="p-5 sm:p-6">
          <div className="flex items-center justify-between gap-3">
            <div>
              <p className="text-xs font-semibold uppercase tracking-[0.14em] text-emerald-900/45">Recent activity</p>
              <h2 className="mt-1 text-lg font-semibold text-emerald-950">Latest enrollments</h2>
            </div>
            <Link to={`${ADMIN_PATH}/students`} className="text-xs font-semibold text-emerald-700 hover:underline">
              View all
            </Link>
          </div>
          <div className="mt-5 space-y-3">
            <AdminBulkDeleteBar
              count={selection.selected.length}
              noun="student"
              disabled={deleting}
              onDelete={() => setPendingDeleteIds(selection.selected)}
              onClear={selection.clear}
            />
            {recent.length === 0 ? (
              <p className="rounded-2xl bg-emerald-50/70 px-4 py-8 text-center text-sm text-emerald-900/50">
                No enrollments yet.
              </p>
            ) : (
              recent.map((item) => (
                <div
                  key={item.enrollment_id}
                  className="flex items-center gap-3 rounded-2xl border border-transparent px-2 py-2 transition hover:border-emerald-900/10 hover:bg-emerald-50/70"
                >
                  <AdminSelectCheckbox
                    checked={selection.selectedSet.has(item.enrollment_id)}
                    onCheckedChange={() => selection.toggle(item.enrollment_id)}
                    label={`Select ${item.student.name}`}
                  />
                  <Link
                    to={`${ADMIN_PATH}/students?open=${encodeURIComponent(item.enrollment_id)}`}
                    className="flex min-w-0 flex-1 items-center gap-3"
                  >
                    <Avatar name={item.student.name} />
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-sm font-semibold text-emerald-950">{item.student.name}</p>
                      <p className="truncate text-xs text-emerald-900/50">{item.project.name}</p>
                    </div>
                    <div className="text-right">
                      <StatusBadge status={item.status} />
                      <p className="mt-1 text-[11px] text-emerald-900/40">{formatWhen(item.created_at)}</p>
                    </div>
                  </Link>
                  <AdminRowDeleteButton
                    disabled={deleting}
                    onClick={() => setPendingDeleteIds([item.enrollment_id])}
                  />
                </div>
              ))
            )}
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
