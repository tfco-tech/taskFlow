'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Newspaper, Siren } from 'lucide-react';
import { useTranslation } from '@/context/locale-context';
import { useLiveRefresh } from '@/context/live-updates-context';
import { cn } from '@/lib/utils';
import { formatDateTime } from '@/lib/date-format';
import { NewsMarkdown } from '@/components/news-markdown';

type AlertNews = {
  id: string;
  title: string;
  content: string;
  isUrgent: boolean;
  urgentIntervalMinutes: number;
  createdAt: string;
  isRead?: boolean;
  author?: { name: string } | null;
  departments?: Array<{ department?: { name: string } | null }>;
};

const LOGIN_SHOWN_KEY = 'taskflow_news_login_shown';
const URGENT_SHOWN_PREFIX = 'taskflow_news_urgent_';

function urgentStorageKey(newsId: string) {
  return `${URGENT_SHOWN_PREFIX}${newsId}`;
}

function canShowUrgent(item: AlertNews): boolean {
  if (typeof window === 'undefined') return false;
  const raw = sessionStorage.getItem(urgentStorageKey(item.id));
  if (!raw) return true;
  const last = Number(raw);
  if (!Number.isFinite(last)) return true;
  const intervalMs = Math.max(1, item.urgentIntervalMinutes || 15) * 60 * 1000;
  return Date.now() - last >= intervalMs;
}

function markUrgentShown(newsId: string) {
  sessionStorage.setItem(urgentStorageKey(newsId), String(Date.now()));
}

export function NewsAlertsHost({ userId }: { userId: string }) {
  const { t } = useTranslation();
  const [queue, setQueue] = useState<AlertNews[]>([]);
  const [mode, setMode] = useState<'login' | 'urgent'>('login');
  const [index, setIndex] = useState(0);
  const urgentRef = useRef<AlertNews[]>([]);
  const loginDoneRef = useRef(false);
  const openRef = useRef(false);

  const current = queue[index] ?? null;
  const open = !!current;

  useEffect(() => {
    openRef.current = open;
  }, [open]);

  const markRead = useCallback(async (ids: string[]) => {
    if (ids.length === 0) return;
    try {
      await fetch('/api/news/alerts', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ newsIds: ids }),
      });
    } catch {
      /* ignore */
    }
  }, []);

  const showQueue = useCallback((items: AlertNews[], nextMode: 'login' | 'urgent') => {
    if (openRef.current || items.length === 0) return;
    setMode(nextMode);
    setQueue(items);
    setIndex(0);
    if (nextMode === 'urgent') {
      items.forEach((item) => markUrgentShown(item.id));
    }
  }, []);

  const loadAlerts = useCallback(async () => {
    try {
      const res = await fetch('/api/news/alerts');
      if (!res.ok) return;
      const data = await res.json();
      const unread: AlertNews[] = Array.isArray(data.unread) ? data.unread : [];
      const urgent: AlertNews[] = Array.isArray(data.urgent) ? data.urgent : [];
      urgentRef.current = urgent;

      const sessionKey = `${LOGIN_SHOWN_KEY}:${userId}`;
      const loginAlreadyShown = sessionStorage.getItem(sessionKey) === '1';

      if (!loginAlreadyShown && unread.length > 0 && !loginDoneRef.current) {
        loginDoneRef.current = true;
        sessionStorage.setItem(sessionKey, '1');
        showQueue(unread, 'login');
        return;
      }

      if (!openRef.current) {
        const due = urgent.filter(canShowUrgent);
        if (due.length > 0) showQueue(due, 'urgent');
      }
    } catch {
      /* ignore */
    }
  }, [showQueue, userId]);

  useEffect(() => {
    void loadAlerts();
  }, [loadAlerts]);

  useLiveRefresh(['news'], () => {
    void loadAlerts();
  });

  useEffect(() => {
    const tick = () => {
      if (openRef.current) return;
      const due = urgentRef.current.filter(canShowUrgent);
      if (due.length > 0) showQueue(due, 'urgent');
    };
    const id = window.setInterval(tick, 30_000);
    return () => window.clearInterval(id);
  }, [showQueue]);

  async function acknowledgeCurrent() {
    if (!current) return;
    await markRead([current.id]);
    if (current.isUrgent) markUrgentShown(current.id);

    if (index + 1 < queue.length) {
      setIndex((i) => i + 1);
      return;
    }

    setQueue([]);
    setIndex(0);
  }

  async function acknowledgeAll() {
    const ids = queue.map((n) => n.id);
    await markRead(ids);
    queue.forEach((n) => {
      if (n.isUrgent) markUrgentShown(n.id);
    });
    setQueue([]);
    setIndex(0);
  }

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        if (!next) void acknowledgeCurrent();
      }}
    >
      <DialogContent
        className={cn(
          'max-w-lg max-h-[90vh] overflow-y-auto',
          mode === 'urgent' && 'border-destructive/40',
        )}
      >
        {current && (
          <>
            <DialogHeader>
              <div className="flex items-center gap-2 text-xs font-medium uppercase tracking-wide text-muted-foreground mb-1">
                {mode === 'urgent' ? (
                  <>
                    <Siren className="h-3.5 w-3.5 text-destructive" aria-hidden />
                    <span className="text-destructive">{t('news.popupUrgent')}</span>
                  </>
                ) : (
                  <>
                    <Newspaper className="h-3.5 w-3.5 text-primary" aria-hidden />
                    <span className="text-primary">{t('news.popupLogin')}</span>
                  </>
                )}
                {queue.length > 1 && (
                  <span className="ml-auto normal-case tracking-normal text-muted-foreground">
                    {index + 1} / {queue.length}
                  </span>
                )}
              </div>
              <DialogTitle className="pr-6 text-left">{current.title}</DialogTitle>
            </DialogHeader>
            <div className="space-y-4">
              <NewsMarkdown content={current.content} />
              <div className="flex flex-wrap gap-x-3 gap-y-1 text-xs text-muted-foreground border-t border-border pt-3">
                <span>{formatDateTime(current.createdAt)}</span>
                {current.author?.name && <span>{current.author.name}</span>}
              </div>
              <div className="flex flex-wrap justify-end gap-2">
                {queue.length > 1 && (
                  <Button type="button" variant="ghost" onClick={() => void acknowledgeAll()}>
                    {t('news.gotItAll')}
                  </Button>
                )}
                <Button type="button" onClick={() => void acknowledgeCurrent()}>
                  {index + 1 < queue.length ? t('news.next') : t('news.gotIt')}
                </Button>
              </div>
            </div>
          </>
        )}
      </DialogContent>
    </Dialog>
  );
}
