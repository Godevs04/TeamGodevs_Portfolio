import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowRight } from 'lucide-react';
import { ApiError } from '@/lib/api';
import { fetchAdminDashboard, type AdminStats } from '@/lib/admin-api';
import { ADMIN_PATH } from '@/lib/features';
import { formatINR } from '@/components/student-projects/data';

const AdminDashboard = () => {
  const [stats, setStats] = useState<AdminStats | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    void fetchAdminDashboard()
      .then((data) => setStats(data.stats))
      .catch((err) => setError(err instanceof ApiError ? err.message : 'Could not load dashboard.'));
  }, []);

  const cards = stats
    ? [
        { label: 'Total students', value: String(stats.total_students) },
        { label: 'Awaiting payment', value: String(stats.awaiting_payment) },
        { label: 'Paid', value: String(stats.paid) },
        { label: 'In delivery', value: String(stats.in_delivery) },
        { label: 'Delivered', value: String(stats.delivered) },
        { label: 'Revenue MTD', value: formatINR(Math.round(stats.revenue_mtd_paise / 100)) },
      ]
    : [];

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-emerald-950">Dashboard</h1>
          <p className="mt-1 text-sm text-emerald-900/55">Live snapshot of student intake and payments.</p>
        </div>
        <Link
          to={`${ADMIN_PATH}/students`}
          className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-700 px-3.5 py-2 text-sm font-semibold text-white hover:bg-emerald-800"
        >
          Open students
          <ArrowRight className="h-4 w-4" aria-hidden />
        </Link>
      </div>

      {error && <p className="rounded-2xl bg-red-50 px-4 py-3 text-sm text-red-700">{error}</p>}

      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
        {(stats ? cards : Array.from({ length: 6 })).map((card, index) => (
          <div
            key={stats ? card.label : index}
            className="rounded-2xl border border-emerald-900/10 bg-white p-5 shadow-[0_10px_30px_-24px_rgba(6,78,59,0.4)]"
          >
            <p className="text-xs font-semibold uppercase tracking-[0.14em] text-emerald-900/45">
              {stats ? card.label : 'Loading'}
            </p>
            <p className="mt-3 text-3xl font-semibold tracking-tight text-emerald-950">
              {stats ? card.value : '—'}
            </p>
          </div>
        ))}
      </div>
    </div>
  );
};

export default AdminDashboard;
