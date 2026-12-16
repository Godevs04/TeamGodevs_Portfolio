import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { RefreshCw } from 'lucide-react';
import toast from 'react-hot-toast';
import { Button } from '@/components/ui/button';
import { formatINR } from '@/components/student-projects/data';
import { ApiError } from '@/lib/api';
import {
  bulkDeleteAdminAcademicProjects,
  bulkDeleteAdminEnrollments,
  fetchAdminAcademicProjects,
  fetchAdminEnrollments,
  updateAdminAcademicProject,
  updateAdminEnrollment,
  type AdminAcademicProject,
  type AdminEnrollment,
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
import { statusLabel } from '@/pages/admin/admin-utils';
import { useAdminLiveRefresh } from '@/hooks/use-admin-live-refresh';

const ENROLL_COLUMNS = [
  { id: 'awaiting_payment', title: 'Awaiting pay', next: ['paid', 'cancelled'] },
  { id: 'paid', title: 'Paid', next: ['in_delivery', 'cancelled'] },
  { id: 'in_delivery', title: 'In delivery', next: ['delivered', 'cancelled'] },
  { id: 'delivered', title: 'Delivered', next: [] },
] as const;

const ACADEMIC_COLUMNS = [
  {
    id: 'awaiting_advance',
    title: 'Awaiting advance',
    match: (s: string) => s === 'awaiting_advance',
    next: ['new', 'cancelled'],
  },
  {
    id: 'on_track',
    title: 'On track',
    match: (s: string) => s === 'new' || s === 'topic_locked',
    next: ['in_progress', 'on_hold', 'cancelled'],
  },
  {
    id: 'in_progress',
    title: 'In progress',
    match: (s: string) =>
      s === 'in_progress' || s === 'first_review' || s === 'second_review' || s === 'on_hold',
    next: ['viva', 'closed', 'cancelled'],
  },
  {
    id: 'viva',
    title: 'Viva',
    match: (s: string) => s === 'viva',
    next: ['closed'],
  },
  {
    id: 'closed',
    title: 'Closed',
    match: (s: string) => s === 'closed' || s === 'cancelled',
    next: [] as string[],
  },
] as const;

const AdminPipeline = () => {
  const [enrollments, setEnrollments] = useState<AdminEnrollment[]>([]);
  const [academic, setAcademic] = useState<AdminAcademicProject[]>([]);
  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [pendingDeleteKeys, setPendingDeleteKeys] = useState<string[] | null>(null);

  const load = useCallback(async (opts?: { silent?: boolean }) => {
    if (!opts?.silent) setLoading(true);
    try {
      const [enrollData, academicData] = await Promise.all([
        fetchAdminEnrollments({ status: 'all' }),
        fetchAdminAcademicProjects({ status: 'all' }),
      ]);
      setEnrollments(enrollData.items);
      setAcademic(academicData.items);
    } catch (error) {
      if (!opts?.silent) {
        toast.error(error instanceof ApiError ? error.message : 'Could not load pipeline.');
      }
    } finally {
      if (!opts?.silent) setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const silentRefresh = useCallback(() => load({ silent: true }), [load]);
  useAdminLiveRefresh(silentRefresh);

  const enrollGrouped = useMemo(() => {
    const map: Record<string, AdminEnrollment[]> = {};
    for (const column of ENROLL_COLUMNS) map[column.id] = [];
    for (const item of enrollments) {
      if (map[item.status]) map[item.status].push(item);
    }
    return map;
  }, [enrollments]);

  const academicGrouped = useMemo(() => {
    const map: Record<string, AdminAcademicProject[]> = {};
    for (const column of ACADEMIC_COLUMNS) map[column.id] = [];
    for (const item of academic) {
      const column = ACADEMIC_COLUMNS.find((c) => c.match(item.status));
      if (column) map[column.id].push(item);
    }
    return map;
  }, [academic]);

  const visibleIds = useMemo(
    () => [
      ...enrollments.map((item) => `enrollment:${item.enrollment_id}`),
      ...academic.map((item) => `academic:${item.id}`),
    ],
    [enrollments, academic]
  );
  const selection = useAdminSelection(visibleIds);

  const confirmDelete = async () => {
    if (!pendingDeleteKeys || pendingDeleteKeys.length === 0) return;
    const enrollmentIds = pendingDeleteKeys
      .filter((key) => key.startsWith('enrollment:'))
      .map((key) => key.slice('enrollment:'.length));
    const academicIds = pendingDeleteKeys
      .filter((key) => key.startsWith('academic:'))
      .map((key) => key.slice('academic:'.length));
    setDeleting(true);
    try {
      if (enrollmentIds.length > 0) await bulkDeleteAdminEnrollments(enrollmentIds);
      if (academicIds.length > 0) await bulkDeleteAdminAcademicProjects(academicIds);
      toast.success(
        pendingDeleteKeys.length === 1
          ? 'Pipeline record deleted'
          : `${pendingDeleteKeys.length} pipeline records deleted`
      );
      selection.clear();
      setPendingDeleteKeys(null);
      void load();
    } catch (error) {
      toast.error(error instanceof ApiError ? error.message : 'Could not delete pipeline records.');
    } finally {
      setDeleting(false);
    }
  };

  const moveEnrollment = async (id: string, next: string) => {
    setBusyId(id);
    try {
      const data = await updateAdminEnrollment(id, { status: next });
      setEnrollments((prev) =>
        prev.map((item) => (item.enrollment_id === id ? data.enrollment : item))
      );
      toast.success(`Moved to ${statusLabel(next)}`);
    } catch (error) {
      toast.error(error instanceof ApiError ? error.message : 'Could not update status.');
    } finally {
      setBusyId(null);
    }
  };

  const moveAcademic = async (id: string, next: string) => {
    const item = academic.find((row) => row.id === id);
    if (
      item &&
      next !== 'awaiting_advance' &&
      next !== 'cancelled' &&
      !item.payment.advance_paid
    ) {
      toast.error('Advance must be paid before moving into the pipeline.');
      return;
    }
    setBusyId(id);
    try {
      const data = await updateAdminAcademicProject(id, { status: next });
      setAcademic((prev) => prev.map((row) => (row.id === id ? data.project : row)));
      toast.success(`Moved to ${statusLabel(next)}`);
    } catch (error) {
      toast.error(error instanceof ApiError ? error.message : 'Could not update status.');
    } finally {
      setBusyId(null);
    }
  };

  return (
    <div className="space-y-8">
      <AdminPageHeader
        eyebrow="Workflow"
        title="Delivery pipeline"
        description="Catalog enrollments and college academic projects — move cards without leaving the board."
        actions={
          <Button
            type="button"
            variant="outline"
            className="rounded-xl border-emerald-900/10 bg-white"
            onClick={() => void load()}
          >
            <RefreshCw className="h-4 w-4" aria-hidden />
            Refresh
          </Button>
        }
      />

      <AdminBulkDeleteBar
        count={selection.selected.length}
        noun="pipeline record"
        disabled={deleting}
        onDelete={() => setPendingDeleteKeys(selection.selected)}
        onClear={selection.clear}
      />

      {loading ? (
        <p className="text-sm text-emerald-900/50">Loading board…</p>
      ) : (
        <>
          <section className="space-y-3">
            <div className="flex items-end justify-between gap-3">
              <div>
                <p className="text-[11px] font-semibold uppercase tracking-[0.16em] text-emerald-700/70">
                  Catalog
                </p>
                <h2 className="text-lg font-semibold text-emerald-950">Student enrollments</h2>
              </div>
              <Link
                to={`${ADMIN_PATH}/students`}
                className="text-xs font-semibold text-emerald-700 hover:underline"
              >
                Open students →
              </Link>
            </div>
            <div className="grid gap-4 xl:grid-cols-4">
              {ENROLL_COLUMNS.map((column) => (
                <AdminPanel key={column.id} className="flex min-h-[22rem] flex-col p-3 sm:p-4">
                  <div className="mb-3 flex items-center justify-between px-1">
                    <div>
                      <p className="text-sm font-semibold text-emerald-950">{column.title}</p>
                      <p className="text-xs text-emerald-900/45">
                        {enrollGrouped[column.id]?.length ?? 0} students
                      </p>
                    </div>
                    <StatusBadge status={column.id} />
                  </div>
                  <div className="flex-1 space-y-2.5 overflow-y-auto">
                    {(enrollGrouped[column.id] ?? []).map((item) => (
                      <div
                        key={item.enrollment_id}
                        className="rounded-2xl border border-emerald-900/8 bg-[#f7fbf9] p-3 shadow-sm"
                      >
                        <div className="flex items-start gap-2.5">
                          <AdminSelectCheckbox
                            checked={selection.selectedSet.has(`enrollment:${item.enrollment_id}`)}
                            onCheckedChange={() => selection.toggle(`enrollment:${item.enrollment_id}`)}
                            label={`Select ${item.student.name}`}
                          />
                          <Avatar name={item.student.name} />
                          <div className="min-w-0 flex-1">
                            <Link
                              to={`${ADMIN_PATH}/students?open=${encodeURIComponent(item.enrollment_id)}`}
                              className="block truncate text-sm font-semibold text-emerald-950 hover:underline"
                            >
                              {item.student.name}
                            </Link>
                            <p className="truncate text-xs text-emerald-900/50">{item.project.name}</p>
                            <p className="mt-1 text-xs font-medium tabular-nums text-emerald-800">
                              {item.amount_paise != null
                                ? formatINR(Math.round(item.amount_paise / 100))
                                : '—'}
                            </p>
                          </div>
                        </div>
                        <div className="mt-3 flex flex-wrap items-center gap-1.5">
                          {column.next.map((next) => (
                            <button
                              key={next}
                              type="button"
                              disabled={busyId === item.enrollment_id}
                              onClick={() => void moveEnrollment(item.enrollment_id, next)}
                              className="rounded-full bg-white px-2.5 py-1 text-[11px] font-semibold capitalize text-emerald-800 ring-1 ring-emerald-900/10 transition hover:bg-emerald-700 hover:text-white disabled:opacity-40"
                            >
                              → {statusLabel(next)}
                            </button>
                          ))}
                          <AdminRowDeleteButton
                            disabled={deleting}
                            onClick={() => setPendingDeleteKeys([`enrollment:${item.enrollment_id}`])}
                          />
                        </div>
                      </div>
                    ))}
                    {(enrollGrouped[column.id] ?? []).length === 0 && (
                      <p className="rounded-2xl border border-dashed border-emerald-900/10 px-3 py-8 text-center text-xs text-emerald-900/40">
                        Empty column
                      </p>
                    )}
                  </div>
                </AdminPanel>
              ))}
            </div>
          </section>

          <section className="space-y-3">
            <div className="flex items-end justify-between gap-3">
              <div>
                <p className="text-[11px] font-semibold uppercase tracking-[0.16em] text-teal-700/70">
                  College
                </p>
                <h2 className="text-lg font-semibold text-emerald-950">Academic projects</h2>
              </div>
              <Link
                to={`${ADMIN_PATH}/academic`}
                className="text-xs font-semibold text-teal-700 hover:underline"
              >
                Open academic →
              </Link>
            </div>
            <div className="grid gap-4 xl:grid-cols-5">
              {ACADEMIC_COLUMNS.map((column) => (
                <AdminPanel key={column.id} className="flex min-h-[22rem] flex-col p-3 sm:p-4">
                  <div className="mb-3 flex items-center justify-between px-1">
                    <div>
                      <p className="text-sm font-semibold text-emerald-950">{column.title}</p>
                      <p className="text-xs text-emerald-900/45">
                        {academicGrouped[column.id]?.length ?? 0} projects
                      </p>
                    </div>
                  </div>
                  <div className="flex-1 space-y-2.5 overflow-y-auto">
                    {(academicGrouped[column.id] ?? []).map((item) => (
                      <div
                        key={item.id}
                        className="rounded-2xl border border-emerald-900/8 bg-[#f7fbf9] p-3 shadow-sm"
                      >
                        <div className="flex items-start gap-2.5">
                          <AdminSelectCheckbox
                            checked={selection.selectedSet.has(`academic:${item.id}`)}
                            onCheckedChange={() => selection.toggle(`academic:${item.id}`)}
                            label={`Select ${item.student.name}`}
                          />
                          <Avatar name={item.student.name} />
                          <div className="min-w-0 flex-1">
                            <Link
                              to={`${ADMIN_PATH}/academic?open=${encodeURIComponent(item.id)}`}
                              className="block truncate text-sm font-semibold text-emerald-950 hover:underline"
                            >
                              {item.student.name}
                            </Link>
                            <p className="truncate text-xs text-emerald-900/50">{item.project.title}</p>
                            <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
                              <StatusBadge status={item.status} />
                              <StatusBadge status={item.payment.payment_status} />
                            </div>
                            <p className="mt-1 text-xs font-medium tabular-nums text-emerald-800">
                              {formatINR(item.payment.amount_received_inr)}
                              {item.payment.amount_agreed_inr != null
                                ? ` / ${formatINR(item.payment.amount_agreed_inr)}`
                                : ''}
                            </p>
                          </div>
                        </div>
                        <div className="mt-3 flex flex-wrap items-center gap-1.5">
                          {column.next.map((next) => {
                            const needsAdvance =
                              next !== 'awaiting_advance' &&
                              next !== 'cancelled' &&
                              !item.payment.advance_paid;
                            return (
                              <button
                                key={next}
                                type="button"
                                disabled={busyId === item.id || needsAdvance}
                                title={
                                  needsAdvance
                                    ? 'Advance must be paid before moving into the pipeline'
                                    : undefined
                                }
                                onClick={() => void moveAcademic(item.id, next)}
                                className="rounded-full bg-white px-2.5 py-1 text-[11px] font-semibold capitalize text-emerald-800 ring-1 ring-emerald-900/10 transition hover:bg-emerald-700 hover:text-white disabled:opacity-40"
                              >
                                → {statusLabel(next)}
                              </button>
                            );
                          })}
                          <AdminRowDeleteButton
                            disabled={deleting}
                            onClick={() => setPendingDeleteKeys([`academic:${item.id}`])}
                          />
                        </div>
                      </div>
                    ))}
                    {(academicGrouped[column.id] ?? []).length === 0 && (
                      <p className="rounded-2xl border border-dashed border-emerald-900/10 px-3 py-8 text-center text-xs text-emerald-900/40">
                        Empty column
                      </p>
                    )}
                  </div>
                </AdminPanel>
              ))}
            </div>
          </section>
        </>
      )}

      <AdminDeleteConfirm
        open={pendingDeleteKeys != null}
        count={pendingDeleteKeys?.length ?? 0}
        noun="pipeline record"
        busy={deleting}
        onCancel={() => {
          if (!deleting) setPendingDeleteKeys(null);
        }}
        onConfirm={() => void confirmDelete()}
      />
    </div>
  );
};

export default AdminPipeline;
