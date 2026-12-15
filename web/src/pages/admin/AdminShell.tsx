import { useEffect, useState } from 'react';
import { Link, Navigate, Outlet, useLocation, useNavigate } from 'react-router-dom';
import {
  BookOpen,
  Columns3,
  CreditCard,
  GraduationCap,
  LayoutDashboard,
  LogOut,
  Percent,
  Users,
} from 'lucide-react';
import { adminLogout, adminMe } from '@/lib/admin-api';
import { ADMIN_PATH } from '@/lib/features';
import { SITE } from '@/lib/site';
import { cn } from '@/lib/utils';

const NAV = [
  { to: ADMIN_PATH, label: 'Dashboard', icon: LayoutDashboard, end: true },
  { to: `${ADMIN_PATH}/students`, label: 'Students', icon: Users, end: false },
  { to: `${ADMIN_PATH}/academic`, label: 'Academic', icon: BookOpen, end: false },
  { to: `${ADMIN_PATH}/pipeline`, label: 'Pipeline', icon: Columns3, end: false },
  { to: `${ADMIN_PATH}/payments`, label: 'Payments', icon: CreditCard, end: false },
  { to: `${ADMIN_PATH}/offers`, label: 'Offers', icon: Percent, end: false },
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
    return (
      <div className="admin-console flex min-h-screen items-center justify-center bg-[#eef5f1] text-sm text-emerald-900/60">
        Loading console…
      </div>
    );
  }

  if (!authed) {
    return <Navigate to={`${ADMIN_PATH}/login`} replace state={{ from: location.pathname }} />;
  }

  const signOut = () => {
    void adminLogout().finally(() => navigate(`${ADMIN_PATH}/login`, { replace: true }));
  };

  return (
    <div className="admin-console min-h-screen bg-[#eef5f1] text-emerald-950">
      <div
        aria-hidden
        className="pointer-events-none fixed inset-0 bg-[radial-gradient(ellipse_at_top_left,_rgba(16,185,129,0.12),_transparent_40%),radial-gradient(ellipse_at_bottom_right,_rgba(13,148,136,0.08),_transparent_35%)]"
      />
      <div className="relative mx-auto flex min-h-screen max-w-[1440px]">
        <aside className="sticky top-0 hidden h-screen w-[17rem] shrink-0 flex-col border-r border-emerald-900/10 bg-white/80 px-4 py-6 backdrop-blur-xl md:flex">
          <div className="flex items-center gap-3 px-2">
            <span className="flex h-10 w-10 items-center justify-center rounded-2xl bg-gradient-to-br from-emerald-600 to-teal-500 text-white shadow-lg shadow-emerald-700/20">
              <GraduationCap className="h-5 w-5" aria-hidden />
            </span>
            <div>
              <p className="text-sm font-semibold tracking-tight">{SITE.name}</p>
              <p className="text-[11px] uppercase tracking-[0.16em] text-emerald-900/40">Ops console</p>
            </div>
          </div>

          <nav className="mt-8 flex-1 space-y-1">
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
                    'group flex items-center gap-2.5 rounded-2xl px-3 py-2.5 text-sm font-medium transition',
                    active
                      ? 'bg-emerald-700 text-white shadow-md shadow-emerald-700/20'
                      : 'text-emerald-900/65 hover:bg-emerald-50 hover:text-emerald-950'
                  )}
                >
                  <Icon className={cn('h-4 w-4', active ? 'text-white' : 'text-emerald-700/70')} aria-hidden />
                  {item.label}
                </Link>
              );
            })}
          </nav>

          <button
            type="button"
            className="mt-4 flex w-full items-center gap-2 rounded-2xl px-3 py-2.5 text-sm font-medium text-emerald-900/55 transition hover:bg-rose-50 hover:text-rose-700"
            onClick={signOut}
          >
            <LogOut className="h-4 w-4" aria-hidden />
            Sign out
          </button>
        </aside>

        <div className="flex min-w-0 flex-1 flex-col">
          <header className="sticky top-0 z-20 flex items-center justify-between gap-3 border-b border-emerald-900/10 bg-white/75 px-4 py-3 backdrop-blur-xl md:px-8">
            <div className="flex min-w-0 items-center gap-2 overflow-x-auto md:hidden">
              {NAV.map((item) => {
                const active = item.end
                  ? location.pathname === item.to
                  : location.pathname.startsWith(item.to);
                return (
                  <Link
                    key={item.to}
                    to={item.to}
                    className={cn(
                      'shrink-0 rounded-full px-3 py-1.5 text-xs font-semibold',
                      active ? 'bg-emerald-700 text-white' : 'bg-emerald-50 text-emerald-800'
                    )}
                  >
                    {item.label}
                  </Link>
                );
              })}
            </div>
            <div className="hidden md:block">
              <p className="text-sm font-medium text-emerald-950">Student project operations</p>
              <p className="text-xs text-emerald-900/45">Intake · payments · delivery · invoices</p>
            </div>
            <button
              type="button"
              className="rounded-full bg-emerald-50 px-3 py-1.5 text-xs font-semibold text-emerald-800 md:hidden"
              onClick={signOut}
            >
              Sign out
            </button>
            <div className="hidden items-center gap-2 md:flex">
              <span className="rounded-full bg-emerald-100 px-2.5 py-1 text-[11px] font-semibold text-emerald-800">
                Live
              </span>
              <span className="text-xs text-emerald-900/45">Studio session</span>
            </div>
          </header>
          <main className="flex-1 px-4 py-6 md:px-8 md:py-8">
            <Outlet />
          </main>
        </div>
      </div>
    </div>
  );
};

export default AdminShell;
