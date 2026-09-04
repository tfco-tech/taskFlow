'use client';

import { useCallback, useEffect, useState } from 'react';
import { Card, CardContent } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { FadeIn, Stagger, StaggerItem } from '@/components/ui/animate';
import { Skeleton } from '@/components/ui/skeleton';
import { PageHeader } from '@/components/layouts/page-header';
import {
  Newspaper,
  Plus,
  Pencil,
  Trash2,
  Siren,
  Building2,
  Clock,
} from 'lucide-react';
import { toast } from 'sonner';
import { useTranslation } from '@/context/locale-context';
import { useLiveRefresh } from '@/context/live-updates-context';
import { cn } from '@/lib/utils';
import { formatDateTime } from '@/lib/date-format';
import { DEFAULT_URGENT_INTERVAL_MINUTES } from '@/lib/news';
import { NewsMarkdown } from '@/components/news-markdown';
import { NewsMarkdownEditor } from '@/components/news-markdown-editor';
import { contentToPlainPreview, isNewsContentEmpty } from '@/lib/news-content';

type NewsDepartment = {
  departmentId: string;
  department: { id: string; name: string };
};

type NewsItem = {
  id: string;
  title: string;
  content: string;
  isActive: boolean;
  isUrgent: boolean;
  urgentIntervalMinutes: number;
  expiresAt: string | null;
  createdAt: string;
  isRead?: boolean;
  author?: { id: string; name: string } | null;
  departments: NewsDepartment[];
};

type DepartmentOption = { id: string; name: string };

type FormState = {
  title: string;
  content: string;
  isActive: boolean;
  isUrgent: boolean;
  urgentIntervalMinutes: string;
  expiresAt: string;
  departmentIds: string[];
};

const emptyForm = (): FormState => ({
  title: '',
  content: '',
  isActive: true,
  isUrgent: false,
  urgentIntervalMinutes: String(DEFAULT_URGENT_INTERVAL_MINUTES),
  expiresAt: '',
  departmentIds: [],
});

function toLocalInputValue(iso: string | null | undefined): string {
  if (!iso) return '';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

export function NewsClient({ canManage }: { canManage: boolean }) {
  const { t } = useTranslation();
  const [items, setItems] = useState<NewsItem[]>([]);
  const [departments, setDepartments] = useState<DepartmentOption[]>([]);
  const [loading, setLoading] = useState(true);
  const [showDialog, setShowDialog] = useState(false);
  const [editing, setEditing] = useState<NewsItem | null>(null);
  const [form, setForm] = useState<FormState>(emptyForm);
  const [saving, setSaving] = useState(false);
  const [detail, setDetail] = useState<NewsItem | null>(null);

  const fetchData = useCallback(() => {
    setLoading(true);
    const newsUrl = canManage ? '/api/news?manage=1' : '/api/news';
    const requests: Promise<unknown>[] = [fetch(newsUrl).then((r) => r.json())];
    if (canManage) {
      requests.push(fetch('/api/departments').then((r) => r.json()));
    }
    Promise.all(requests)
      .then(([newsData, departmentsData]) => {
        setItems(Array.isArray(newsData) ? newsData : []);
        if (canManage) {
          const list = Array.isArray(departmentsData) ? departmentsData : [];
          setDepartments(list.map((d: DepartmentOption) => ({ id: d.id, name: d.name })));
        }
      })
      .catch(console.error)
      .finally(() => setLoading(false));
  }, [canManage]);

  useEffect(() => {
    fetchData();
  }, [fetchData]);

  useLiveRefresh(canManage ? ['news', 'departments'] : ['news'], () => {
    fetchData();
  });

  function openCreate() {
    setEditing(null);
    setForm(emptyForm());
    setShowDialog(true);
  }

  function openEdit(item: NewsItem) {
    setEditing(item);
    setForm({
      title: item.title,
      content: item.content,
      isActive: item.isActive,
      isUrgent: item.isUrgent,
      urgentIntervalMinutes: String(item.urgentIntervalMinutes || DEFAULT_URGENT_INTERVAL_MINUTES),
      expiresAt: toLocalInputValue(item.expiresAt),
      departmentIds: (item.departments ?? []).map((d) => d.departmentId),
    });
    setShowDialog(true);
  }

  function toggleDepartment(id: string) {
    setForm((prev) => ({
      ...prev,
      departmentIds: prev.departmentIds.includes(id)
        ? prev.departmentIds.filter((x) => x !== id)
        : [...prev.departmentIds, id],
    }));
  }

  async function handleSave(e: React.FormEvent) {
    e.preventDefault();
    if (isNewsContentEmpty(form.content)) {
      toast.error(t('news.contentRequired'));
      return;
    }
    if (form.departmentIds.length === 0) {
      toast.error(t('news.departmentsRequired'));
      return;
    }
    setSaving(true);
    try {
      const url = editing ? `/api/news/${editing.id}` : '/api/news';
      const method = editing ? 'PUT' : 'POST';
      const res = await fetch(url, {
        method,
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          title: form.title,
          content: form.content,
          isActive: form.isActive,
          isUrgent: form.isUrgent,
          urgentIntervalMinutes: Number(form.urgentIntervalMinutes) || DEFAULT_URGENT_INTERVAL_MINUTES,
          expiresAt: form.expiresAt ? new Date(form.expiresAt).toISOString() : null,
          departmentIds: form.departmentIds,
        }),
      });
      if (!res.ok) {
        const data = await res.json();
        toast.error(data?.error ?? t('common.error'));
        return;
      }
      toast.success(editing ? t('news.updated') : t('news.created'));
      setShowDialog(false);
      fetchData();
    } catch {
      toast.error(t('common.serverError'));
    } finally {
      setSaving(false);
    }
  }

  async function handleDelete(id: string) {
    if (!confirm(t('news.deleteConfirm'))) return;
    try {
      const res = await fetch(`/api/news/${id}`, { method: 'DELETE' });
      if (!res.ok) {
        const data = await res.json();
        toast.error(data?.error ?? t('common.error'));
        return;
      }
      toast.success(t('news.deleted'));
      fetchData();
    } catch {
      toast.error(t('common.error'));
    }
  }

  async function markRead(item: NewsItem) {
    if (item.isRead) return;
    try {
      await fetch('/api/news/alerts', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ newsId: item.id }),
      });
      setItems((prev) => prev.map((n) => (n.id === item.id ? { ...n, isRead: true } : n)));
      setDetail((prev) => (prev?.id === item.id ? { ...prev, isRead: true } : prev));
    } catch {
      /* ignore */
    }
  }

  function accessLabel(item: NewsItem): string {
    const depts = item.departments ?? [];
    if (depts.length === 0) return t('news.accessAll');
    return depts.map((d) => d.department?.name).filter(Boolean).join(', ');
  }

  const visible = canManage ? items : items.filter((n) => n.isActive);

  return (
    <div className="space-y-6">
      <FadeIn>
        <PageHeader
          title={t('news.title')}
          description={t('news.subtitle')}
          icon={<Newspaper className="h-6 w-6 text-primary" aria-hidden />}
          actions={
            canManage ? (
              <Button onClick={openCreate} className="gap-2 shrink-0">
                <Plus className="h-4 w-4" />
                {t('news.add')}
              </Button>
            ) : undefined
          }
        />
      </FadeIn>

      {loading ? (
        <div className="space-y-3" aria-busy="true">
          {Array.from({ length: 4 }).map((_, i) => (
            <Skeleton key={i} className="h-28 rounded-lg" />
          ))}
        </div>
      ) : visible.length === 0 ? (
        <Card>
          <CardContent className="p-10 text-center text-muted-foreground">
            {canManage ? t('news.emptyAdmin') : t('news.empty')}
          </CardContent>
        </Card>
      ) : (
        <Stagger staggerDelay={0.04}>
          <div className="space-y-3">
            {visible.map((item) => (
              <StaggerItem key={item.id}>
                <div
                  role="button"
                  tabIndex={0}
                  onClick={() => {
                    setDetail(item);
                    void markRead(item);
                  }}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ' ') {
                      e.preventDefault();
                      setDetail(item);
                      void markRead(item);
                    }
                  }}
                  className={cn(
                    'w-full text-left rounded-xl border border-border bg-card p-4 transition-colors cursor-pointer',
                    'hover:border-primary/40 hover:bg-accent/30 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
                    !item.isActive && canManage && 'opacity-60',
                    !item.isRead && 'border-l-4 border-l-primary',
                  )}
                >
                  <div className="flex items-start gap-3">
                    <div
                      className={cn(
                        'mt-0.5 flex h-10 w-10 shrink-0 items-center justify-center rounded-lg',
                        item.isUrgent
                          ? 'bg-destructive/15 text-destructive'
                          : 'bg-primary/15 text-primary',
                      )}
                    >
                      {item.isUrgent ? (
                        <Siren className="h-5 w-5" aria-hidden />
                      ) : (
                        <Newspaper className="h-5 w-5" aria-hidden />
                      )}
                    </div>
                    <div className="min-w-0 flex-1 space-y-1.5">
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <div className="flex flex-wrap items-center gap-2">
                            <h3 className="font-medium text-base leading-snug truncate">
                              {item.title}
                            </h3>
                            {!item.isRead && (
                              <span className="rounded-md bg-primary/15 px-1.5 py-0.5 text-[10px] font-medium uppercase tracking-wide text-primary">
                                {t('news.newBadge')}
                              </span>
                            )}
                            {item.isUrgent && (
                              <span className="rounded-md bg-destructive/15 px-1.5 py-0.5 text-[10px] font-medium uppercase tracking-wide text-destructive">
                                {t('news.urgentBadge')}
                              </span>
                            )}
                            {!item.isActive && canManage && (
                              <span className="text-xs text-amber-500">{t('news.inactive')}</span>
                            )}
                          </div>
                          <p className="text-sm text-muted-foreground mt-1 line-clamp-2">
                            {contentToPlainPreview(item.content)}
                          </p>
                        </div>
                        {canManage && (
                          <div
                            className="flex gap-0.5 shrink-0"
                            onClick={(e) => e.stopPropagation()}
                            onKeyDown={(e) => e.stopPropagation()}
                          >
                            <Button
                              type="button"
                              size="icon-sm"
                              variant="ghost"
                              onClick={() => openEdit(item)}
                              aria-label={t('common.edit')}
                            >
                              <Pencil className="h-4 w-4" />
                            </Button>
                            <Button
                              type="button"
                              size="icon-sm"
                              variant="ghost"
                              onClick={() => handleDelete(item.id)}
                              aria-label={t('common.delete')}
                            >
                              <Trash2 className="h-4 w-4 text-destructive" />
                            </Button>
                          </div>
                        )}
                      </div>
                      <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted-foreground">
                        <span className="inline-flex items-center gap-1">
                          <Building2 className="h-3 w-3" aria-hidden />
                          {accessLabel(item)}
                        </span>
                        <span className="inline-flex items-center gap-1">
                          <Clock className="h-3 w-3" aria-hidden />
                          {formatDateTime(item.createdAt)}
                        </span>
                        {item.author?.name && <span>{item.author.name}</span>}
                        {item.isUrgent && (
                          <span>
                            {t('news.intervalLabel')}: {item.urgentIntervalMinutes} {t('news.minutes')}
                          </span>
                        )}
                      </div>
                    </div>
                  </div>
                </div>
              </StaggerItem>
            ))}
          </div>
        </Stagger>
      )}

      <Dialog open={!!detail} onOpenChange={(open) => !open && setDetail(null)}>
        <DialogContent className="max-w-lg max-h-[90vh] overflow-y-auto">
          {detail && (
            <>
              <DialogHeader>
                <DialogTitle className="pr-6 flex flex-wrap items-center gap-2">
                  {detail.title}
                  {detail.isUrgent && (
                    <span className="rounded-md bg-destructive/15 px-1.5 py-0.5 text-[10px] font-medium uppercase tracking-wide text-destructive">
                      {t('news.urgentBadge')}
                    </span>
                  )}
                </DialogTitle>
              </DialogHeader>
              <div className="space-y-4">
                <NewsMarkdown content={detail.content} />
                <div className="flex flex-wrap gap-x-3 gap-y-1 text-xs text-muted-foreground border-t border-border pt-3">
                  <span>{accessLabel(detail)}</span>
                  <span>{formatDateTime(detail.createdAt)}</span>
                  {detail.author?.name && <span>{detail.author.name}</span>}
                </div>
                <div className="flex justify-end">
                  <Button onClick={() => setDetail(null)}>{t('news.gotIt')}</Button>
                </div>
              </div>
            </>
          )}
        </DialogContent>
      </Dialog>

      {canManage && (
        <Dialog open={showDialog} onOpenChange={setShowDialog}>
          <DialogContent className="max-h-[90vh] max-w-lg overflow-y-auto">
            <DialogHeader>
              <DialogTitle>
                {editing ? t('news.editTitle') : t('news.createTitle')}
              </DialogTitle>
            </DialogHeader>
            <form onSubmit={handleSave} className="space-y-4">
              <div className="space-y-2">
                <Label htmlFor="news-title">{t('news.titleLabel')}</Label>
                <Input
                  id="news-title"
                  value={form.title}
                  onChange={(e) => setForm({ ...form, title: e.target.value })}
                  placeholder={t('news.titlePlaceholder')}
                  required
                />
              </div>
              <div className="space-y-2">
                <Label htmlFor="news-content">{t('news.contentLabel')}</Label>
                <NewsMarkdownEditor
                  key={editing?.id ?? 'create'}
                  id="news-content"
                  value={form.content}
                  onChange={(content) => setForm({ ...form, content })}
                  placeholder={t('news.contentPlaceholder')}
                  required
                />
                <p className="text-xs text-muted-foreground">{t('news.markdownHint')}</p>
              </div>
              <div className="space-y-2">
                <Label>{t('news.departmentsLabel')}</Label>
                <p className="text-xs text-muted-foreground">{t('news.departmentsHint')}</p>
                <div className="max-h-40 overflow-y-auto rounded-lg border border-border p-2 space-y-1">
                  {departments.length === 0 ? (
                    <p className="text-sm text-muted-foreground px-1 py-2">{t('news.noDepartments')}</p>
                  ) : (
                    departments.map((dept) => (
                      <label
                        key={dept.id}
                        className="flex items-center gap-2 rounded-md px-2 py-1.5 text-sm hover:bg-accent cursor-pointer"
                      >
                        <input
                          type="checkbox"
                          checked={form.departmentIds.includes(dept.id)}
                          onChange={() => toggleDepartment(dept.id)}
                          className="rounded border-input"
                        />
                        <span className="truncate">{dept.name}</span>
                      </label>
                    ))
                  )}
                </div>
              </div>
              <div className="space-y-2">
                <Label htmlFor="news-expires">{t('news.expiresLabel')}</Label>
                <Input
                  id="news-expires"
                  type="datetime-local"
                  value={form.expiresAt}
                  onChange={(e) => setForm({ ...form, expiresAt: e.target.value })}
                />
                <p className="text-xs text-muted-foreground">{t('news.expiresHint')}</p>
              </div>
              <div className="rounded-lg border border-border p-3 space-y-3">
                <label className="flex items-start gap-2 text-sm cursor-pointer">
                  <input
                    type="checkbox"
                    checked={form.isUrgent}
                    onChange={(e) => setForm({ ...form, isUrgent: e.target.checked })}
                    className="mt-0.5 rounded border-input"
                  />
                  <span>
                    <span className="font-medium">{t('news.urgentLabel')}</span>
                    <span className="block text-xs text-muted-foreground mt-0.5">
                      {t('news.urgentHint')}
                    </span>
                  </span>
                </label>
                {form.isUrgent && (
                  <div className="space-y-2 pl-6">
                    <Label htmlFor="news-interval">{t('news.intervalLabel')}</Label>
                    <div className="flex items-center gap-2">
                      <Input
                        id="news-interval"
                        type="number"
                        min={1}
                        max={1440}
                        value={form.urgentIntervalMinutes}
                        onChange={(e) =>
                          setForm({ ...form, urgentIntervalMinutes: e.target.value })
                        }
                        className="w-28"
                      />
                      <span className="text-sm text-muted-foreground">{t('news.minutes')}</span>
                    </div>
                  </div>
                )}
              </div>
              <label className="flex h-10 items-center gap-2 rounded-lg border border-border px-3 text-sm cursor-pointer">
                <input
                  type="checkbox"
                  checked={form.isActive}
                  onChange={(e) => setForm({ ...form, isActive: e.target.checked })}
                  className="rounded border-input"
                />
                {t('news.activeHint')}
              </label>
              <div className="flex justify-end gap-2 pt-2">
                <Button type="button" variant="ghost" onClick={() => setShowDialog(false)}>
                  {t('common.cancel')}
                </Button>
                <Button type="submit" loading={saving}>
                  {t('common.save')}
                </Button>
              </div>
            </form>
          </DialogContent>
        </Dialog>
      )}
    </div>
  );
}
