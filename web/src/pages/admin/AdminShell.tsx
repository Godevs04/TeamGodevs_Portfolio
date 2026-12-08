import { useEffect, useState } from 'react';
import { Link, Navigate, Outlet, useLocation, useNavigate } from 'react-router-dom';
import { GraduationCap, LayoutDashboard, LogOut, Users } from 'lucide-react';
import { adminLogout, adminMe } from '@/lib/admin-api';
import { ADMIN_PATH } from '@/lib/features';
import { SITE } from '@/lib/site';
import { cn } from '@/lib/utils';

const NAV = [
  { to: ADMIN_PATH, label: 'Dashboard', icon: LayoutDashboard, end: true },
  { to: `${ADMIN_PATH}/students`, label: 'Students', icon: Users, end: false },
];

const AdminShell = () => {
  const navigate = useNavigate();
  const location = useLocation();
  const [ready, setReady] = useState(false);
  const [authed, setAuthed] = useState(false);

  useEffect(() => {
    let cancelled = false;
    void adminMe()
      .then((me) => {
        if (cancelled) return;
        setAuthed(Boolean(me.admin));
      })
      .catch(() => {
        if (!cancelled) setAuthed(false);
      })
      .finally(() => {
        if (!cancelled) setReady(true);
      });
    return () => {
      cancelled = true;
    };
  }, [location.pathname]);

  if (!ready) {
    return <div className="flex min-h-screen items-center justify-center bg-[#f4f7f5] text-sm text-emerald-900/60">Loading…</div>;
  }

  if (!authed) {
    return <Navigate to={`${ADMIN_PATH}/login`} replace state={{ from: location.pathname }} />;
  }

  return (
    <div className="min-h-screen bg-[#f4f7f5] text-emerald-950">
      <div className="mx-auto flex min-h-screen max-w-7xl">
        <aside className="hidden w-60 shrink-0 border-r border-emerald-900/10 bg-white/80 px-4 py-6 md:block">
          <div className="flex items-center gap-2 px-2">
            <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-emerald-700 text-white">
              <GraduationCap className="h-4 w-4" aria-hidden />
            </span>
            <div>
              <p className="text-sm font-semibold tracking-tight">{SITE.name}</p>
              <p className="text-[11px] uppercase tracking-[0.14em] text-emerald-900/45">Studio console</p>
            </div>
          </div>
          <nav className="mt-8 space-y-1">
            {NAV.map((item) => {
              const active = item.end
                ? location.pathname === item.to
                : location.pathname.startsWith(item.to);
              const Icon = item.icon;
              return (
                <Link
                  key={item.to}
                  to={item.to}
                  className={cn(
                    'flex items-center gap-2 rounded-xl px-3 py-2.5 text-sm font-medium transition',
                    active ? 'bg-emerald-700 text-white' : 'text-emerald-900/70 hover:bg-emerald-50'
                  )}
                >
                  <Icon className="h-4 w-4" aria-hidden />
                  {item.label}
                </Link>
              );
            })}
          </nav>
          <button
            type="button"
            className="mt-8 flex w-full items-center gap-2 rounded-xl px-3 py-2.5 text-sm font-medium text-emerald-900/60 transition hover:bg-emerald-50"
            onClick={() => {
              void adminLogout().finally(() => navigate(`${ADMIN_PATH}/login`, { replace: true }));
            }}
          >
            <LogOut className="h-4 w-4" aria-hidden />
            Sign out
          </button>
        </aside>

        <div className="flex min-w-0 flex-1 flex-col">
          <header className="flex items-center justify-between border-b border-emerald-900/10 bg-white/70 px-4 py-3 backdrop-blur md:px-8">
            <div className="flex gap-2 md:hidden">
              {NAV.map((item) => (
                <Link
                  key={item.to}
                  to={item.to}
                  className="rounded-lg bg-emerald-50 px-3 py-1.5 text-xs font-semibold text-emerald-800"
                >
                  {item.label}
                </Link>
              ))}
            </div>
            <p className="hidden text-sm text-emerald-900/50 md:block">Student projects operations</p>
            <button
              type="button"
              className="text-xs font-semibold text-emerald-800 md:hidden"
              onClick={() => {
                void adminLogout().finally(() => navigate(`${ADMIN_PATH}/login`, { replace: true }));
              }}
            >
              Sign out
            </button>
          </header>
          <main className="flex-1 px-4 py-6 md:px-8">
            <Outlet />
          </main>
        </div>
      </div>
    </div>
  );
};

export default AdminShell;
