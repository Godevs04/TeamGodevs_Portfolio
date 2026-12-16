import { useState, type FormEvent } from 'react';
import { useNavigate } from 'react-router-dom';
import { motion, useReducedMotion } from 'framer-motion';
import { ArrowRight, Loader2, Lock } from 'lucide-react';
import toast from 'react-hot-toast';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { ApiError } from '@/lib/api';
import { adminLogin } from '@/lib/admin-api';
import { ADMIN_PATH } from '@/lib/features';
import { SITE } from '@/lib/site';

const AdminLogin = () => {
  const navigate = useNavigate();
  const reduceMotion = useReducedMotion();
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);

  const handleSubmit = async (event: FormEvent) => {
    event.preventDefault();
    if (!password.trim()) {
      toast.error('Enter the admin password.');
      return;
    }
    setBusy(true);
    try {
      await adminLogin(password);
      toast.success('Welcome back');
      navigate(ADMIN_PATH, { replace: true });
    } catch (error) {
      toast.error(error instanceof ApiError ? error.message : 'Sign-in failed.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="admin-console min-h-screen bg-[#f5f6f8]">
      <div className="grid min-h-screen lg:grid-cols-[minmax(0,0.95fr)_minmax(0,1.05fr)]">
        <div className="hidden flex-col justify-between bg-[#111827] px-12 py-12 text-white lg:flex">
          <div>
            <p className="text-sm font-semibold tracking-tight">{SITE.name}</p>
            <p className="mt-1 text-xs uppercase tracking-[0.16em] text-slate-400">Admin console</p>
          </div>
          <div className="max-w-md">
            <h1 className="text-3xl font-semibold tracking-tight text-white">Operate intake, payments, and delivery from one quiet workspace.</h1>
            <p className="mt-4 text-sm leading-relaxed text-slate-400">
              Review enrollments, collect academic payments, and keep invoices moving without leaving the console.
            </p>
          </div>
          <p className="text-xs text-slate-500">Studio access is limited to the shared admin password.</p>
        </div>

        <div className="flex items-center justify-center px-4 py-10">
          <motion.div
            className="w-full max-w-md rounded-xl border border-slate-200 bg-white p-8"
            initial={reduceMotion ? false : { opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: reduceMotion ? 0 : 0.2 }}
          >
            <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-slate-100 text-slate-700">
              <Lock className="h-4 w-4" aria-hidden />
            </div>
            <h2 className="mt-5 text-2xl font-semibold tracking-tight text-slate-900">Sign in to {SITE.name}</h2>
            <p className="mt-2 text-sm text-slate-500">Shared studio access for enrollments and payments.</p>

            <form onSubmit={(e) => void handleSubmit(e)} className="mt-8 space-y-4">
              <div className="space-y-1.5">
                <Label htmlFor="admin-password" className="text-slate-700">
                  Admin password
                </Label>
                <Input
                  id="admin-password"
                  type="password"
                  autoComplete="current-password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  className="h-11 rounded-lg border-slate-200 bg-white text-base"
                  disabled={busy}
                  placeholder="••••••••••••"
                />
              </div>
              <Button
                type="submit"
                disabled={busy}
                className="h-11 w-full rounded-lg bg-emerald-700 text-white hover:bg-emerald-800"
              >
                {busy ? <Loader2 className="animate-spin" aria-hidden /> : <ArrowRight aria-hidden />}
                {busy ? 'Signing in…' : 'Enter console'}
              </Button>
            </form>
          </motion.div>
        </div>
      </div>
    </div>
  );
};

export default AdminLogin;
