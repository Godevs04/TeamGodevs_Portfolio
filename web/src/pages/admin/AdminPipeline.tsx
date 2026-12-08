import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { RefreshCw } from 'lucide-react';
import toast from 'react-hot-toast';
import { Button } from '@/components/ui/button';
import { formatINR } from '@/components/student-projects/data';
import { ApiError } from '@/lib/api';
import {
  fetchAdminEnrollments,
  updateAdminEnrollment,
  type AdminEnrollment,
} from '@/lib/admin-api';
import { ADMIN_PATH } from '@/lib/features';
import {
  AdminPageHeader,
  AdminPanel,
  Avatar,
  StatusBadge,
} from '@/pages/admin/admin-ui';
import { statusLabel } from '@/pages/admin/admin-utils';

const COLUMNS = [
  { id: 'awaiting_payment', title: 'Awaiting pay', next: ['paid', 'cancelled'] },
  { id: 'paid', title: 'Paid', next: ['in_delivery', 'cancelled'] },
  { id: 'in_delivery', title: 'In delivery', next: ['delivered', 'cancelled'] },
  { id: 'delivered', title: 'Delivered', next: [] },
] as const;

const AdminPipeline = () => {
  const [items, setItems] = useState<AdminEnrollment[]>([]);
  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const data = await fetchAdminEnrollments({ status: 'all', q: undefined });
      setItems(data.items);
    } catch (error) {
      toast.error(error instanceof ApiError ? error.message : 'Could not load pipeline.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const grouped = useMemo(() => {
    const map: Record<string, AdminEnrollment[]> = {};
    for (const column of COLUMNS) map[column.id] = [];
    for (const item of items) {
      if (map[item.status]) map[item.status].push(item);
    }
    return map;
  }, [items]);

  const move = async (id: string, next: string) => {
    setBusyId(id);
    try {
      const data = await updateAdminEnrollment(id, { status: next });
      setItems((prev) => prev.map((item) => (item.enrollment_id === id ? data.enrollment : item)));
      toast.success(`Moved to ${statusLabel(next)}`);
    } catch (error) {
      toast.error(error instanceof ApiError ? error.message : 'Could not update status.');
    } finally {
      setBusyId(null);
    }
  };

  return (
    <div className="space-y-6">
      <AdminPageHeader
        eyebrow="Workflow"
        title="Delivery pipeline"
        description="Move students across awaiting payment → paid → delivery → done without opening each record."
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

      {loading ? (
        <p className="text-sm text-emerald-900/50">Loading board…</p>
      ) : (
        <div className="grid gap-4 xl:grid-cols-4">
          {COLUMNS.map((column) => (
            <AdminPanel key={column.id} className="flex min-h-[28rem] flex-col p-3 sm:p-4">
              <div className="mb-3 flex items-center justify-between px-1">
                <div>
                  <p className="text-sm font-semibold text-emerald-950">{column.title}</p>
                  <p className="text-xs text-emerald-900/45">{grouped[column.id]?.length ?? 0} students</p>
                </div>
                <StatusBadge status={column.id} />
              </div>
              <div className="flex-1 space-y-2.5 overflow-y-auto">
                {(grouped[column.id] ?? []).map((item) => (
                  <div
                    key={item.enrollment_id}
                    className="rounded-2xl border border-emerald-900/8 bg-[#f7fbf9] p-3 shadow-sm"
                  >
                    <div className="flex items-start gap-2.5">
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
                          {item.amount_paise != null ? formatINR(Math.round(item.amount_paise / 100)) : '—'}
                        </p>
                      </div>
                    </div>
                    {column.next.length > 0 && (
                      <div className="mt-3 flex flex-wrap gap-1.5">
                        {column.next.map((next) => (
                          <button
                            key={next}
                            type="button"
                            disabled={busyId === item.enrollment_id}
                            onClick={() => void move(item.enrollment_id, next)}
                            className="rounded-full bg-white px-2.5 py-1 text-[11px] font-semibold capitalize text-emerald-800 ring-1 ring-emerald-900/10 transition hover:bg-emerald-700 hover:text-white disabled:opacity-40"
                          >
                            → {statusLabel(next)}
                          </button>
                        ))}
                      </div>
                    )}
                  </div>
                ))}
                {(grouped[column.id] ?? []).length === 0 && (
                  <p className="rounded-2xl border border-dashed border-emerald-900/10 px-3 py-8 text-center text-xs text-emerald-900/40">
                    Empty column
                  </p>
                )}
              </div>
            </AdminPanel>
          ))}
        </div>
      )}
    </div>
  );
};

export default AdminPipeline;
