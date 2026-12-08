import { useState, type FormEvent } from 'react';
import { useNavigate } from 'react-router-dom';
import { Loader2, Lock } from 'lucide-react';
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
    <div className="flex min-h-screen items-center justify-center bg-[#f4f7f5] px-4">
      <div className="w-full max-w-md rounded-3xl border border-emerald-900/10 bg-white p-8 shadow-[0_20px_60px_-30px_rgba(6,78,59,0.35)]">
        <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-emerald-600/10 text-emerald-700">
          <Lock className="h-5 w-5" aria-hidden />
        </div>
        <h1 className="mt-5 text-center text-2xl font-semibold tracking-tight text-emerald-950">
          {SITE.name} Admin
        </h1>
        <p className="mt-2 text-center text-sm text-emerald-900/60">
          Student enrollments, payments, and delivery status.
        </p>
        <form onSubmit={(e) => void handleSubmit(e)} className="mt-8 space-y-4">
          <div className="space-y-1.5">
            <Label htmlFor="admin-password" className="text-emerald-950">
              Password
            </Label>
            <Input
              id="admin-password"
              type="password"
              autoComplete="current-password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              className="h-11 rounded-xl border-emerald-900/10 bg-[#f8faf9]"
              disabled={busy}
            />
          </div>
          <Button
            type="submit"
            disabled={busy}
            className="h-11 w-full rounded-xl bg-emerald-700 text-white hover:bg-emerald-800"
          >
            {busy ? <Loader2 className="animate-spin" aria-hidden /> : null}
            {busy ? 'Signing in…' : 'Sign in'}
          </Button>
        </form>
      </div>
    </div>
  );
};

export default AdminLogin;
