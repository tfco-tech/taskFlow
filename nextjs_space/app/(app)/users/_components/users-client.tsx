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
import { Users, Plus, Pencil, Trash2, List, GitBranch, Copy, RefreshCw, ShieldCheck, Eye, EyeOff, Star } from 'lucide-react';
import { toast } from 'sonner';
import { useTranslation } from '@/context/locale-context';
import { OrgChartView } from '@/components/org-chart-view';
import { departmentOfferRole, effectiveOfferRole, OFFER_ROLES } from '@/lib/offer-roles';
import { cn } from '@/lib/utils';
import { generateSecurePassword } from '@/lib/password';
import { SafeDate } from '@/components/safe-format';
import { useLiveRefresh } from '@/context/live-updates-context';

export function UsersClient() {
  const { t, roleLabels } = useTranslation();
  const [view, setView] = useState<'list' | 'chart'>('list');
  const [users, setUsers] = useState<any[]>([]);
  const [departments, setDepartments] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [showDialog, setShowDialog] = useState(false);
  const [editing, setEditing] = useState<any>(null);
  const [form, setForm] = useState({
    name: '',
    login: '',
    email: '',
    telegram: '',
    slackId: '',
    slackName: '',
    password: '',
    role: 'EMPLOYEE',
    departmentId: '',
    isSuperAdmin: false,
    teamAccess: 'FULL',
    teamShowAdmins: false,
    teamDepartments: [] as { departmentId: string; visibility: string }[],
    taskDepartments: [] as string[],
    canMultiAssign: false,
    offerRole: '',
    isActive: true,
    isTechLead: false,
  });
  const [saving, setSaving] = useState(false);
  const [showPassword, setShowPassword] = useState(false);
  const [visiblePasswords, setVisiblePasswords] = useState<Record<string, boolean>>({});

  const fetchData = useCallback(() => {
    setLoading(true);
    Promise.all([
      fetch('/api/users').then(r => r.json()),
      fetch('/api/departments').then(r => r.json()),
    ])
      .then(([u, d]) => {
        setUsers(Array.isArray(u) ? u : []);
        setDepartments(Array.isArray(d) ? d : []);
      })
      .catch(console.error)
      .finally(() => setLoading(false));
  }, []);

  useEffect(() => { fetchData(); }, [fetchData]);

  useLiveRefresh(['users', 'departments', 'org'], () => {
    fetchData();
  });

  function openCreate() {
    setEditing(null);
    const pwd = generateSecurePassword();
    setForm({
      name: '',
      login: '',
      email: '',
      telegram: '',
      slackId: '',
      slackName: '',
      password: pwd,
      role: 'EMPLOYEE',
      departmentId: '',
      isSuperAdmin: false,
      teamAccess: 'FULL',
      teamShowAdmins: false,
      teamDepartments: [],
      taskDepartments: [],
      canMultiAssign: false,
      offerRole: '',
      isActive: true,
      isTechLead: false,
    });
    setShowPassword(true);
    setShowDialog(true);
  }

  function openEdit(u: any) {
    setEditing(u);
    setForm({
      name: u?.name ?? '',
      login: u?.login ?? '',
      email: u?.email ?? '',
      telegram: u?.telegram ?? '',
      slackId: u?.slackId ?? '',
      slackName: u?.slackName ?? '',
      password: '',
      role: u?.role ?? 'EMPLOYEE',
      departmentId: u?.departmentId ?? '',
      isSuperAdmin: !!u?.isSuperAdmin,
      teamAccess: u?.teamAccess ?? 'FULL',
      teamShowAdmins: !!u?.teamShowAdmins,
      teamDepartments: Array.isArray(u?.teamDepartments)
        ? u.teamDepartments.map((g: { departmentId: string; visibility: string }) => ({
            departmentId: g.departmentId,
            visibility: g.visibility === 'HEADS_ONLY' ? 'HEADS_ONLY' : 'FULL',
          }))
        : [],
      taskDepartments: Array.isArray(u?.taskDepartments)
        ? u.taskDepartments.map((g: { departmentId: string }) => g.departmentId).filter(Boolean)
        : [],
      canMultiAssign: !!u?.canMultiAssign,
      offerRole: u?.offerRole ?? '',
      isActive: u?.isActive !== false,
      isTechLead: !!u?.isTechLead,
    });
    setShowPassword(false);
    setShowDialog(true);
  }

  function generatePassword() {
    const pwd = generateSecurePassword();
    setForm((f) => ({ ...f, password: pwd }));
    setShowPassword(true);
    toast.success(t('users.passwordGenerated'));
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
      const url = editing ? `/api/users/${editing.id}` : '/api/users';
      const method = editing ? 'PUT' : 'POST';
      const body: any = {
        role: form.role,
        departmentId: form.departmentId || null,
        isSuperAdmin: form.isSuperAdmin,
        canMultiAssign: form.canMultiAssign,
        offerRole: form.offerRole || null,
        isActive: form.isActive,
        isTechLead: form.isTechLead,
        teamAccess: form.teamAccess,
        teamShowAdmins: form.teamAccess === 'OWN_DEPARTMENT' ? form.teamShowAdmins : false,
        teamDepartments:
          form.teamAccess === 'OWN_DEPARTMENT'
            ? form.teamDepartments.filter((g) => g.departmentId !== form.departmentId)
            : [],
        taskDepartments: form.taskDepartments,
      };
      if (editing) {
        body.name = form.name;
        body.login = form.login;
        body.email = form.email;
        body.telegram = form.telegram;
        body.slackId = form.slackId;
        body.slackName = form.slackName;
      } else {
        body.login = form.login;
        body.email = form.email;
        body.password = form.password;
        body.telegram = form.telegram;
        body.slackId = form.slackId;
        body.slackName = form.slackName;
      }

      if (!editing && !form.password) {
        toast.error(t('users.passwordRequired'));
        setSaving(false);
        return;
      }
      if (!editing && (!form.login.trim() || !form.email.trim() || !form.telegram.trim() || !form.slackId.trim() || !form.slackName.trim())) {
        toast.error(t('users.contactRequired'));
        setSaving(false);
        return;
      }

      if (editing && form.password) {
        body.password = form.password;
      }

      const res = await fetch(url, { method, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
      if (!res.ok) { const data = await res.json(); toast.error(data?.error ?? t('common.error')); return; }
      toast.success(editing ? t('users.updated') : t('users.created'));
      setShowDialog(false);
      fetchData();
    } catch { toast.error(t('common.serverError')); } finally { setSaving(false); }
  }

  async function handleDelete(id: string) {
    if (!confirm(t('users.deleteConfirm'))) return;
    try {
      const res = await fetch(`/api/users/${id}`, { method: 'DELETE' });
      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        toast.error(data?.error ?? t('users.deleteFailed'));
        return;
      }
      toast.success(t('users.deleted'));
      fetchData();
    } catch {
      toast.error(t('users.deleteFailed'));
    }
  }

  return (
    <div className="space-y-6">
      <FadeIn>
        <PageHeader
          title={t('users.title')}
          description={t('users.subtitle')}
          icon={<Users className="h-6 w-6 text-primary" aria-hidden />}
          actions={
            <div className="flex flex-wrap items-center gap-2">
              <div className="flex items-center rounded-md border border-input bg-background p-0.5">
                <button
                  type="button"
                  onClick={() => setView('list')}
                  className={cn(
                    'flex items-center gap-1.5 rounded-sm px-3 h-9 text-sm transition-colors duration-fast ease-standard',
                    view === 'list' ? 'bg-primary text-primary-foreground' : 'text-muted-foreground hover:text-foreground'
                  )}
                >
                  <List className="h-4 w-4" /> {t('users.viewList')}
                </button>
                <button
                  type="button"
                  onClick={() => setView('chart')}
                  className={cn(
                    'flex items-center gap-1.5 rounded-sm px-3 h-9 text-sm transition-colors duration-fast ease-standard',
                    view === 'chart' ? 'bg-primary text-primary-foreground' : 'text-muted-foreground hover:text-foreground'
                  )}
                >
                  <GitBranch className="h-4 w-4" /> {t('users.viewChart')}
                </button>
              </div>
              {view === 'list' && (
                <Button onClick={openCreate} className="gap-2"><Plus className="h-4 w-4" /> {t('users.newUser')}</Button>
              )}
            </div>
          }
        />
      </FadeIn>

      {view === 'chart' ? (
        <OrgChartView />
      ) : loading ? (
        <div className="space-y-3" aria-busy="true">
          {Array.from({ length: 4 }).map((_, i) => (
            <Skeleton key={i} className="h-16 rounded-lg" />
          ))}
        </div>
      ) : (
        <Stagger staggerDelay={0.03}>
          {users.map((u: any) => (
            <StaggerItem key={u?.id}>
              <Card>
                <CardContent className="p-4">
                  <div className="flex flex-wrap items-start justify-between gap-4">
                    <div className="space-y-2 min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <p className="font-medium text-lg">{u?.name ?? ''}</p>
                        <span
                          className={cn(
                            'inline-flex items-center rounded-full px-2 py-0.5 text-xs',
                            u?.isActive !== false
                              ? 'bg-status-done/15 text-status-done'
                              : 'bg-muted text-muted-foreground'
                          )}
                        >
                          {u?.isActive !== false ? t('users.statusActive') : t('users.statusInactive')}
                        </span>
                        {u?.isTechLead && (
                          <span className="inline-flex items-center gap-1 rounded-full bg-warning/15 px-2 py-0.5 text-xs text-warning">
                            <Star className="h-3 w-3 fill-current" />
                            {t('users.techLeadBadge')}
                          </span>
                        )}
                        {(u?.role === 'ADMIN' || u?.isSuperAdmin) && (
                          <span className="inline-flex items-center gap-1 rounded-full bg-amber-500/15 px-2 py-0.5 text-xs text-amber-300">
                            <ShieldCheck className="h-3 w-3" />
                            {u?.isSuperAdmin ? t('users.superAdminBadge') : roleLabels.ADMIN}
                          </span>
                        )}
                      </div>
                      <div className="grid gap-1 text-sm text-muted-foreground sm:grid-cols-2">
                        <div className="flex items-center gap-2 min-w-0">
                          <span className="shrink-0">{t('users.loginLabel')}:</span>
                          <code className="truncate rounded bg-muted px-1.5 py-0.5 text-xs">{u?.login ?? ''}</code>
                          <Button size="icon-sm" variant="ghost" onClick={() => copyText(u?.login ?? '', t('users.loginLabel'))}>
                            <Copy className="h-3.5 w-3.5" />
                          </Button>
                        </div>
                        <div className="flex items-center gap-2 min-w-0">
                          <span className="shrink-0">{t('common.email')}:</span>
                          <code className="truncate rounded bg-muted px-1.5 py-0.5 text-xs">{u?.email ?? ''}</code>
                          <Button size="icon-sm" variant="ghost" onClick={() => copyText(u?.email ?? '', t('common.email'))}>
                            <Copy className="h-3.5 w-3.5" />
                          </Button>
                        </div>
                        <div className="flex items-center gap-2 min-w-0">
                          <span className="shrink-0">{t('common.password')}:</span>
                          <code className="truncate rounded bg-muted px-1.5 py-0.5 text-xs font-mono">
                            {visiblePasswords[u?.id]
                              ? (u?.passwordPlain || t('users.passwordNotStored'))
                              : '••••••••'}
                          </code>
                          <Button
                            size="icon-sm"
                            variant="ghost"
                            onClick={() => setVisiblePasswords((v) => ({ ...v, [u.id]: !v[u.id] }))}
                          >
                            {visiblePasswords[u?.id] ? <EyeOff className="h-3.5 w-3.5" /> : <Eye className="h-3.5 w-3.5" />}
                          </Button>
                          {u?.passwordPlain && (
                            <Button size="icon-sm" variant="ghost" onClick={() => copyText(u.passwordPlain, t('common.password'))}>
                              <Copy className="h-3.5 w-3.5" />
                            </Button>
                          )}
                        </div>
                        <div className="flex items-center gap-2 min-w-0">
                          <span className="shrink-0">{t('users.telegramLabel')}:</span>
                          <code className="truncate rounded bg-muted px-1.5 py-0.5 text-xs">{u?.telegram || '—'}</code>
                          {u?.telegram && (
                            <Button size="icon-sm" variant="ghost" onClick={() => copyText(u.telegram, t('users.telegramLabel'))}>
                              <Copy className="h-3.5 w-3.5" />
                            </Button>
                          )}
                        </div>
                        <div className="flex items-center gap-2 min-w-0">
                          <span className="shrink-0">{t('users.slackIdLabel')}:</span>
                          <code className="truncate rounded bg-muted px-1.5 py-0.5 text-xs">{u?.slackId || '—'}</code>
                          {u?.slackId && (
                            <Button size="icon-sm" variant="ghost" onClick={() => copyText(u.slackId, t('users.slackIdLabel'))}>
                              <Copy className="h-3.5 w-3.5" />
                            </Button>
                          )}
                        </div>
                        <div className="flex items-center gap-2 min-w-0">
                          <span className="shrink-0">{t('users.slackNameLabel')}:</span>
                          <code className="truncate rounded bg-muted px-1.5 py-0.5 text-xs">{u?.slackName || '—'}</code>
                          {u?.slackName && (
                            <Button size="icon-sm" variant="ghost" onClick={() => copyText(u.slackName, t('users.slackNameLabel'))}>
                              <Copy className="h-3.5 w-3.5" />
                            </Button>
                          )}
                        </div>
                        <div><span>{t('users.roleLabel')}:</span> {roleLabels[u?.role ?? ''] ?? u?.role ?? ''}</div>
                        <div><span>{t('common.department')}:</span> {u?.department?.name ?? t('common.notSelected')}</div>
                        {u?.canMultiAssign && (
                          <div className="sm:col-span-2 text-primary">{t('users.canMultiAssignBadge')}</div>
                        )}
                        {(() => {
                          const role = effectiveOfferRole({ offerRole: u?.offerRole, department: departments.find((d: any) => d?.id === u?.department?.id) });
                          // Show granted roles, and an explicit "no access" override so it is not mistaken for a default.
                          if (role === 'NONE' && u?.offerRole !== 'NONE') return null;
                          return (
                            <div className={role === 'NONE' ? 'sm:col-span-2 text-muted-foreground' : 'sm:col-span-2 text-primary'}>
                              {t('users.offerRoleBadge', { role: t(`offerRole.${role}`) })}
                              {!u?.offerRole && <span className="text-muted-foreground"> · {t('users.offerRoleFromDept')}</span>}
                            </div>
                          );
                        })()}
                        <div className="sm:col-span-2">
                          <span>{t('users.teamAccessLabel')}:</span>{' '}
                          {u?.teamAccess === 'NONE'
                            ? t('users.teamAccessNone')
                            : u?.teamAccess === 'OWN_DEPARTMENT'
                              ? t('users.teamAccessOwnDepartment')
                              : t('users.teamAccessFull')}
                          {u?.teamAccess === 'OWN_DEPARTMENT' &&
                            Array.isArray(u?.teamDepartments) &&
                            u.teamDepartments.length > 0 && (
                              <span className="text-muted-foreground">
                                {' '}
                                (+{u.teamDepartments.length})
                              </span>
                            )}
                          {u?.teamAccess === 'OWN_DEPARTMENT' && u?.teamShowAdmins && (
                            <span className="text-muted-foreground">
                              {' · '}
                              {t('users.teamShowAdminsShort')}
                            </span>
                          )}
                        </div>
                        {Array.isArray(u?.taskDepartments) && u.taskDepartments.length > 0 && (
                          <div className="sm:col-span-2 text-primary">
                            {t('users.taskDepartmentsBadge', { count: String(u.taskDepartments.length) })}
                          </div>
                        )}
                        {u?.createdAt && (
                          <div className="sm:col-span-2 text-xs">
                            {t('users.createdAt')}: <SafeDate date={u.createdAt} options={{ dateStyle: 'medium', timeStyle: 'short' }} />
                          </div>
                        )}
                      </div>
                    </div>
                    <div className="flex gap-1 shrink-0">
                      <Button size="icon-sm" variant="ghost" onClick={() => openEdit(u)}><Pencil className="h-4 w-4" /></Button>
                      <Button size="icon-sm" variant="ghost" onClick={() => handleDelete(u?.id)} aria-label={t('common.delete')}><Trash2 className="h-4 w-4 text-destructive" /></Button>
                    </div>
                  </div>
                </CardContent>
              </Card>
            </StaggerItem>
          ))}
        </Stagger>
      )}

      {showDialog && (
        <Dialog open onOpenChange={() => setShowDialog(false)}>
          <DialogContent className="max-h-[calc(100dvh-1.5rem)] max-w-md overflow-y-auto overscroll-contain sm:max-h-[calc(100dvh-2rem)]">
            <DialogHeader><DialogTitle>{editing ? t('users.editUser') : t('users.newUser')}</DialogTitle></DialogHeader>
            <form onSubmit={handleSave} className="space-y-4">
              {editing && (
                <div className="space-y-2">
                  <Label>{t('common.name')}</Label>
                  <Input value={form.name} onChange={e => setForm({ ...form, name: e.target.value })} />
                </div>
              )}
              <div className="space-y-2">
                <Label>{t('users.loginLabel')} *</Label>
                <Input
                  value={form.login}
                  onChange={e => setForm({ ...form, login: e.target.value })}
                  placeholder={t('users.loginPlaceholder')}
                  required
                />
              </div>
              <div className="space-y-2">
                <Label>{t('common.email')} *</Label>
                <Input
                  type="email"
                  value={form.email}
                  onChange={e => setForm({ ...form, email: e.target.value })}
                  placeholder="email@example.com"
                  required
                />
              </div>
              <div className="space-y-2">
                <Label>{t('users.telegramLabel')} *</Label>
                <Input
                  value={form.telegram}
                  onChange={e => setForm({ ...form, telegram: e.target.value })}
                  placeholder={t('users.telegramPlaceholder')}
                  required
                />
              </div>
              <div className="space-y-2">
                <Label>{t('users.slackIdLabel')} *</Label>
                <Input
                  value={form.slackId}
                  onChange={e => setForm({ ...form, slackId: e.target.value })}
                  placeholder={t('users.slackIdPlaceholder')}
                  required
                />
              </div>
              <div className="space-y-2">
                <Label>{t('users.slackNameLabel')} *</Label>
                <Input
                  value={form.slackName}
                  onChange={e => setForm({ ...form, slackName: e.target.value })}
                  placeholder={t('users.slackNamePlaceholder')}
                  required
                />
              </div>
              <div className="space-y-2">
                <Label>{editing ? t('users.newPassword') : `${t('common.password')} *`}</Label>
                <div className="flex gap-2">
                  <div className="relative flex-1">
                    <Input
                      type={showPassword ? 'text' : 'password'}
                      value={form.password}
                      onChange={e => setForm({ ...form, password: e.target.value })}
                      {...(!editing ? { required: true, minLength: 6 } : {})}
                    />
                  </div>
                  <Button type="button" variant="outline" size="icon" onClick={() => setShowPassword(!showPassword)} title={t('users.togglePassword')}>
                    {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                  </Button>
                  <Button type="button" variant="outline" size="icon" onClick={generatePassword} title={t('users.generatePassword')}>
                    <RefreshCw className="h-4 w-4" />
                  </Button>
                </div>
              </div>
              <div className="grid grid-cols-2 gap-4">
                <div className="space-y-2">
                  <Label>{t('users.roleLabel')}</Label>
                  <select className="w-full h-10 rounded-lg border border-input bg-background px-3 text-sm" value={form.role} onChange={e => setForm({ ...form, role: e.target.value })}>
                    <option value="EMPLOYEE">{roleLabels.EMPLOYEE}</option>
                    <option value="HEAD">{roleLabels.HEAD}</option>
                    <option value="ADMIN">{roleLabels.ADMIN}</option>
                  </select>
                </div>
                <div className="space-y-2">
                  <Label>{t('common.department')}</Label>
                  <select className="w-full h-10 rounded-lg border border-input bg-background px-3 text-sm" value={form.departmentId} onChange={e => setForm({ ...form, departmentId: e.target.value })}>
                    <option value="">{t('common.notSelected')}</option>
                    {departments.map((d: any) => <option key={d?.id} value={d?.id}>{d?.name}</option>)}
                  </select>
                </div>
              </div>
              <div className="space-y-2">
                <Label>{t('users.statusLabel')}</Label>
                <select
                  className="w-full h-10 rounded-lg border border-input bg-background px-3 text-sm"
                  value={form.isActive ? 'ACTIVE' : 'INACTIVE'}
                  onChange={(e) => setForm({ ...form, isActive: e.target.value === 'ACTIVE' })}
                >
                  <option value="ACTIVE">{t('users.statusActive')}</option>
                  <option value="INACTIVE">{t('users.statusInactive')}</option>
                </select>
                <p className="text-xs text-muted-foreground">{t('users.statusHint')}</p>
              </div>
              <div className="space-y-2">
                <Label>{t('users.teamAccessLabel')}</Label>
                <select
                  className="w-full h-10 rounded-lg border border-input bg-background px-3 text-sm"
                  value={form.teamAccess}
                  onChange={(e) =>
                    setForm({
                      ...form,
                      teamAccess: e.target.value,
                      teamDepartments: e.target.value === 'OWN_DEPARTMENT' ? form.teamDepartments : [],
                      teamShowAdmins: e.target.value === 'OWN_DEPARTMENT' ? form.teamShowAdmins : false,
                    })
                  }
                >
                  <option value="NONE">{t('users.teamAccessNone')}</option>
                  <option value="OWN_DEPARTMENT">{t('users.teamAccessOwnDepartment')}</option>
                  <option value="FULL">{t('users.teamAccessFull')}</option>
                </select>
                <p className="text-xs text-muted-foreground">{t('users.teamAccessHint')}</p>
              </div>
              {form.teamAccess === 'OWN_DEPARTMENT' && (
                <div className="space-y-2 rounded-lg border border-border p-3">
                  <div>
                    <p className="text-sm font-medium">{t('users.teamExtraDepartmentsLabel')}</p>
                    <p className="text-xs text-muted-foreground mt-0.5">{t('users.teamExtraDepartmentsHint')}</p>
                  </div>
                  <label className="flex items-start gap-3 rounded-md border border-border/60 px-2 py-2 cursor-pointer">
                    <input
                      type="checkbox"
                      className="mt-0.5"
                      checked={form.teamShowAdmins}
                      onChange={(e) => setForm({ ...form, teamShowAdmins: e.target.checked })}
                    />
                    <div>
                      <p className="text-sm font-medium">{t('users.teamShowAdminsLabel')}</p>
                      <p className="text-xs text-muted-foreground mt-0.5">{t('users.teamShowAdminsHint')}</p>
                    </div>
                  </label>
                  {form.departmentId && (
                    <p className="text-xs text-muted-foreground">
                      {t('users.teamOwnDepartmentIncluded')}
                    </p>
                  )}
                  <div className="max-h-48 space-y-2 overflow-y-auto">
                    {departments
                      .filter((d: { id: string }) => d.id !== form.departmentId)
                      .map((d: { id: string; name: string }) => {
                        const grant = form.teamDepartments.find((g) => g.departmentId === d.id);
                        const checked = !!grant;
                        return (
                          <div
                            key={d.id}
                            className="flex flex-wrap items-center gap-2 rounded-md border border-border/60 px-2 py-1.5"
                          >
                            <label className="flex min-w-0 flex-1 items-center gap-2 cursor-pointer">
                              <input
                                type="checkbox"
                                checked={checked}
                                onChange={(e) => {
                                  if (e.target.checked) {
                                    setForm({
                                      ...form,
                                      teamDepartments: [
                                        ...form.teamDepartments.filter((g) => g.departmentId !== d.id),
                                        { departmentId: d.id, visibility: 'FULL' },
                                      ],
                                    });
                                  } else {
                                    setForm({
                                      ...form,
                                      teamDepartments: form.teamDepartments.filter(
                                        (g) => g.departmentId !== d.id,
                                      ),
                                    });
                                  }
                                }}
                              />
                              <span className="truncate text-sm">{d.name}</span>
                            </label>
                            <select
                              className="h-8 rounded-md border border-input bg-background px-2 text-xs disabled:opacity-50"
                              disabled={!checked}
                              value={grant?.visibility ?? 'FULL'}
                              onChange={(e) => {
                                setForm({
                                  ...form,
                                  teamDepartments: form.teamDepartments.map((g) =>
                                    g.departmentId === d.id
                                      ? { ...g, visibility: e.target.value }
                                      : g,
                                  ),
                                });
                              }}
                            >
                              <option value="FULL">{t('users.teamDeptVisibilityFull')}</option>
                              <option value="HEADS_ONLY">{t('users.teamDeptVisibilityHeadsOnly')}</option>
                            </select>
                          </div>
                        );
                      })}
                    {departments.filter((d: { id: string }) => d.id !== form.departmentId).length === 0 && (
                      <p className="text-xs text-muted-foreground">{t('users.teamExtraDepartmentsEmpty')}</p>
                    )}
                  </div>
                </div>
              )}
              <div className="space-y-2 rounded-lg border border-border p-3">
                <div>
                  <p className="text-sm font-medium">{t('users.taskDepartmentsLabel')}</p>
                  <p className="text-xs text-muted-foreground mt-0.5">{t('users.taskDepartmentsHint')}</p>
                </div>
                <div className="max-h-48 space-y-2 overflow-y-auto">
                  {departments.map((d: { id: string; name: string }) => {
                    const checked = form.taskDepartments.includes(d.id);
                    return (
                      <label
                        key={d.id}
                        className="flex items-center gap-2 rounded-md border border-border/60 px-2 py-1.5 cursor-pointer"
                      >
                        <input
                          type="checkbox"
                          checked={checked}
                          onChange={(e) => {
                            if (e.target.checked) {
                              setForm({
                                ...form,
                                taskDepartments: [...form.taskDepartments.filter((id) => id !== d.id), d.id],
                              });
                            } else {
                              setForm({
                                ...form,
                                taskDepartments: form.taskDepartments.filter((id) => id !== d.id),
                              });
                            }
                          }}
                        />
                        <span className="truncate text-sm">{d.name}</span>
                      </label>
                    );
                  })}
                  {departments.length === 0 && (
                    <p className="text-xs text-muted-foreground">{t('users.taskDepartmentsEmpty')}</p>
                  )}
                </div>
              </div>
              <label className="flex items-start gap-3 rounded-lg border border-border p-3 cursor-pointer">
                <input
                  type="checkbox"
                  className="mt-1"
                  checked={form.isTechLead}
                  onChange={(e) => setForm({ ...form, isTechLead: e.target.checked })}
                />
                <div>
                  <p className="text-sm font-medium flex items-center gap-1.5">
                    <Star className="h-3.5 w-3.5 text-warning" />
                    {t('users.techLeadLabel')}
                  </p>
                  <p className="text-xs text-muted-foreground mt-0.5">{t('users.techLeadHint')}</p>
                </div>
              </label>
              <label className="flex items-start gap-3 rounded-lg border border-border p-3 cursor-pointer">
                <input
                  type="checkbox"
                  className="mt-1"
                  checked={form.canMultiAssign}
                  onChange={(e) => setForm({ ...form, canMultiAssign: e.target.checked })}
                />
                <div>
                  <p className="text-sm font-medium">{t('users.canMultiAssignLabel')}</p>
                  <p className="text-xs text-muted-foreground mt-0.5">{t('users.canMultiAssignHint')}</p>
                </div>
              </label>
              <div className="space-y-2 rounded-lg border border-border p-3">
                <Label>{t('users.offerRoleLabel')}</Label>
                <select
                  className="w-full h-10 rounded-lg border border-input bg-background px-3 text-sm"
                  value={form.offerRole}
                  onChange={(e) => setForm({ ...form, offerRole: e.target.value })}
                >
                  <option value="">
                    {t('users.offerRoleInherit', {
                      role: t(`offerRole.${departmentOfferRole(departments.find((d: any) => d?.id === form.departmentId))}`),
                    })}
                  </option>
                  {OFFER_ROLES.map((r) => (
                    <option key={r} value={r}>
                      {t(`offerRole.${r}`)}
                    </option>
                  ))}
                </select>
                <p className="text-xs text-muted-foreground">{t('users.offerRoleHint')}</p>
              </div>
              <label className="flex items-start gap-3 rounded-lg border border-border p-3 cursor-pointer">
                <input
                  type="checkbox"
                  className="mt-1"
                  checked={form.isSuperAdmin}
                  onChange={e => setForm({ ...form, isSuperAdmin: e.target.checked })}
                />
                <div>
                  <p className="text-sm font-medium">{t('users.superAdminLabel')}</p>
                  <p className="text-xs text-muted-foreground mt-0.5">{t('users.superAdminHint')}</p>
                </div>
              </label>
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
