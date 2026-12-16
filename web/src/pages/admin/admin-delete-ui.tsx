import { useEffect, useMemo, useRef, useState } from 'react';
import { Trash2 } from 'lucide-react';
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@/components/ui/alert-dialog';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';

export function useAdminSelection(visibleIds: string[]) {
  const [selected, setSelected] = useState<string[]>([]);
  const visibleKey = visibleIds.join('|');

  useEffect(() => {
    const visible = new Set(visibleIds);
    setSelected((prev) => prev.filter((id) => visible.has(id)));
    // visibleKey captures list identity without depending on a new array each render.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [visibleKey]);

  const selectedSet = useMemo(() => new Set(selected), [selected]);
  const allSelected = visibleIds.length > 0 && visibleIds.every((id) => selectedSet.has(id));

  const toggle = (id: string) => {
    setSelected((prev) => (prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]));
  };

  const toggleAll = () => {
    setSelected(allSelected ? [] : [...visibleIds]);
  };

  const clear = () => setSelected([]);

  return { selected, selectedSet, allSelected, toggle, toggleAll, clear };
}

export const AdminSelectCheckbox = ({
  checked,
  onCheckedChange,
  label,
}: {
  checked: boolean;
  onCheckedChange: (checked: boolean) => void;
  label: string;
}) => (
  <Checkbox
    checked={checked}
    onCheckedChange={(value) => onCheckedChange(value === true)}
    aria-label={label}
    onClick={(event) => event.stopPropagation()}
    className="border-slate-300 data-[state=checked]:bg-emerald-700"
  />
);

export const AdminBulkDeleteBar = ({
  count,
  noun,
  disabled,
  onDelete,
  onClear,
}: {
  count: number;
  noun: string;
  disabled?: boolean;
  onDelete: () => void;
  onClear: () => void;
}) => {
  if (count === 0) return null;
  const label = count === 1 ? noun : `${noun}s`;
  return (
    <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3">
      <p className="text-sm font-medium text-rose-900">
        {count} {label} selected
      </p>
      <div className="flex flex-wrap gap-2">
        <Button type="button" variant="outline" className="rounded-lg bg-white" onClick={onClear}>
          Clear
        </Button>
        <Button
          type="button"
          disabled={disabled}
          className="rounded-lg bg-rose-700 text-white hover:bg-rose-800"
          onClick={onDelete}
        >
          <Trash2 className="h-4 w-4" aria-hidden />
          Delete selected
        </Button>
      </div>
    </div>
  );
};

export const AdminRowDeleteButton = ({
  disabled,
  onClick,
}: {
  disabled?: boolean;
  onClick: () => void;
}) => (
  <Button
    type="button"
    size="sm"
    variant="outline"
    disabled={disabled}
    className="h-8 rounded-md border-rose-200 bg-white px-2.5 text-rose-700 hover:bg-rose-50"
    onClick={(event) => {
      event.stopPropagation();
      onClick();
    }}
  >
    <Trash2 className="h-3.5 w-3.5" aria-hidden />
    Delete
  </Button>
);

export const AdminDeleteConfirm = ({
  open,
  count,
  noun,
  busy,
  detail,
  onCancel,
  onConfirm,
}: {
  open: boolean;
  count: number;
  noun: string;
  busy?: boolean;
  detail?: string;
  onCancel: () => void;
  onConfirm: () => void;
}) => {
  const lastCount = useRef(count);
  if (count > 0) lastCount.current = count;
  const shownCount = count > 0 ? count : lastCount.current;
  const label = shownCount === 1 ? noun : `${noun}s`;
  return (
  <AlertDialog open={open} onOpenChange={(next) => !next && onCancel()}>
    <AlertDialogContent className="admin-console rounded-xl border-slate-200 bg-white text-slate-900">
      <AlertDialogHeader>
        <AlertDialogTitle>{`Delete ${shownCount} ${label}?`}</AlertDialogTitle>
        <AlertDialogDescription className="text-slate-600">
          {detail ??
            `This permanently removes the selected ${label} from the admin console, including related payment records. It will not come back. Are you sure you want to delete?`}
        </AlertDialogDescription>
      </AlertDialogHeader>
      <AlertDialogFooter>
        <AlertDialogCancel disabled={busy} className="rounded-lg">
          Cancel
        </AlertDialogCancel>
        <AlertDialogAction
          disabled={busy}
          className="rounded-lg bg-rose-700 text-white hover:bg-rose-800"
          onClick={(event) => {
            event.preventDefault();
            onConfirm();
          }}
        >
          {busy ? 'Deleting…' : 'Delete permanently'}
        </AlertDialogAction>
      </AlertDialogFooter>
    </AlertDialogContent>
  </AlertDialog>
  );
};
