'use client';

import { useEffect, useState, useCallback, useMemo } from 'react';
import { useSearchParams, useRouter, usePathname } from 'next/navigation';
import { Card, CardContent } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { FadeIn, Stagger, StaggerItem } from '@/components/ui/animate';
import { Skeleton } from '@/components/ui/skeleton';
import { PageHeader } from '@/components/layouts/page-header';
import { Plus, Search, ListTodo, LayoutList, KanbanSquare, ChevronLeft, ChevronRight } from 'lucide-react';
import { STATUS_KEYS } from '@/lib/i18n/dictionaries';
import { cn } from '@/lib/utils';
import { CreateTaskDialog } from './create-task-dialog';
import { HelpTip } from '@/components/ui/help-tip';
import { Tooltip, TooltipTrigger, TooltipContent } from '@/components/ui/tooltip';
import { TaskCard } from '@/components/task-card';
import { toast } from 'sonner';
import { useTranslation } from '@/context/locale-context';
import { hasAdminAccess } from '@/lib/admin-access';
import { useLiveRefresh } from '@/context/live-updates-context';
import { isTaskDueToday, isTaskOverdue } from '@/lib/date-format';

interface TasksClientProps {
  user: { id: string; role: string; departmentId: string | null; isSuperAdmin?: boolean };
  /** Extra departments whose tasks this user may view (PM grants); their people are offered in the assignee filter. */
  taskViewDepartmentIds?: string[];
}

const KANBAN_STATUS_KEYS = ['TODO', 'NEW', 'IN_PROGRESS', 'REVIEW', 'DONE', 'PROBLEM', 'REJECTED'] as const;
/** Collapsed kanban columns are stored per user (key + user id), so people sharing a browser don't affect each other. */
const COLLAPSED_COLS_KEY = 'taskflow_kanban_collapsed_cols';
const collapsedColsKey = (userId: string) => `${COLLAPSED_COLS_KEY}:${userId}`;

type DeadlineFilter = '' | 'overdue' | 'today';

function matchesSearch(task: any, query: string): boolean {
  if (!query) return true;
  const number = query.replace(/^#/, '');
  if (/^\d+$/.test(number) && String(task?.number) === number) return true;
  return `${task?.title ?? ''} ${task?.description ?? ''}`.toLowerCase().includes(query);
}

function matchesDeadlineFilter(task: any, filter: DeadlineFilter): boolean {
  if (!filter) return true;
  if (filter === 'overdue') return isTaskOverdue(task?.deadline, task?.status);
  return isTaskDueToday(task?.deadline, task?.status);
}

export function TasksClient({ user, taskViewDepartmentIds = [] }: TasksClientProps) {
  const { t, statusLabels } = useTranslation();
  const searchParams = useSearchParams();
  const router = useRouter();
  const pathname = usePathname();
  const [tasks, setTasks] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('');
  const [priorityFilter, setPriorityFilter] = useState('');
  const [assigneeFilter, setAssigneeFilter] = useState('');
  const [departmentFilter, setDepartmentFilter] = useState('');
  const [departments, setDepartments] = useState<{ id: string; name: string }[]>([]);
  const [deadlineFilter, setDeadlineFilter] = useState<DeadlineFilter>('');
  const [assignees, setAssignees] = useState<{ id: string; name: string; departmentId?: string | null }[]>([]);
  const [scope, setScope] = useState(() => searchParams.get('scope') ?? '');
  const [showCreate, setShowCreate] = useState(false);
  const [view, setView] = useState<'list' | 'kanban'>('list');
  const [draggingId, setDraggingId] = useState<string | null>(null);
  const [dragOverCol, setDragOverCol] = useState<string | null>(null);
  const [collapsedCols, setCollapsedCols] = useState<Set<string>>(() => new Set(['DONE']));

  const kanbanColumns = useMemo(
    () => KANBAN_STATUS_KEYS.map((key) => ({ key, label: statusLabels[key] ?? key })),
    [statusLabels]
  );

  useEffect(() => {
    const saved = typeof window !== 'undefined' ? localStorage.getItem('taskflow_tasks_view') : null;
    if (saved === 'list' || saved === 'kanban') setView(saved);
  }, []);

  useEffect(() => {
    // Each user has their own set; with nothing saved yet, only "Done" starts collapsed.
    try {
      const saved = localStorage.getItem(collapsedColsKey(user.id));
      const keys = saved ? JSON.parse(saved) : null;
      setCollapsedCols(Array.isArray(keys) ? new Set(keys.filter((k) => typeof k === 'string')) : new Set(['DONE']));
    } catch {
      setCollapsedCols(new Set(['DONE']));
    }
  }, [user.id]);

  function toggleColumnCollapsed(key: string) {
    setCollapsedCols((prev) => {
      const next = new Set(prev);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      try {
        localStorage.setItem(collapsedColsKey(user.id), JSON.stringify([...next]));
      } catch {}
      return next;
    });
  }

  useEffect(() => {
    fetch('/api/users')
      .then((r) => r.json())
      .then((data) => {
        const list = Array.isArray(data) ? data : [];
        const isAdmin = hasAdminAccess(user);
        // Own department (HEAD and EMPLOYEE alike) plus departments granted for task viewing (PM).
        const visibleDepts = new Set<string>(taskViewDepartmentIds);
        if (user?.departmentId) visibleDepts.add(user.departmentId);
        const options = list
          .filter((u: { id?: string; role?: string; departmentId?: string | null }) => {
            if (!u?.id) return false;
            if (isAdmin) return true;
            return !!u.departmentId && visibleDepts.has(u.departmentId);
          })
          .map((u: { id: string; name: string; departmentId?: string | null }) => ({
            id: u.id,
            name: u.name,
            departmentId: u.departmentId ?? null,
          }))
          .sort((a: { name: string }, b: { name: string }) =>
            a.name.localeCompare(b.name, undefined, { sensitivity: 'base' }),
          );
        setAssignees(options);
      })
      .catch(console.error);
  }, [user, taskViewDepartmentIds]);

  // Department filter: admins see every department; others — own department plus task-view grants.
  const canFilterByDepartment =
    hasAdminAccess(user) || user?.role === 'HEAD' || taskViewDepartmentIds.length > 0;

  useEffect(() => {
    if (!canFilterByDepartment) {
      setDepartments([]);
      return;
    }
    fetch('/api/departments')
      .then((r) => r.json())
      .then((data) => {
        const list = Array.isArray(data) ? data : [];
        const isAdmin = hasAdminAccess(user);
        const visibleDepts = new Set<string>(taskViewDepartmentIds);
        if (user?.departmentId) visibleDepts.add(user.departmentId);
        setDepartments(
          list
            .filter((d: { id?: string }) => !!d?.id && (isAdmin || visibleDepts.has(d.id as string)))
            .map((d: { id: string; name: string }) => ({ id: d.id, name: d.name })),
        );
      })
      .catch(console.error);
  }, [user, taskViewDepartmentIds, canFilterByDepartment]);

  // With a department picked, offer only its people as assignees.
  const assigneeOptions = departmentFilter
    ? assignees.filter((u) => u.departmentId === departmentFilter)
    : assignees;

  function changeDepartmentFilter(next: string) {
    setDepartmentFilter(next);
    if (next && assigneeFilter) {
      const current = assignees.find((u) => u.id === assigneeFilter);
      if (current && current.departmentId !== next) setAssigneeFilter('');
    }
  }

  useEffect(() => {
    const fromUrl = searchParams.get('scope') ?? '';
    setScope((prev) => (prev === fromUrl ? prev : fromUrl));
  }, [searchParams]);

  function changeScope(next: string) {
    setScope(next);
    const params = new URLSearchParams(searchParams.toString());
    if (next) params.set('scope', next);
    else params.delete('scope');
    const qs = params.toString();
    router.replace(qs ? `${pathname}?${qs}` : pathname, { scroll: false });
  }

  const changeView = (v: 'list' | 'kanban') => {
    setView(v);
    try { localStorage.setItem('taskflow_tasks_view', v); } catch {}
  };

  const fetchTasks = useCallback(() => {
    const params = new URLSearchParams();
    // Keep subtasks for personal scopes; otherwise show top-level only.
    if (scope !== 'assigned' && scope !== 'created') params.set('topLevel', 'true');
    if (statusFilter) params.set('status', statusFilter);
    if (priorityFilter) params.set('priority', priorityFilter);
    // "My tasks" already means assignee = me; skip extra assignee filter.
    if (assigneeFilter && scope !== 'assigned') params.set('assigneeId', assigneeFilter);
    if (departmentFilter) params.set('departmentId', departmentFilter);
    if (scope) params.set('scope', scope);
    setLoading(true);
    fetch(`/api/tasks?${params}`)
      .then((r) => r.json())
      .then((data) => setTasks(Array.isArray(data) ? data : []))
      .catch(console.error)
      .finally(() => setLoading(false));
  }, [statusFilter, priorityFilter, assigneeFilter, departmentFilter, scope]);

  useEffect(() => { fetchTasks(); }, [fetchTasks]);

  useLiveRefresh(['tasks'], () => {
    fetchTasks();
  });

  const moveTask = useCallback(async (taskId: string, newStatus: string) => {
    const current = tasks.find((t: any) => t?.id === taskId);
    if (!current || (current?.status ?? '') === newStatus) return;
    const snapshot = tasks;
    setTasks((ts) => ts.map((t: any) => (t?.id === taskId ? { ...t, status: newStatus } : t)));
    try {
      const res = await fetch(`/api/tasks/${taskId}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ status: newStatus }),
      });
      if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        throw new Error(err?.error || t('tasks.statusChangeFailed'));
      }
      const updated = await res.json();
      setTasks((ts) => ts.map((t: any) => (t?.id === taskId ? { ...t, ...updated } : t)));
      toast.success(t('tasks.statusChanged', { status: statusLabels[newStatus] ?? newStatus }));
    } catch (e: any) {
      setTasks(snapshot);
      toast.error(e?.message || t('tasks.statusChangeFailed'));
    }
  }, [tasks, t, statusLabels]);

  const searchQuery = search.trim().toLowerCase();
  const filtered = (tasks ?? []).filter(
    (task: any) => matchesSearch(task, searchQuery) && matchesDeadlineFilter(task, deadlineFilter),
  );

  const canCreate = user?.role === 'ADMIN' || user?.role === 'HEAD' || user?.role === 'EMPLOYEE';
  const hasFilters = !!(
    search || statusFilter || priorityFilter || assigneeFilter || departmentFilter || deadlineFilter || scope
  );
  const isAdminUser = hasAdminAccess(user);
  const isPureAdmin = user?.role === 'ADMIN';
  const isSuperAdminWithDept = !!user?.isSuperAdmin && !!user?.departmentId && !isPureAdmin;

  const myTasksTab = { key: 'assigned', label: t('tasks.scopeAssigned'), hint: t('tasks.scopeAssignedHint') };
  const createdByMeTab = {
    key: 'created',
    label: t('tasks.scopeCreated'),
    hint: t('tasks.scopeCreatedHint'),
  };

  const headScopeTabs = [
    { key: '', label: t('tasks.scopeAll'), hint: t('tasks.scopeAllHint') },
    { key: 'incoming', label: t('tasks.scopeIncoming'), hint: t('tasks.scopeIncomingHint') },
    { key: 'outgoing', label: t('tasks.scopeOutgoing'), hint: t('tasks.scopeOutgoingHint') },
    myTasksTab,
    createdByMeTab,
  ];

  const superAdminScopeTabs = [
    { key: '', label: t('tasks.scopeGlobal'), hint: t('tasks.scopeGlobalHint') },
    { key: 'dept', label: t('tasks.scopeMyDepartment'), hint: t('tasks.scopeAllHint') },
    { key: 'incoming', label: t('tasks.scopeIncoming'), hint: t('tasks.scopeIncomingHint') },
    { key: 'outgoing', label: t('tasks.scopeOutgoing'), hint: t('tasks.scopeOutgoingHint') },
    myTasksTab,
    createdByMeTab,
  ];

  const employeeScopeTabs = [
    {
      key: '',
      label: t('tasks.scopeAll'),
      hint: taskViewDepartmentIds.length > 0
        ? t('tasks.scopeEmployeeAllGrantsHint')
        : t('tasks.scopeEmployeeAllHint'),
    },
    myTasksTab,
    createdByMeTab,
  ];

  const adminScopeTabs = [
    { key: '', label: t('tasks.scopeGlobal'), hint: t('tasks.scopeGlobalHint') },
    myTasksTab,
    createdByMeTab,
  ];

  const scopeTabs =
    user?.role === 'EMPLOYEE' && !isAdminUser
      ? employeeScopeTabs
      : isSuperAdminWithDept
        ? superAdminScopeTabs
        : isAdminUser
          ? adminScopeTabs
          : headScopeTabs;

  const showScopeTabs = true;

  function canDragTask(task: any) {
    if (hasAdminAccess(user)) return true;
    if (user?.role === 'HEAD') {
      return task?.departmentId === user.departmentId || task?.originDepartmentId === user.departmentId;
    }
    return (
      task?.assignee?.id === user?.id ||
      (Array.isArray(task?.assignees) &&
        task.assignees.some((a: any) => (a?.userId ?? a?.user?.id) === user?.id)) ||
      task?.creator?.id === user?.id
    );
  }

  return (
    <div className="space-y-6">
      <FadeIn>
        <PageHeader
          title={t('tasks.title')}
          description={t('tasks.subtitle')}
          tip={<HelpTip text={t('tasks.helpTip')} />}
          actions={
            canCreate ? (
              <Tooltip>
                <TooltipTrigger asChild>
                  <Button onClick={() => setShowCreate(true)} className="gap-2">
                    <Plus className="h-4 w-4" /> {t('tasks.newTask')}
                  </Button>
                </TooltipTrigger>
                <TooltipContent side="left">{t('tasks.newTaskTip')}</TooltipContent>
              </Tooltip>
            ) : undefined
          }
        />
      </FadeIn>

      {showScopeTabs && (
        <div className="flex flex-wrap items-center gap-2">
          {scopeTabs.map((tab) => (
            <Tooltip key={tab.key}>
              <TooltipTrigger asChild>
                <Button
                  size="sm"
                  variant={scope === tab.key ? 'default' : 'outline'}
                  onClick={() => changeScope(tab.key)}
                >
                  {tab.label}
                </Button>
              </TooltipTrigger>
              <TooltipContent side="bottom" className="max-w-xs text-xs">{tab.hint}</TooltipContent>
            </Tooltip>
          ))}
        </div>
      )}

      <div className="flex flex-wrap gap-3">
        <div className="relative flex-1 min-w-[200px]">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
          <Input placeholder={t('tasks.searchPlaceholder')} value={search} onChange={(e) => setSearch(e.target.value)} className="pl-10" />
        </div>
        <select className="h-10 rounded-lg border border-input bg-background px-3 text-sm" value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)}>
          <option value="">{t('tasks.allStatuses')}</option>
          {STATUS_KEYS.map((k) => <option key={k} value={k}>{statusLabels[k]}</option>)}
        </select>
        <select className="h-10 rounded-lg border border-input bg-background px-3 text-sm" value={priorityFilter} onChange={(e) => setPriorityFilter(e.target.value)}>
          <option value="">{t('tasks.allPriorities')}</option>
          {(['LOW', 'MEDIUM', 'HIGH', 'CRITICAL'] as const).map((k) => (
            <option key={k} value={k}>{t(`priority.${k}`)}</option>
          ))}
        </select>
        <select
          className="h-10 max-w-[220px] rounded-lg border border-input bg-background px-3 text-sm disabled:cursor-not-allowed disabled:opacity-60"
          value={scope === 'assigned' ? '' : assigneeFilter}
          disabled={scope === 'assigned'}
          title={scope === 'assigned' ? t('tasks.assigneeFilterDisabledHint') : undefined}
          onChange={(e) => setAssigneeFilter(e.target.value)}
        >
          <option value="">{t('tasks.allAssignees')}</option>
          {assigneeOptions.map((u) => (
            <option key={u.id} value={u.id}>
              {u.name}
            </option>
          ))}
        </select>
        {canFilterByDepartment && departments.length > 0 && (
          <select
            className="h-10 max-w-[220px] rounded-lg border border-input bg-background px-3 text-sm"
            value={departmentFilter}
            onChange={(e) => changeDepartmentFilter(e.target.value)}
          >
            <option value="">{t('tasks.allDepartments')}</option>
            {departments.map((d) => (
              <option key={d.id} value={d.id}>
                {d.name}
              </option>
            ))}
          </select>
        )}
        <select
          className="h-10 rounded-lg border border-input bg-background px-3 text-sm"
          value={deadlineFilter}
          onChange={(e) => setDeadlineFilter(e.target.value as DeadlineFilter)}
        >
          <option value="">{t('tasks.allDeadlines')}</option>
          <option value="overdue">{t('tasks.deadlineOverdue')}</option>
          <option value="today">{t('tasks.deadlineToday')}</option>
        </select>
        <div className="flex items-center rounded-lg border border-input bg-background p-0.5">
          <Tooltip>
            <TooltipTrigger asChild>
              <button
                type="button"
                onClick={() => changeView('list')}
                className={cn(
                  'flex items-center gap-1.5 rounded-md px-3 h-9 text-sm transition-colors',
                  view === 'list' ? 'bg-primary text-primary-foreground' : 'text-muted-foreground hover:text-foreground'
                )}
              >
                <LayoutList className="h-4 w-4" /> {t('tasks.viewList')}
              </button>
            </TooltipTrigger>
            <TooltipContent side="bottom">{t('tasks.viewListTip')}</TooltipContent>
          </Tooltip>
          <Tooltip>
            <TooltipTrigger asChild>
              <button
                type="button"
                onClick={() => changeView('kanban')}
                className={cn(
                  'flex items-center gap-1.5 rounded-md px-3 h-9 text-sm transition-colors',
                  view === 'kanban' ? 'bg-primary text-primary-foreground' : 'text-muted-foreground hover:text-foreground'
                )}
              >
                <KanbanSquare className="h-4 w-4" /> {t('tasks.viewKanban')}
              </button>
            </TooltipTrigger>
            <TooltipContent side="bottom">{t('tasks.viewKanbanTip')}</TooltipContent>
          </Tooltip>
        </div>
      </div>

      {loading ? (
        <div className="space-y-3" aria-busy="true" aria-label={t('common.loading')}>
          {Array.from({ length: 5 }).map((_, i) => (
            <Skeleton key={i} className="h-28 rounded-lg" />
          ))}
        </div>
      ) : (filtered?.length ?? 0) === 0 ? (
        <Card>
          <CardContent className="p-10 text-center">
            <div className="mx-auto mb-3 inline-flex rounded-full bg-primary/10 p-3">
              <ListTodo className="h-6 w-6 text-primary" />
            </div>
            <p className="font-medium">{hasFilters ? t('tasks.emptyFiltered') : t('tasks.emptyNone')}</p>
            <p className="text-sm text-muted-foreground mt-1">
              {hasFilters
                ? t('tasks.emptyFilteredHint')
                : canCreate ? t('tasks.emptyCreateHint') : t('tasks.emptyWaitHint')}
            </p>
            {canCreate && !hasFilters && (
              <Button onClick={() => setShowCreate(true)} className="gap-2 mt-4">
                <Plus className="h-4 w-4" /> {t('tasks.createTask')}
              </Button>
            )}
          </CardContent>
        </Card>
      ) : view === 'list' ? (
        <Stagger staggerDelay={0.03} className="space-y-3">
          {filtered.map((task: any) => (
            <StaggerItem key={task?.id}>
              <TaskCard task={task} />
            </StaggerItem>
          ))}
        </Stagger>
      ) : (
        <div className="space-y-3">
          <p className="text-xs text-muted-foreground">{t('tasks.kanbanDragHint')}</p>
          <div className="flex gap-4 overflow-x-auto pb-4">
            {kanbanColumns.map((col) => {
              const colTasks = filtered.filter((t: any) => (t?.status ?? '') === col.key);
              const isOver = dragOverCol === col.key;
              const collapsed = collapsedCols.has(col.key);

              return (
                <div
                  key={col.key}
                  className={cn(
                    'flex-shrink-0 transition-[width] duration-200',
                    collapsed ? 'w-14' : 'w-72',
                  )}
                >
                  <div className={cn('mb-3 flex items-center gap-1 px-1', collapsed ? 'flex-col gap-2' : 'justify-between')}>
                    {collapsed ? (
                      <>
                        <Tooltip>
                          <TooltipTrigger asChild>
                            <button
                              type="button"
                              onClick={() => toggleColumnCollapsed(col.key)}
                              className="flex w-full flex-col items-center gap-2 rounded-md p-1 text-muted-foreground hover:bg-muted hover:text-foreground"
                              aria-label={t('tasks.kanbanExpandColumn', { name: col.label })}
                            >
                              <ChevronRight className="h-4 w-4" />
                              <span className="text-xs font-semibold [writing-mode:vertical-rl] rotate-180">
                                {col.label}
                              </span>
                              <span className="text-[10px] tabular-nums text-muted-foreground bg-muted rounded-full px-1.5 py-0.5">
                                {colTasks.length}
                              </span>
                            </button>
                          </TooltipTrigger>
                          <TooltipContent side="right" className="max-w-xs text-xs">
                            {t('tasks.kanbanColumnCollapsedHint')}
                          </TooltipContent>
                        </Tooltip>
                      </>
                    ) : (
                      <>
                        <span className="text-sm font-semibold">{col.label}</span>
                        <div className="flex items-center gap-1">
                          <span className="text-xs text-muted-foreground bg-muted rounded-full px-2 py-0.5">
                            {colTasks.length}
                          </span>
                          <Tooltip>
                            <TooltipTrigger asChild>
                              <button
                                type="button"
                                onClick={() => toggleColumnCollapsed(col.key)}
                                className="rounded-md p-1 text-muted-foreground hover:bg-muted hover:text-foreground"
                                aria-label={t('tasks.kanbanCollapseColumn', { name: col.label })}
                              >
                                <ChevronLeft className="h-4 w-4" />
                              </button>
                            </TooltipTrigger>
                            <TooltipContent side="bottom">{t('tasks.kanbanCollapseColumnTip')}</TooltipContent>
                          </Tooltip>
                        </div>
                      </>
                    )}
                  </div>
                  <div
                    onDragOver={(e) => {
                      if (!draggingId) return;
                      e.preventDefault();
                      e.dataTransfer.dropEffect = 'move';
                      if (dragOverCol !== col.key) setDragOverCol(col.key);
                    }}
                    onDragLeave={(e) => {
                      if (!e.currentTarget.contains(e.relatedTarget as Node)) {
                        setDragOverCol((c) => (c === col.key ? null : c));
                      }
                    }}
                    onDrop={(e) => {
                      e.preventDefault();
                      const id = e.dataTransfer.getData('text/plain') || draggingId;
                      setDragOverCol(null);
                      setDraggingId(null);
                      if (id) moveTask(id, col.key);
                    }}
                    className={cn(
                      'rounded-lg transition-colors',
                      collapsed ? 'flex h-16 items-center justify-center p-1' : 'min-h-[120px] space-y-3 p-2',
                      isOver ? 'bg-primary/10 ring-2 ring-primary/40' : 'bg-muted/30',
                    )}
                  >
                    {collapsed ? (
                      <span className="text-[10px] text-muted-foreground" aria-hidden>
                        {isOver ? '↓' : ''}
                      </span>
                    ) : colTasks.length === 0 ? (
                      <p className="py-6 text-center text-xs text-muted-foreground">
                        {isOver ? t('tasks.kanbanDropHere') : t('tasks.kanbanNoTasks')}
                      </p>
                    ) : (
                      colTasks.map((task: any) => (
                        <div key={task?.id} className={cn('transition-opacity', draggingId === task?.id && 'opacity-40')}>
                          <TaskCard
                            task={task}
                            compact
                            hideStatus
                            draggable={canDragTask(task)}
                            onDragStart={(e) => {
                              if (!canDragTask(task)) return;
                              e.dataTransfer.effectAllowed = 'move';
                              e.dataTransfer.setData('text/plain', task?.id ?? '');
                              setDraggingId(task?.id ?? null);
                            }}
                            onDragEnd={() => {
                              setDraggingId(null);
                              setDragOverCol(null);
                            }}
                          />
                        </div>
                      ))
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {showCreate && <CreateTaskDialog user={user} onClose={() => setShowCreate(false)} onCreated={() => { setShowCreate(false); fetchTasks(); }} />}
    </div>
  );
}
