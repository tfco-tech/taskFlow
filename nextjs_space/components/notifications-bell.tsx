'use client';

import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { Bell, CheckCheck } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip';
import { cn } from '@/lib/utils';
import { useTranslation } from '@/context/locale-context';
import { useLiveRefresh } from '@/context/live-updates-context';
import { SafeDate } from '@/components/safe-format';
import { formatDeadlineDate } from '@/lib/date-format';
import { formatTaskRef } from '@/lib/task-ref';
import { formatOfferRef } from '@/lib/offer-stages';

type NotificationItem = {
  id: string;
  type: string;
  payload: Record<string, unknown> | null;
  readAt: string | null;
  createdAt: string;
  actor?: { id: string; name: string; login: string } | null;
  task?: { id: string; title: string; number?: number | null } | null;
  offerRequest?: { id: string; offerName: string; number?: number | null } | null;
};

function offerNotificationMessage(
  t: (key: string, params?: Record<string, string | number>) => string,
  n: NotificationItem,
): string {
  const number = n.payload?.offerNumber != null ? Number(n.payload.offerNumber) : n.offerRequest?.number ?? null;
  const title = formatOfferRef(number, String(n.payload?.offerName ?? n.offerRequest?.offerName ?? ''));
  const actor = n.actor?.name || n.actor?.login || t('notifications.someone');
  const stage = n.payload?.stage ? t(`offers.stage.${String(n.payload.stage)}`) : '';
  const key = n.type.replace(/^OFFER_/, '').toLowerCase();
  return t(`notifications.offer.${key}`, { actor, title, stage, days: String(n.payload?.days ?? '') });
}

type Props = {
  collapsed?: boolean;
};

function notificationMessage(
  t: (key: string, params?: Record<string, string | number>) => string,
  statusLabels: Record<string, string>,
  n: NotificationItem,
): string {
  const number =
    n.payload?.taskNumber != null
      ? Number(n.payload.taskNumber)
      : n.task?.number != null
        ? Number(n.task.number)
        : null;
  const title = formatTaskRef(
    number,
    String(n.payload?.taskTitle ?? n.task?.title ?? t('notifications.unknownTask')),
  );
  if (n.type.startsWith('OFFER_')) return offerNotificationMessage(t, n);
  const actor = n.actor?.name || n.actor?.login || t('notifications.someone');

  switch (n.type) {
    case 'STATUS': {
      const status = String(n.payload?.status ?? '');
      return t('notifications.statusChanged', {
        actor,
        title,
        status: statusLabels[status] ?? status,
      });
    }
    case 'UPDATED': {
      const fields = Array.isArray(n.payload?.fields) ? (n.payload!.fields as string[]) : [];
      const fieldLabels = fields.map((f) => t(`notifications.field.${f}`)).join(', ');
      return t('notifications.updated', { actor, title, fields: fieldLabels || '—' });
    }
    case 'ASSIGNED':
      return t('notifications.assigned', { actor, title });
    case 'COMMENT':
      return t('notifications.comment', { actor, title });
    case 'MENTION':
      return t('notifications.mention', { actor, title });
    case 'ATTACHMENT': {
      const action = n.payload?.action === 'removed' ? 'removed' : 'added';
      return t(`notifications.attachment.${action}`, {
        actor,
        title,
        file: String(n.payload?.fileName ?? ''),
      });
    }
    case 'CREATED':
      return t('notifications.created', { actor, title });
    case 'DELETED':
      return t('notifications.deleted', { actor, title });
    case 'DEADLINE':
      return t('notifications.deadlineSoon', {
        title,
        deadline: formatDeadlineDate(String(n.payload?.deadline ?? '')),
      });
    default:
      return t('notifications.generic', { actor, title });
  }
}

export function NotificationsBell({ collapsed }: Props) {
  const { t, statusLabels } = useTranslation();
  const [open, setOpen] = useState(false);
  const [items, setItems] = useState<NotificationItem[]>([]);
  const [unreadCount, setUnreadCount] = useState(0);
  const [loading, setLoading] = useState(false);

  const fetchNotifications = useCallback(async () => {
    try {
      const res = await fetch('/api/notifications?limit=40');
      if (!res.ok) return;
      const data = await res.json();
      setItems(Array.isArray(data.items) ? data.items : []);
      setUnreadCount(Number(data.unreadCount) || 0);
    } catch {
      // ignore polling errors
    }
  }, []);

  useEffect(() => {
    fetchNotifications();
  }, [fetchNotifications]);

  useLiveRefresh(['notification'], () => {
    void fetchNotifications();
  }, { debounceMs: 200 });

  useEffect(() => {
    if (open) fetchNotifications();
  }, [open, fetchNotifications]);

  async function markAllRead() {
    setLoading(true);
    try {
      await fetch('/api/notifications', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ all: true }),
      });
      await fetchNotifications();
    } finally {
      setLoading(false);
    }
  }

  async function markOneRead(id: string) {
    setItems((prev) => prev.map((n) => (n.id === id ? { ...n, readAt: n.readAt ?? new Date().toISOString() } : n)));
    setUnreadCount((c) => Math.max(0, c - 1));
    await fetch('/api/notifications', {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ ids: [id] }),
    });
  }

  const triggerBtn = (
    <Button
      variant="ghost"
      size={collapsed ? 'icon-sm' : 'sm'}
      className={cn(
        'relative text-muted-foreground hover:text-foreground',
        !collapsed && 'w-full justify-start gap-2',
      )}
      aria-label={t('notifications.title')}
    >
      <Bell className="h-4 w-4" />
      {!collapsed && <span>{t('notifications.title')}</span>}
      {unreadCount > 0 && (
        <span
          className={cn(
            'flex h-4 min-w-4 items-center justify-center rounded-full bg-primary px-1 text-xs font-semibold text-primary-foreground',
            collapsed ? 'absolute -top-0.5 -right-0.5' : 'ml-auto',
          )}
        >
          {unreadCount > 99 ? '99+' : unreadCount}
        </span>
      )}
    </Button>
  );

  return (
    <Popover open={open} onOpenChange={setOpen}>
      {collapsed ? (
        <Tooltip>
          <TooltipTrigger asChild>
            <PopoverTrigger asChild>{triggerBtn}</PopoverTrigger>
          </TooltipTrigger>
          <TooltipContent side="right">{t('notifications.title')}</TooltipContent>
        </Tooltip>
      ) : (
        <PopoverTrigger asChild>{triggerBtn}</PopoverTrigger>
      )}
      <PopoverContent side="right" align="end" className="w-80 p-0 sm:w-96">
        <div className="flex items-center justify-between border-b border-border px-3 py-2">
          <p className="text-sm font-semibold">{t('notifications.title')}</p>
          <Button
            variant="ghost"
            size="sm"
            className="h-8 gap-1 text-xs"
            onClick={markAllRead}
            disabled={loading || unreadCount === 0}
          >
            <CheckCheck className="h-3.5 w-3.5" />
            {t('notifications.markAllRead')}
          </Button>
        </div>
        <div className="max-h-80 overflow-y-auto">
          {items.length === 0 ? (
            <p className="p-6 text-center text-sm text-muted-foreground">{t('notifications.empty')}</p>
          ) : (
            <ul className="divide-y divide-border">
              {items.map((n) => {
                const href = n.type.startsWith('OFFER_')
                  ? n.offerRequest?.id
                    ? `/offers/${n.offerRequest.id}`
                    : '/offers'
                  : n.task?.id
                    ? `/tasks/${n.task.id}`
                    : '/tasks';
                const unread = !n.readAt;
                return (
                  <li key={n.id}>
                    <Link
                      href={href}
                      onClick={() => {
                        if (unread) void markOneRead(n.id);
                        setOpen(false);
                      }}
                      className={cn(
                        'block px-3 py-2.5 text-left transition-colors hover:bg-accent/60',
                        unread && 'bg-primary/5',
                      )}
                    >
                      <p className={cn('text-sm leading-snug', unread && 'font-medium')}>
                        {notificationMessage(t, statusLabels, n)}
                      </p>
                      <p className="mt-1 text-xs text-muted-foreground">
                        <SafeDate date={n.createdAt} options={{ dateStyle: 'short', timeStyle: 'short' }} />
                      </p>
                    </Link>
                  </li>
                );
              })}
            </ul>
          )}
        </div>
      </PopoverContent>
    </Popover>
  );
}
