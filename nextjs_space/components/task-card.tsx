'use client';

import { useState } from 'react';
import { Card, CardContent } from '@/components/ui/card';
import {
  Clock,
  Calendar,
  User as UserIcon,
  MessageSquare,
  ListTree,
  Paperclip,
  Building2,
  ChevronDown,
} from 'lucide-react';
import Link from 'next/link';

import { DeadlineDate } from '@/components/deadline-date';
import { formatDateTime, isTaskDueToday, isTaskOverdue } from '@/lib/date-format';
import { Collapsible, CollapsibleContent } from '@/components/ui/collapsible';
import { Tooltip, TooltipTrigger, TooltipContent } from '@/components/ui/tooltip';
import { useTranslation } from '@/context/locale-context';

import { STATUS_COLORS } from '@/lib/constants';
import { getPriorityCardStyles, getPriorityChipStyle } from '@/lib/priority-styles';
import { formatTaskNumber } from '@/lib/task-ref';
import { cn } from '@/lib/utils';

type TaskCardProps = {
  task: any;
  compact?: boolean;
  hideStatus?: boolean;
  draggable?: boolean;
  onDragStart?: (e: React.DragEvent) => void;
  onDragEnd?: (e: React.DragEvent) => void;
};

function MetaItem({
  icon,
  label,
  children,
  truncate = true,
  className,
}: {
  icon: React.ReactNode;
  label: string;
  children: React.ReactNode;
  truncate?: boolean;
  className?: string;
}) {
  return (
    <div className={cn('min-w-0', className)}>
      <span className="mb-0.5 block text-[9px] font-medium uppercase tracking-wider text-muted-foreground/70">
        {label}
      </span>
      <span className="flex items-center gap-1 text-[11px] leading-snug text-foreground/90">
        <span className="shrink-0 text-muted-foreground">{icon}</span>
        <span className={cn(truncate ? 'truncate' : 'whitespace-nowrap tabular-nums')}>{children}</span>
      </span>
    </div>
  );
}

export function TaskCard({
  task,
  compact = false,
  hideStatus = false,
  draggable = false,
  onDragStart,
  onDragEnd,
}: TaskCardProps) {
  const { t, statusLabels, priorityLabels } = useTranslation();
  const [detailsOpen, setDetailsOpen] = useState(false);

  const priority = task?.priority ?? 'MEDIUM';
  const status = task?.status ?? '';

  const isCrossDept =
    task?.originDepartment && task?.department && task.originDepartment.id !== task.department.id;
  const awaitingAssignee = isCrossDept && !task?.assignee;
  const isUnclaimedPool = !task?.department && !task?.assignee;

  const subtasks = task?._count?.subtasks ?? 0;
  const comments = task?._count?.comments ?? 0;
  const attachments = task?._count?.attachments ?? 0;
  const hasCounts = subtasks + comments + attachments > 0;

  const statusStyle = STATUS_COLORS[status];
  const { strip, wash } = getPriorityCardStyles(priority);
  const chipStyle = getPriorityChipStyle(priority);

  function stopCardNavigation(e: React.MouseEvent | React.PointerEvent) {
    e.preventDefault();
    e.stopPropagation();
  }

  return (
    <Link
      href={`/tasks/${task?.id}`}
      className="block h-full rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background"
      draggable={draggable}
      onDragStart={onDragStart}
      onDragEnd={onDragEnd}
    >
      <Card
        variant="interactive"
        style={wash}
        className={cn(
          'relative h-full overflow-hidden border-y border-r border-y-border/80 border-r-border/80',
          'hover:border-y-primary/30 hover:border-r-primary/30',
          draggable ? 'cursor-grab active:cursor-grabbing' : 'cursor-pointer',
        )}
      >
        <div aria-hidden className="absolute inset-y-0 left-0 w-[5px]" style={strip} />

        <span
          className={cn(
            'absolute right-2 top-2 z-10 inline-flex items-center rounded-md border border-primary/25 bg-primary/10',
            'px-2 py-0.5 text-[11px] font-bold tabular-nums text-primary',
          )}
          title={t('common.taskId')}
        >
          {formatTaskNumber(task?.number) || '—'}
        </span>

        <CardContent
          className={cn(
            'relative flex flex-col gap-3 pl-[calc(0.75rem+5px)]',
            compact ? 'p-3 pl-[calc(0.75rem+5px)] pr-12' : 'p-4 pl-[calc(1rem+5px)] pr-14',
          )}
        >
          <div className="flex flex-wrap items-center gap-2">
            <span
              className="inline-flex items-center rounded-full px-2.5 py-0.5 text-[11px] font-semibold uppercase tracking-wide shadow-sm"
              style={chipStyle}
            >
              {priorityLabels[priority] ?? priority}
            </span>

            {!hideStatus && statusStyle && (
              <span
                className="inline-flex items-center rounded-full px-2.5 py-0.5 text-[11px] font-medium"
                style={{ backgroundColor: statusStyle.bg, color: statusStyle.text }}
              >
                {statusLabels[status] ?? status}
              </span>
            )}

            {isTaskOverdue(task?.deadline, status) ? (
              <span className="rounded-full bg-destructive/15 px-2.5 py-0.5 text-[11px] font-semibold text-destructive">
                {t('taskCard.overdue')}
              </span>
            ) : (
              isTaskDueToday(task?.deadline, status) && (
                <span className="rounded-full bg-warning/15 px-2.5 py-0.5 text-[11px] font-semibold text-warning">
                  {t('taskCard.dueToday')}
                </span>
              )
            )}
          </div>

          <h3
            className={cn(
              'font-semibold leading-snug text-foreground line-clamp-2 text-balance',
              compact ? 'text-sm' : 'text-base',
            )}
          >
            {task?.title ?? ''}
          </h3>

          {task?.description && (
            <p className={cn('text-muted-foreground leading-relaxed line-clamp-2', compact ? 'text-xs' : 'text-sm')}>
              {task.description}
            </p>
          )}

          {(isUnclaimedPool || isCrossDept) && (
            <div className="flex flex-wrap gap-1.5">
              {isUnclaimedPool && (
                <span className="rounded-md bg-warning/15 px-2 py-0.5 text-[11px] font-medium text-warning">
                  {t('taskCard.awaitingDepartmentClaim')}
                </span>
              )}

              {isCrossDept && (
                <>
                  <span className="rounded-md bg-primary/12 px-2 py-0.5 text-[11px] font-medium text-primary">
                    {task.originDepartment.name} → {task.department.name}
                  </span>

                  {awaitingAssignee && (
                    <span className="rounded-md bg-warning/15 px-2 py-0.5 text-[11px] font-medium text-warning">
                      {t('taskCard.awaitingAssignee')}
                    </span>
                  )}
                </>
              )}
            </div>
          )}

          <Collapsible open={detailsOpen} onOpenChange={setDetailsOpen} className="border-t border-border/50 pt-2">
            <button
              type="button"
              onClick={(e) => {
                stopCardNavigation(e);
                setDetailsOpen((open) => !open);
              }}
              onPointerDown={stopCardNavigation}
              className={cn(
                'flex w-full items-center justify-between gap-2 rounded-md px-1 py-1',
                'text-xs font-medium text-muted-foreground',
                'transition-colors hover:bg-muted/50 hover:text-foreground',
                'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
              )}
              aria-expanded={detailsOpen}
            >
              <span>{detailsOpen ? t('taskCard.hideDetails') : t('taskCard.showDetails')}</span>
              <ChevronDown
                className={cn(
                  'h-3.5 w-3.5 shrink-0 transition-transform duration-200',
                  detailsOpen && 'rotate-180',
                )}
                aria-hidden
              />
            </button>

            <CollapsibleContent className="overflow-hidden data-[state=closed]:animate-accordion-up data-[state=open]:animate-accordion-down">
              <div className="grid grid-cols-2 gap-x-3 gap-y-1.5 pt-2">
                <MetaItem
                  label={t('common.assignee')}
                  icon={<UserIcon className="h-3 w-3" aria-hidden />}
                >
                  {task?.assignee?.name ?? t('common.notAssigned')}
                </MetaItem>

                {task?.deadline && (
                  <MetaItem
                    label={t('common.deadline')}
                    icon={<Calendar className="h-3 w-3" aria-hidden />}
                  >
                    <DeadlineDate date={task.deadline} />
                  </MetaItem>
                )}

                <MetaItem
                  label={t('common.createdAt')}
                  icon={<Clock className="h-3 w-3" aria-hidden />}
                  truncate={false}
                >
                  {task?.createdAt ? (
                    <span suppressHydrationWarning>{formatDateTime(task.createdAt)}</span>
                  ) : (
                    '-'
                  )}
                </MetaItem>

                {task?.department && !isCrossDept && (
                  <MetaItem
                    label={t('common.department')}
                    icon={<Building2 className="h-3 w-3" aria-hidden />}
                  >
                    {task.department.name}
                  </MetaItem>
                )}
              </div>
            </CollapsibleContent>
          </Collapsible>

          {hasCounts && (
            <div className="flex items-center gap-3 border-t border-border/40 pt-2 text-xs text-muted-foreground">
              {subtasks > 0 && (
                <Tooltip>
                  <TooltipTrigger asChild>
                    <span className="inline-flex items-center gap-1">
                      <ListTree className="h-3.5 w-3.5" aria-hidden />
                      {subtasks}
                    </span>
                  </TooltipTrigger>
                  <TooltipContent side="top" className="text-xs">
                    {t('taskCard.subtasks')}
                  </TooltipContent>
                </Tooltip>
              )}

              {comments > 0 && (
                <Tooltip>
                  <TooltipTrigger asChild>
                    <span className="inline-flex items-center gap-1">
                      <MessageSquare className="h-3.5 w-3.5" aria-hidden />
                      {comments}
                    </span>
                  </TooltipTrigger>
                  <TooltipContent side="top" className="text-xs">
                    {t('taskCard.comments')}
                  </TooltipContent>
                </Tooltip>
              )}

              {attachments > 0 && (
                <Tooltip>
                  <TooltipTrigger asChild>
                    <span className="inline-flex items-center gap-1">
                      <Paperclip className="h-3.5 w-3.5" aria-hidden />
                      {attachments}
                    </span>
                  </TooltipTrigger>
                  <TooltipContent side="top" className="text-xs">
                    {t('taskCard.files')}
                  </TooltipContent>
                </Tooltip>
              )}
            </div>
          )}
        </CardContent>
      </Card>
    </Link>
  );
}
