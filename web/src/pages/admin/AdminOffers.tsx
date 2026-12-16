import { useCallback, useEffect, useMemo, useState, type FormEvent, type ReactNode } from 'react';
import { Pencil, Plus, RefreshCw, RotateCcw, Trash2 } from 'lucide-react';
import toast from 'react-hot-toast';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { formatINR } from '@/components/student-projects/data';
import { ApiError } from '@/lib/api';
import {
  bulkDeleteAdminReferrals,
  createAdminReferral,
  deleteAdminReferral,
  fetchAdminReferrals,
  updateAdminReferral,
  type AdminReferral,
} from '@/lib/admin-api';
import { cn } from '@/lib/utils';
import {
  AdminBulkDeleteBar,
  AdminDeleteConfirm,
  AdminSelectCheckbox,
  useAdminSelection,
} from '@/pages/admin/admin-delete-ui';
import { AdminPageHeader, AdminPanel, CopyButton } from '@/pages/admin/admin-ui';

type FormState = {
  code: string;
  label: string;
  discountInr: string;
  limit: string;
  headline: string;
  public: boolean;
  active: boolean;
  used: string;
};

const emptyForm = (): FormState => ({
  code: '',
  label: '',
  discountInr: '299',
  limit: '',
  headline: '',
  public: false,
  active: true,
  used: '0',
});

const AdminOffers = () => {
  const [referrals, setReferrals] = useState<AdminReferral[]>([]);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [editingCode, setEditingCode] = useState<string | null>(null);
  const [form, setForm] = useState<FormState>(emptyForm());
  const [showForm, setShowForm] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [pendingDeleteCodes, setPendingDeleteCodes] = useState<string[] | null>(null);
  const visibleIds = useMemo(() => referrals.map((item) => item.code), [referrals]);
  const selection = useAdminSelection(visibleIds);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const data = await fetchAdminReferrals();
      setReferrals(data.referrals);
    } catch (error) {
      toast.error(error instanceof ApiError ? error.message : 'Could not load referral codes.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const openCreate = () => {
    setEditingCode(null);
    setForm(emptyForm());
    setShowForm(true);
  };

  const openEdit = (item: AdminReferral) => {
    setEditingCode(item.code);
    setForm({
      code: item.code,
      label: item.label,
      discountInr: String(item.discount_inr),
      limit: item.limit == null ? '' : String(item.limit),
      headline: item.headline ?? '',
      public: item.public,
      active: item.active,
      used: String(item.used),
    });
    setShowForm(true);
  };

  const handleSubmit = async (event: FormEvent) => {
    event.preventDefault();
    const discountInr = Number(form.discountInr);
    if (!form.label.trim() || !Number.isFinite(discountInr) || discountInr < 1) {
      toast.error('Label and a valid discount (₹) are required.');
      return;
    }
    if (!editingCode && !form.code.trim()) {
      toast.error('Code is required.');
      return;
    }

    const limitRaw = form.limit.trim();
    const limit = limitRaw === '' ? null : Number(limitRaw);
    if (limitRaw !== '' && (!Number.isFinite(limit) || (limit as number) < 1)) {
      toast.error('Limit must be blank (unlimited) or a positive number.');
      return;
    }

    setBusy(true);
    try {
      if (editingCode) {
        const used = Number(form.used);
        await updateAdminReferral(editingCode, {
          label: form.label.trim(),
          discountInr,
          limit,
          headline: form.headline.trim() || null,
          public: form.public,
          active: form.active,
          ...(Number.isFinite(used) && used >= 0 ? { used } : {}),
        });
        toast.success(`Updated ${editingCode}`);
      } else {
        await createAdminReferral({
          code: form.code.trim(),
          label: form.label.trim(),
          discountInr,
          limit,
          headline: form.headline.trim() || null,
          public: form.public,
          active: form.active,
        });
        toast.success('Referral code created');
      }
      setShowForm(false);
      setEditingCode(null);
      setForm(emptyForm());
      await load();
    } catch (error) {
      toast.error(error instanceof ApiError ? error.message : 'Could not save referral.');
    } finally {
      setBusy(false);
    }
  };

  const toggle = async (item: AdminReferral, field: 'active' | 'public') => {
    setBusy(true);
    try {
      await updateAdminReferral(item.code, { [field]: !item[field] });
      await load();
    } catch (error) {
      toast.error(error instanceof ApiError ? error.message : 'Could not update referral.');
    } finally {
      setBusy(false);
    }
  };

  const resetUsed = async (item: AdminReferral) => {
    if (!window.confirm(`Reset used count for ${item.code} to 0?`)) return;
    setBusy(true);
    try {
      await updateAdminReferral(item.code, { used: 0 });
      toast.success(`${item.code} usage reset`);
      await load();
    } catch (error) {
      toast.error(error instanceof ApiError ? error.message : 'Could not reset usage.');
    } finally {
      setBusy(false);
    }
  };

  const confirmDelete = async () => {
    if (!pendingDeleteCodes || pendingDeleteCodes.length === 0) return;
    setDeleting(true);
    try {
      if (pendingDeleteCodes.length === 1) {
        await deleteAdminReferral(pendingDeleteCodes[0]);
      } else {
        await bulkDeleteAdminReferrals(pendingDeleteCodes);
      }
      toast.success(
        pendingDeleteCodes.length === 1
          ? `${pendingDeleteCodes[0]} deleted`
          : `${pendingDeleteCodes.length} referral codes deleted`
      );
      selection.clear();
      setPendingDeleteCodes(null);
      await load();
    } catch (error) {
      toast.error(error instanceof ApiError ? error.message : 'Could not delete referral.');
    } finally {
      setDeleting(false);
    }
  };

  return (
    <div className="space-y-6">
      <AdminPageHeader
        eyebrow="Growth"
        title="Referral codes"
        description="Create, edit, pause, and limit every checkout discount from the console — no code deploy needed."
        actions={
          <>
            <Button
              type="button"
              variant="outline"
              className="rounded-xl border-emerald-900/10 bg-white"
              onClick={() => void load()}
            >
              <RefreshCw className="h-4 w-4" aria-hidden />
              Refresh
            </Button>
            <Button
              type="button"
              className="rounded-xl bg-emerald-700 text-white hover:bg-emerald-800"
              onClick={openCreate}
            >
              <Plus className="h-4 w-4" aria-hidden />
              New code
            </Button>
          </>
        }
      />

      {showForm && (
        <AdminPanel className="p-5 sm:p-6">
          <div className="flex items-center justify-between gap-3">
            <h2 className="text-lg font-semibold text-emerald-950">
              {editingCode ? `Edit ${editingCode}` : 'Create referral code'}
            </h2>
            <button
              type="button"
              className="text-xs font-semibold text-emerald-800"
              onClick={() => {
                setShowForm(false);
                setEditingCode(null);
              }}
            >
              Cancel
            </button>
          </div>
          <form onSubmit={(e) => void handleSubmit(e)} className="mt-4 grid gap-4 sm:grid-cols-2">
            <Field label="Code *">
              <Input
                value={form.code}
                disabled={Boolean(editingCode) || busy}
                onChange={(e) => setForm((prev) => ({ ...prev, code: e.target.value.toUpperCase() }))}
                placeholder="GOCAMPUS500"
                className="rounded-xl"
                maxLength={40}
              />
            </Field>
            <Field label="Discount ₹ *">
              <Input
                type="number"
                min={1}
                value={form.discountInr}
                disabled={busy}
                onChange={(e) => setForm((prev) => ({ ...prev, discountInr: e.target.value }))}
                className="rounded-xl"
              />
            </Field>
            <Field label="Label *">
              <Input
                value={form.label}
                disabled={busy}
                onChange={(e) => setForm((prev) => ({ ...prev, label: e.target.value }))}
                placeholder="Campus partner offer"
                className="rounded-xl"
              />
            </Field>
            <Field label="Usage limit (blank = unlimited)">
              <Input
                type="number"
                min={1}
                value={form.limit}
                disabled={busy}
                onChange={(e) => setForm((prev) => ({ ...prev, limit: e.target.value }))}
                placeholder="e.g. 5"
                className="rounded-xl"
              />
            </Field>
            <Field label="Headline (payment banner)">
              <Input
                value={form.headline}
                disabled={busy}
                onChange={(e) => setForm((prev) => ({ ...prev, headline: e.target.value }))}
                placeholder="First 5 students only"
                className="rounded-xl"
              />
            </Field>
            {editingCode ? (
              <Field label="Used slots">
                <Input
                  type="number"
                  min={0}
                  value={form.used}
                  disabled={busy}
                  onChange={(e) => setForm((prev) => ({ ...prev, used: e.target.value }))}
                  className="rounded-xl"
                />
              </Field>
            ) : (
              <div />
            )}
            <label className="flex items-center gap-2 text-sm font-medium text-emerald-950">
              <input
                type="checkbox"
                checked={form.public}
                disabled={busy}
                onChange={(e) => setForm((prev) => ({ ...prev, public: e.target.checked }))}
              />
              Show on payment page
            </label>
            <label className="flex items-center gap-2 text-sm font-medium text-emerald-950">
              <input
                type="checkbox"
                checked={form.active}
                disabled={busy}
                onChange={(e) => setForm((prev) => ({ ...prev, active: e.target.checked }))}
              />
              Active (usable at checkout)
            </label>
            <div className="sm:col-span-2">
              <Button
                type="submit"
                disabled={busy}
                className="rounded-xl bg-emerald-700 text-white hover:bg-emerald-800"
              >
                {busy ? 'Saving…' : editingCode ? 'Save changes' : 'Create code'}
              </Button>
            </div>
          </form>
        </AdminPanel>
      )}

      <AdminBulkDeleteBar
        count={selection.selected.length}
        noun="referral code"
        disabled={deleting}
        onDelete={() => setPendingDeleteCodes(selection.selected)}
        onClear={selection.clear}
      />

      <AdminPanel className="overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full min-w-[860px] table-fixed text-left text-sm">
            <thead className="bg-emerald-50/90 text-[11px] uppercase tracking-[0.12em] text-emerald-900/45">
              <tr>
                <th className="w-[6%] px-4 py-3 font-semibold">
                  <AdminSelectCheckbox
                    checked={selection.allSelected}
                    onCheckedChange={selection.toggleAll}
                    label="Select all referral codes"
                  />
                </th>
                <th className="w-[28%] px-4 py-3 font-semibold">Code</th>
                <th className="w-[12%] px-4 py-3 font-semibold">Discount</th>
                <th className="w-[16%] px-4 py-3 font-semibold">Usage</th>
                <th className="w-[18%] px-4 py-3 font-semibold">Flags</th>
                <th className="w-[20%] px-4 py-3 font-semibold">Actions</th>
              </tr>
            </thead>
            <tbody>
              {loading ? (
                <tr>
                  <td colSpan={6} className="px-4 py-12 text-center text-emerald-900/45">
                    Loading referral codes…
                  </td>
                </tr>
              ) : referrals.length === 0 ? (
                <tr>
                  <td colSpan={6} className="px-4 py-12 text-center text-emerald-900/45">
                    No referral codes yet — create one to get started.
                  </td>
                </tr>
              ) : (
                referrals.map((item) => {
                  const usedPct =
                    item.limit && item.limit > 0 ? Math.round((item.used / item.limit) * 100) : 0;
                  return (
                    <tr key={item.code} className="border-t border-emerald-900/5">
                      <td className="px-4 py-3.5 align-middle">
                        <AdminSelectCheckbox
                          checked={selection.selectedSet.has(item.code)}
                          onCheckedChange={() => selection.toggle(item.code)}
                          label={`Select ${item.code}`}
                        />
                      </td>
                      <td className="px-4 py-3.5 align-middle">
                        <div className="flex min-w-0 items-start justify-between gap-3">
                          <div className="min-w-0">
                            <p className="truncate font-mono text-sm font-semibold text-emerald-950">
                              {item.code}
                            </p>
                            <p className="mt-0.5 truncate text-xs text-emerald-900/55">{item.label}</p>
                            {item.headline ? (
                              <span className="mt-1.5 inline-flex max-w-full truncate rounded-full bg-emerald-50 px-2 py-0.5 text-[11px] font-medium text-emerald-800">
                                {item.headline}
                              </span>
                            ) : null}
                          </div>
                          <CopyButton value={item.code} label="Copy" />
                        </div>
                      </td>
                      <td className="px-4 py-3.5 align-middle font-semibold tabular-nums text-emerald-950">
                        {formatINR(item.discount_inr)}
                      </td>
                      <td className="px-4 py-3.5 align-middle">
                        {item.limit == null ? (
                          <p className="text-emerald-900/60">Unlimited · used {item.used}</p>
                        ) : (
                          <>
                            <p className="tabular-nums text-emerald-950">
                              {item.used}/{item.limit} · {item.remaining ?? 0} left
                            </p>
                            <div className="mt-1.5 h-1.5 w-full max-w-[9rem] overflow-hidden rounded-full bg-emerald-100">
                              <div
                                className="h-full rounded-full bg-emerald-600"
                                style={{ width: `${Math.min(100, Math.max(0, usedPct))}%` }}
                              />
                            </div>
                          </>
                        )}
                      </td>
                      <td className="px-4 py-3.5 align-middle">
                        <div className="flex flex-wrap gap-1.5">
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() => void toggle(item, 'active')}
                            className={cn(
                              'rounded-full px-2.5 py-1 text-[11px] font-semibold',
                              item.active ? 'bg-emerald-100 text-emerald-800' : 'bg-slate-100 text-slate-600'
                            )}
                          >
                            {item.active ? 'Active' : 'Paused'}
                          </button>
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() => void toggle(item, 'public')}
                            className={cn(
                              'rounded-full px-2.5 py-1 text-[11px] font-semibold',
                              item.public ? 'bg-sky-100 text-sky-800' : 'bg-slate-100 text-slate-600'
                            )}
                          >
                            {item.public ? 'On payment page' : 'Hidden'}
                          </button>
                        </div>
                      </td>
                      <td className="px-4 py-3.5 align-middle">
                        <div className="flex flex-nowrap items-center justify-end gap-1.5">
                          <Button
                            type="button"
                            size="sm"
                            variant="outline"
                            className="h-8 min-h-8 rounded-lg border-emerald-900/10 bg-white px-2.5 text-emerald-950 hover:bg-emerald-50"
                            disabled={busy}
                            onClick={() => openEdit(item)}
                          >
                            <Pencil className="h-3.5 w-3.5" aria-hidden />
                            Edit
                          </Button>
                          {item.limit != null && item.used > 0 && (
                            <Button
                              type="button"
                              size="sm"
                              variant="outline"
                              className="h-8 min-h-8 rounded-lg border-emerald-900/10 bg-white px-2.5 text-emerald-950 hover:bg-emerald-50"
                              disabled={busy}
                              onClick={() => void resetUsed(item)}
                              title="Reset used count to 0"
                            >
                              <RotateCcw className="h-3.5 w-3.5" aria-hidden />
                              Reset
                            </Button>
                          )}
                          <Button
                            type="button"
                            size="sm"
                            variant="outline"
                            className="h-8 min-h-8 rounded-lg border-emerald-900/10 bg-white px-2.5 text-rose-700 hover:bg-rose-50"
                            disabled={busy || deleting}
                            onClick={() => setPendingDeleteCodes([item.code])}
                          >
                            <Trash2 className="h-3.5 w-3.5" aria-hidden />
                            Delete
                          </Button>
                        </div>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </AdminPanel>

      <AdminDeleteConfirm
        open={pendingDeleteCodes != null}
        count={pendingDeleteCodes?.length ?? 0}
        noun="referral code"
        detail="This permanently removes the selected referral code from the admin console. It will not come back. Are you sure you want to delete?"
        busy={deleting}
        onCancel={() => {
          if (!deleting) setPendingDeleteCodes(null);
        }}
        onConfirm={() => void confirmDelete()}
      />
    </div>
  );
};

const Field = ({ label, children }: { label: string; children: ReactNode }) => (
  <div className="space-y-1.5">
    <Label className="text-emerald-950">{label}</Label>
    {children}
  </div>
);

export default AdminOffers;
