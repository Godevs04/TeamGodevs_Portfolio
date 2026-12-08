import { useState, type FormEvent } from 'react';
import { useNavigate } from 'react-router-dom';
import { ArrowRight, Loader2, Lock, ShieldCheck, Sparkles } from 'lucide-react';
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
    <div className="relative flex min-h-screen items-center justify-center overflow-hidden bg-[#07150f] px-4 py-10">
      <div
        aria-hidden
        className="pointer-events-none absolute inset-0 bg-[radial-gradient(ellipse_at_top,_rgba(16,185,129,0.28),_transparent_55%),radial-gradient(ellipse_at_bottom_right,_rgba(45,212,191,0.16),_transparent_45%)]"
      />
      <div
        aria-hidden
        className="pointer-events-none absolute inset-0 opacity-[0.08] [background-image:linear-gradient(to_right,#fff_1px,transparent_1px),linear-gradient(to_bottom,#fff_1px,transparent_1px)] [background-size:44px_44px]"
      />

      <div className="relative grid w-full max-w-5xl overflow-hidden rounded-[2rem] border border-white/10 bg-white/95 shadow-[0_40px_120px_-40px_rgba(0,0,0,0.65)] lg:grid-cols-[1.05fr_0.95fr]">
        <div className="relative hidden overflow-hidden bg-gradient-to-br from-emerald-950 via-emerald-900 to-teal-800 p-10 text-white lg:flex lg:flex-col lg:justify-between">
          <div>
            <p className="inline-flex items-center gap-1.5 rounded-full bg-white/10 px-3 py-1 text-[11px] font-semibold uppercase tracking-[0.16em] text-emerald-100">
              <Sparkles className="h-3.5 w-3.5" aria-hidden />
              Studio console
            </p>
            <h1 className="mt-6 text-4xl font-semibold tracking-tight">
              Run student projects
              <span className="block text-emerald-200/90">like a product team.</span>
            </h1>
            <p className="mt-4 max-w-sm text-sm leading-relaxed text-emerald-100/75">
              Track intake, payments, delivery, invoices and follow-ups in one calm workspace built for TeamGoDevs.
            </p>
          </div>
          <div className="space-y-3">
            {[
              'Pipeline board for delivery status',
              'Paid invoices with PDF + resend',
              'CSV export and WhatsApp outreach',
            ].map((item) => (
              <div key={item} className="flex items-center gap-2.5 text-sm text-emerald-50/90">
                <ShieldCheck className="h-4 w-4 shrink-0 text-emerald-300" aria-hidden />
                {item}
              </div>
            ))}
          </div>
        </div>

        <div className="p-8 sm:p-10">
          <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-emerald-600/10 text-emerald-700">
            <Lock className="h-5 w-5" aria-hidden />
          </div>
          <h2 className="mt-5 text-center text-2xl font-semibold tracking-tight text-emerald-950">
            Sign in to {SITE.name}
          </h2>
          <p className="mt-2 text-center text-sm text-emerald-900/55">
            Shared studio access for enrollments and payments.
          </p>

          <form onSubmit={(e) => void handleSubmit(e)} className="mt-8 space-y-4">
            <div className="space-y-1.5">
              <Label htmlFor="admin-password" className="text-emerald-950">
                Admin password
              </Label>
              <Input
                id="admin-password"
                type="password"
                autoComplete="current-password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                className="h-12 rounded-xl border-emerald-900/10 bg-[#f3f7f5] text-base"
                disabled={busy}
                placeholder="••••••••••••"
              />
            </div>
            <Button
              type="submit"
              disabled={busy}
              className="h-12 w-full rounded-xl bg-emerald-700 text-white hover:bg-emerald-800"
            >
              {busy ? <Loader2 className="animate-spin" aria-hidden /> : <ArrowRight aria-hidden />}
              {busy ? 'Signing in…' : 'Enter console'}
            </Button>
          </form>
        </div>
      </div>
    </div>
  );
};

export default AdminLogin;
