'use client';

import { useEffect, useState, useCallback } from 'react';
import { Card, CardContent } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { FadeIn, Stagger, StaggerItem } from '@/components/ui/animate';
import { Skeleton } from '@/components/ui/skeleton';
import { PageHeader } from '@/components/layouts/page-header';
import { Building2, Plus, Pencil, Trash2, Users, Copy } from 'lucide-react';
import { toast } from 'sonner';
import { useTranslation } from '@/context/locale-context';
import { useLiveRefresh } from '@/context/live-updates-context';
import { departmentOfferRole, OFFER_ROLES } from '@/lib/offer-roles';

export function DepartmentsClient() {
  const { t } = useTranslation();
  const [departments, setDepartments] = useState<any[]>([]);
  const [users, setUsers] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [showDialog, setShowDialog] = useState(false);
  const [editing, setEditing] = useState<any>(null);
  const [name, setName] = useState('');
  const [headId, setHeadId] = useState('');
  const [slackChannelId, setSlackChannelId] = useState('');
  const [slackListId, setSlackListId] = useState('');
  const [forBuyerSlackRouting, setForBuyerSlackRouting] = useState(false);
  const [offerRole, setOfferRole] = useState('');
  const [offerShareRequests, setOfferShareRequests] = useState(false);
  const [saving, setSaving] = useState(false);

  const fetchData = useCallback(() => {
    setLoading(true);
    Promise.all([
      fetch('/api/departments').then(r => r.json()),
      fetch('/api/users').then(r => r.json()),
    ])
      .then(([d, u]) => {
        setDepartments(Array.isArray(d) ? d : []);
        setUsers(Array.isArray(u) ? u : []);
      })
      .catch(console.error)
      .finally(() => setLoading(false));
  }, []);

  useEffect(() => { fetchData(); }, [fetchData]);

  useLiveRefresh(['departments', 'users'], () => {
    fetchData();
  });

  function openCreate() {
    setEditing(null);
    setName('');
    setHeadId('');
    setSlackChannelId('');
    setSlackListId('');
    setForBuyerSlackRouting(false);
    setOfferRole('');
    setOfferShareRequests(false);
    setShowDialog(true);
  }
  function openEdit(dept: any) {
    setEditing(dept);
    setName(dept?.name ?? '');
    setHeadId(dept?.headId ?? '');
    setSlackChannelId(dept?.slackChannelId ?? '');
    setSlackListId(dept?.slackListId ?? '');
    setForBuyerSlackRouting(!!dept?.forBuyerSlackRouting);
    setOfferRole(dept?.offerRole ?? '');
    setOfferShareRequests(!!dept?.offerShareRequests);
    setShowDialog(true);
  }

  async function copyText(text: string, label: string) {
    try {
      await navigator.clipboard.writeText(text);
      toast.success(t('users.copied', { label }));
    } catch {
      toast.error(t('common.error'));
    }
  }

  async function handleSave(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    try {
      const url = editing ? `/api/departments/${editing.id}` : '/api/departments';
      const method = editing ? 'PUT' : 'POST';
      const res = await fetch(url, {
        method,
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name,
          headId: headId || null,
          slackChannelId: slackChannelId.trim(),
          slackListId: slackListId.trim(),
          forBuyerSlackRouting,
          offerRole: offerRole || null,
          offerShareRequests,
        }),
      });
      if (!res.ok) { const data = await res.json(); toast.error(data?.error ?? t('common.error')); return; }
      toast.success(editing ? t('departments.updated') : t('departments.created'));
      setShowDialog(false); fetchData();
    } catch { toast.error(t('common.serverError')); } finally { setSaving(false); }
  }

  async function handleDelete(id: string) {
    if (!confirm(t('departments.deleteConfirm'))) return;
    try {
      await fetch(`/api/departments/${id}`, { method: 'DELETE' });
      toast.success(t('departments.deleted')); fetchData();
    } catch { toast.error(t('common.error')); }
  }

  return (
    <div className="space-y-6">
      <FadeIn>
        <PageHeader
          title={t('departments.title')}
          description={t('departments.subtitle')}
          icon={<Building2 className="h-6 w-6 text-primary" aria-hidden />}
          actions={
            <Button onClick={openCreate} className="gap-2">
              <Plus className="h-4 w-4" /> {t('departments.newDept')}
            </Button>
          }
        />
      </FadeIn>

      {loading ? (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4" aria-busy="true">
          {Array.from({ length: 4 }).map((_, i) => (
            <Skeleton key={i} className="h-32 rounded-lg" />
          ))}
        </div>
      ) : (
        <Stagger staggerDelay={0.05}>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {departments.map((dept: any) => (
              <StaggerItem key={dept?.id}>
                <Card>
                  <CardContent className="p-5">
                    <div className="flex items-start justify-between">
                      <div className="min-w-0 flex-1 space-y-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <h3 className="font-medium text-lg">{dept?.name ?? ''}</h3>
                          {dept?.forBuyerSlackRouting && (
                            <span className="inline-flex rounded-full bg-primary/15 px-2 py-0.5 text-xs text-primary">
                              {t('departments.buyerRoutingBadge')}
                            </span>
                          )}
                          {departmentOfferRole(dept) !== 'NONE' && (
                            <span className="inline-flex rounded-full bg-primary/15 px-2 py-0.5 text-xs text-primary">
                              {t('departments.offerRoleBadge', { role: t(`offerRole.${departmentOfferRole(dept)}`) })}
                              {departmentOfferRole(dept) === 'BUYER' && dept?.offerShareRequests ? ` · ${t('departments.offerShareBadge')}` : ''}
                            </span>
                          )}
                        </div>
                        <p className="text-sm text-muted-foreground">
                          {t('common.headLabel')} {dept?.head?.name ?? t('common.notAssigned')}
                        </p>
                        <div className="flex items-center gap-2 text-sm text-muted-foreground min-w-0">
                          <span className="shrink-0">{t('departments.slackChannelIdLabel')}:</span>
                          <code className="truncate rounded bg-muted px-1.5 py-0.5 text-xs">
                            {dept?.slackChannelId || '—'}
                          </code>
                          {dept?.slackChannelId && (
                            <Button
                              size="icon-sm"
                              variant="ghost"
                              onClick={() =>
                                copyText(dept.slackChannelId, t('departments.slackChannelIdLabel'))
                              }
                            >
                              <Copy className="h-3.5 w-3.5" />
                            </Button>
                          )}
                        </div>
                        <div className="flex items-center gap-2 text-sm text-muted-foreground min-w-0">
                          <span className="shrink-0">{t('departments.slackListIdLabel')}:</span>
                          <code className="truncate rounded bg-muted px-1.5 py-0.5 text-xs">
                            {dept?.slackListId || '—'}
                          </code>
                          {dept?.slackListId && (
                            <Button
                              size="icon-sm"
                              variant="ghost"
                              onClick={() =>
                                copyText(dept.slackListId, t('departments.slackListIdLabel'))
                              }
                            >
                              <Copy className="h-3.5 w-3.5" />
                            </Button>
                          )}
                        </div>
                        <div className="flex gap-4 mt-2 text-xs text-muted-foreground">
                          <span className="flex items-center gap-1"><Users className="h-3 w-3" />{dept?._count?.employees ?? 0} {t('common.employeesShort')}</span>
                          <span>{dept?._count?.tasks ?? 0} {t('common.tasksShort')}</span>
                        </div>
                      </div>
                      <div className="flex gap-1">
                        <Button size="icon-sm" variant="ghost" onClick={() => openEdit(dept)} aria-label={t('common.edit')}><Pencil className="h-4 w-4" /></Button>
                        <Button size="icon-sm" variant="ghost" onClick={() => handleDelete(dept?.id)} aria-label={t('common.delete')}><Trash2 className="h-4 w-4 text-destructive" /></Button>
                      </div>
                    </div>
                  </CardContent>
                </Card>
              </StaggerItem>
            ))}
          </div>
        </Stagger>
      )}

      {showDialog && (
        <Dialog open onOpenChange={() => setShowDialog(false)}>
          <DialogContent className="max-h-[calc(100dvh-1.5rem)] max-w-md overflow-y-auto overscroll-contain sm:max-h-[calc(100dvh-2rem)]">
            <DialogHeader><DialogTitle>{editing ? t('departments.editDept') : t('departments.newDept')}</DialogTitle></DialogHeader>
            <form onSubmit={handleSave} className="space-y-4">
              <div className="space-y-2"><Label>{t('departments.nameLabel')}</Label><Input value={name} onChange={e => setName(e.target.value)} required /></div>
              <div className="space-y-2">
                <Label>{t('common.head')}</Label>
                <select className="w-full h-10 rounded-lg border border-input bg-background px-3 text-sm" value={headId} onChange={e => setHeadId(e.target.value)}>
                  <option value="">{t('common.notSelected')}</option>
                  {users.filter((u: any) => u?.role === 'HEAD' || u?.role === 'ADMIN').map((u: any) => <option key={u?.id} value={u?.id}>{u?.name}</option>)}
                </select>
              </div>
              <div className="space-y-2">
                <Label>{t('departments.slackChannelIdLabel')}</Label>
                <Input
                  value={slackChannelId}
                  onChange={(e) => setSlackChannelId(e.target.value)}
                  placeholder={t('departments.slackChannelIdPlaceholder')}
                />
                <p className="text-xs text-muted-foreground">{t('departments.slackChannelIdHint')}</p>
              </div>
              <div className="space-y-2">
                <Label>{t('departments.slackListIdLabel')}</Label>
                <Input
                  value={slackListId}
                  onChange={(e) => setSlackListId(e.target.value)}
                  placeholder={t('departments.slackListIdPlaceholder')}
                />
                <p className="text-xs text-muted-foreground">{t('departments.slackListIdHint')}</p>
              </div>
              <label className="flex items-start gap-3 rounded-lg border border-border p-3 cursor-pointer">
                <input
                  type="checkbox"
                  className="mt-1"
                  checked={forBuyerSlackRouting}
                  onChange={(e) => setForBuyerSlackRouting(e.target.checked)}
                />
                <div>
                  <p className="text-sm font-medium">{t('departments.buyerRoutingLabel')}</p>
                  <p className="text-xs text-muted-foreground mt-0.5">{t('departments.buyerRoutingHint')}</p>
                </div>
              </label>
              <div className="space-y-2">
                <Label>{t('departments.offerRoleLabel')}</Label>
                <select
                  className="w-full h-10 rounded-lg border border-input bg-background px-3 text-sm"
                  value={offerRole}
                  onChange={(e) => setOfferRole(e.target.value)}
                >
                  <option value="">
                    {t('departments.offerRoleAuto', {
                      role: t(`offerRole.${departmentOfferRole({ forBuyerSlackRouting })}`),
                    })}
                  </option>
                  {OFFER_ROLES.map((r) => (
                    <option key={r} value={r}>
                      {t(`offerRole.${r}`)}
                    </option>
                  ))}
                </select>
                <p className="text-xs text-muted-foreground">{t('departments.offerRoleHint')}</p>
              </div>
              {departmentOfferRole({ offerRole: offerRole || null, forBuyerSlackRouting }) === 'BUYER' && (
                <label className="flex items-start gap-3 rounded-lg border border-border p-3 cursor-pointer">
                  <input
                    type="checkbox"
                    className="mt-1"
                    checked={offerShareRequests}
                    onChange={(e) => setOfferShareRequests(e.target.checked)}
                  />
                  <div>
                    <p className="text-sm font-medium">{t('departments.offerShareLabel')}</p>
                    <p className="text-xs text-muted-foreground mt-0.5">{t('departments.offerShareHint')}</p>
                  </div>
                </label>
              )}
              <div className="flex justify-end gap-2">
                <Button type="button" variant="outline" onClick={() => setShowDialog(false)}>{t('common.cancel')}</Button>
                <Button type="submit" loading={saving}>{t('common.save')}</Button>
              </div>
            </form>
          </DialogContent>
        </Dialog>
      )}
    </div>
  );
}
