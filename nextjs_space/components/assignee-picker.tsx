'use client';

import { cn } from '@/lib/utils';

type UserOption = {
  id: string;
  name?: string | null;
  login?: string | null;
};

type Props = {
  users: UserOption[];
  value: string[];
  onChange: (ids: string[]) => void;
  disabled?: boolean;
  multiple?: boolean;
  emptyLabel?: string;
  className?: string;
};

/** Single select or multi checkbox list for task executors. */
export function AssigneePicker({
  users,
  value,
  onChange,
  disabled,
  multiple = false,
  emptyLabel,
  className,
}: Props) {
  if (!multiple) {
    return (
      <select
        className={cn(
          'w-full h-10 rounded-lg border border-input bg-background px-3 text-sm disabled:opacity-50 disabled:cursor-not-allowed',
          className,
        )}
        value={value[0] ?? ''}
        onChange={(e) => onChange(e.target.value ? [e.target.value] : [])}
        disabled={disabled}
      >
        <option value="">{emptyLabel ?? '—'}</option>
        {users.map((u) => (
          <option key={u.id} value={u.id}>
            {u.name ?? u.login ?? u.id}
          </option>
        ))}
      </select>
    );
  }

  return (
    <div
      className={cn(
        'max-h-40 overflow-auto rounded-lg border border-input bg-background p-2 space-y-1',
        disabled && 'opacity-50 pointer-events-none',
        className,
      )}
    >
      {users.length === 0 && (
        <p className="text-xs text-muted-foreground px-1 py-1">{emptyLabel ?? '—'}</p>
      )}
      {users.map((u) => {
        const checked = value.includes(u.id);
        return (
          <label
            key={u.id}
            className="flex items-center gap-2 rounded-md px-1.5 py-1 text-sm hover:bg-muted/50 cursor-pointer"
          >
            <input
              type="checkbox"
              checked={checked}
              disabled={disabled}
              onChange={() => {
                if (checked) onChange(value.filter((id) => id !== u.id));
                else onChange([...value, u.id]);
              }}
            />
            <span className="truncate">{u.name ?? u.login ?? u.id}</span>
          </label>
        );
      })}
    </div>
  );
}

/** Resolve assignee users from task payload (join table or legacy field). */
export function resolveTaskAssignees(task: any): { id: string; name?: string; login?: string }[] {
  if (Array.isArray(task?.assignees) && task.assignees.length > 0) {
    return task.assignees
      .map((a: any) => a?.user ?? a)
      .filter((u: any) => u?.id)
      .map((u: any) => ({ id: u.id, name: u.name, login: u.login }));
  }
  if (task?.assignee?.id) {
    return [{ id: task.assignee.id, name: task.assignee.name, login: task.assignee.login }];
  }
  return [];
}
