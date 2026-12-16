import { useEffect, useMemo, useState } from 'react';
import { Link, Navigate, Outlet, useLocation, useNavigate } from 'react-router-dom';
import { AnimatePresence, motion, useReducedMotion } from 'framer-motion';
import {
  BookOpen,
  Columns3,
  CreditCard,
  GraduationCap,
  LayoutDashboard,
  LogOut,
  Menu,
  PanelLeftClose,
  PanelLeftOpen,
  Percent,
  Users,
  X,
} from 'lucide-react';
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip';
import { adminLogout, adminMe } from '@/lib/admin-api';
import { ADMIN_PATH } from '@/lib/features';
import { SITE } from '@/lib/site';
import { cn } from '@/lib/utils';

const SIDEBAR_KEY = 'admin-sidebar-collapsed';

const NAV = [
  { to: ADMIN_PATH, label: 'Dashboard', icon: LayoutDashboard, end: true },
  { to: `${ADMIN_PATH}/students`, label: 'Students', icon: Users, end: false },
  { to: `${ADMIN_PATH}/academic`, label: 'Academic', icon: BookOpen, end: false },
  { to: `${ADMIN_PATH}/pipeline`, label: 'Pipeline', icon: Columns3, end: false },
  { to: `${ADMIN_PATH}/payments`, label: 'Payments', icon: CreditCard, end: false },
  { to: `${ADMIN_PATH}/offers`, label: 'Offers', icon: Percent, end: false },
];

const readCollapsed = () => {
  try {
    return window.localStorage.getItem(SIDEBAR_KEY) === '1';
  } catch {
    return false;
  }
};

const NavLink = ({
  item,
  active,
  collapsed,
  onNavigate,
}: {
  item: (typeof NAV)[number];
  active: boolean;
  collapsed: boolean;
  onNavigate?: () => void;
}) => {
  const Icon = item.icon;
  const link = (
    <Link
      to={item.to}
      onClick={onNavigate}
      className={cn(
        'flex items-center gap-2.5 rounded-lg px-2.5 py-2 text-sm font-medium transition-colors',
        collapsed && 'justify-center px-0',
        active ? 'bg-white/10 text-white' : 'text-slate-400 hover:bg-white/5 hover:text-slate-100'
      )}
    >
      <Icon className={cn('h-4 w-4 shrink-0', active ? 'text-emerald-400' : 'text-slate-400')} aria-hidden />
      {!collapsed ? <span>{item.label}</span> : <span className="sr-only">{item.label}</span>}
      {active && !collapsed ? <span className="ml-auto h-1.5 w-1.5 rounded-full bg-emerald-400" /> : null}
    </Link>
  );

  if (!collapsed) return link;

  return (
    <Tooltip>
      <TooltipTrigger asChild>{link}</TooltipTrigger>
      <TooltipContent side="right">{item.label}</TooltipContent>
    </Tooltip>
  );
};

const AdminShell = () => {
  const navigate = useNavigate();
  const location = useLocation();
  const reduceMotion = useReducedMotion();
  const [ready, setReady] = useState(false);
  const [authed, setAuthed] = useState(false);
  const [collapsed, setCollapsed] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);

  useEffect(() => {
    setCollapsed(readCollapsed());
  }, []);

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

  useEffect(() => {
    setMobileOpen(false);
  }, [location.pathname]);

  const pageTitle = useMemo(() => {
    const match = NAV.find((item) =>
      item.end ? location.pathname === item.to : location.pathname.startsWith(item.to)
    );
    return match?.label ?? 'Console';
  }, [location.pathname]);

  const toggleCollapsed = () => {
    setCollapsed((prev) => {
      const next = !prev;
      try {
        window.localStorage.setItem(SIDEBAR_KEY, next ? '1' : '0');
      } catch {
        /* ignore quota / private mode */
      }
      return next;
    });
  };

  if (!ready) {
    return (
      <div className="admin-console flex min-h-screen items-center justify-center text-sm text-slate-500">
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

  const duration = reduceMotion ? 0 : 0.2;
  const sidebarWidth = collapsed ? 72 : 248;

  return (
    <div className="admin-console flex h-dvh overflow-hidden">
      <div className="flex min-h-0 min-w-0 flex-1">
        <motion.aside
          className="hidden h-full shrink-0 flex-col bg-[#111827] text-slate-200 md:flex"
          animate={{ width: sidebarWidth }}
          initial={false}
          transition={{ duration, ease: 'easeOut' }}
        >
          <div className={cn('flex h-14 items-center border-b border-white/10 px-3', collapsed ? 'justify-center' : 'gap-2.5')}>
            <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-md bg-emerald-600 text-white">
              <GraduationCap className="h-4 w-4" aria-hidden />
            </span>
            {!collapsed ? (
              <div className="min-w-0">
                <p className="truncate text-sm font-semibold tracking-tight text-white">{SITE.name}</p>
                <p className="truncate text-[11px] text-slate-400">Admin console</p>
              </div>
            ) : null}
          </div>

          <nav className="flex-1 space-y-0.5 overflow-y-auto px-2 py-3">
            {NAV.map((item) => {
              const active = item.end
                ? location.pathname === item.to
                : location.pathname.startsWith(item.to);
              return <NavLink key={item.to} item={item} active={active} collapsed={collapsed} />;
            })}
          </nav>

          <div className="space-y-1 border-t border-white/10 p-2">
            <button
              type="button"
              className={cn(
                'flex w-full items-center gap-2.5 rounded-lg px-2.5 py-2 text-sm font-medium text-slate-400 transition hover:bg-white/5 hover:text-white',
                collapsed && 'justify-center px-0'
              )}
              onClick={toggleCollapsed}
              aria-label={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
            >
              {collapsed ? <PanelLeftOpen className="h-4 w-4" aria-hidden /> : <PanelLeftClose className="h-4 w-4" aria-hidden />}
              {!collapsed ? 'Collapse' : null}
            </button>
            <button
              type="button"
              className={cn(
                'flex w-full items-center gap-2.5 rounded-lg px-2.5 py-2 text-sm font-medium text-slate-400 transition hover:bg-white/5 hover:text-white',
                collapsed && 'justify-center px-0'
              )}
              onClick={signOut}
            >
              <LogOut className="h-4 w-4" aria-hidden />
              {!collapsed ? 'Sign out' : <span className="sr-only">Sign out</span>}
            </button>
          </div>
        </motion.aside>

        <div className="flex min-h-0 min-w-0 flex-1 flex-col">
          <header className="z-20 flex h-14 shrink-0 items-center justify-between gap-3 border-b border-slate-200 bg-white px-4 md:px-6">
            <div className="flex min-w-0 items-center gap-3">
              <button
                type="button"
                className="inline-flex h-9 w-9 items-center justify-center rounded-lg border border-slate-200 text-slate-700 md:hidden"
                aria-label="Open navigation"
                onClick={() => setMobileOpen(true)}
              >
                <Menu className="h-4 w-4" aria-hidden />
              </button>
              <p className="truncate text-sm font-semibold text-slate-900">{pageTitle}</p>
            </div>
            <button
              type="button"
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-600 transition hover:bg-slate-50"
              onClick={signOut}
            >
              <LogOut className="h-3.5 w-3.5" aria-hidden />
              Sign out
            </button>
          </header>
          <main className="admin-page-enter min-h-0 min-w-0 flex-1 overflow-x-hidden overflow-y-auto px-4 py-5 md:px-6 md:py-6">
            <Outlet />
          </main>
        </div>
      </div>

      <AnimatePresence>
        {mobileOpen ? (
          <motion.div
            className="fixed inset-0 z-40 md:hidden"
            initial={reduceMotion ? false : { opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration }}
          >
            <button
              type="button"
              className="absolute inset-0 bg-slate-950/40"
              aria-label="Close navigation"
              onClick={() => setMobileOpen(false)}
            />
            <motion.aside
              className="absolute inset-y-0 left-0 flex w-[min(20rem,86vw)] flex-col bg-[#111827] text-slate-200 shadow-xl"
              initial={reduceMotion ? false : { x: -24 }}
              animate={{ x: 0 }}
              exit={{ x: reduceMotion ? 0 : -24 }}
              transition={{ duration, ease: 'easeOut' }}
            >
              <div className="flex h-14 items-center justify-between border-b border-white/10 px-4">
                <div className="flex items-center gap-2.5">
                  <span className="flex h-8 w-8 items-center justify-center rounded-md bg-emerald-600 text-white">
                    <GraduationCap className="h-4 w-4" aria-hidden />
                  </span>
                  <p className="text-sm font-semibold text-white">{SITE.name}</p>
                </div>
                <button
                  type="button"
                  className="rounded-md p-2 text-slate-300 hover:bg-white/5"
                  aria-label="Close navigation"
                  onClick={() => setMobileOpen(false)}
                >
                  <X className="h-4 w-4" aria-hidden />
                </button>
              </div>
              <nav className="flex-1 space-y-0.5 overflow-y-auto px-2 py-3">
                {NAV.map((item) => {
                  const active = item.end
                    ? location.pathname === item.to
                    : location.pathname.startsWith(item.to);
                  return (
                    <NavLink
                      key={item.to}
                      item={item}
                      active={active}
                      collapsed={false}
                      onNavigate={() => setMobileOpen(false)}
                    />
                  );
                })}
              </nav>
              <div className="border-t border-white/10 p-2">
                <button
                  type="button"
                  className="flex w-full items-center gap-2.5 rounded-lg px-2.5 py-2 text-sm font-medium text-slate-400 hover:bg-white/5 hover:text-white"
                  onClick={signOut}
                >
                  <LogOut className="h-4 w-4" aria-hidden />
                  Sign out
                </button>
              </div>
            </motion.aside>
          </motion.div>
        ) : null}
      </AnimatePresence>
    </div>
  );
};

export default AdminShell;
