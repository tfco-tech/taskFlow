'use client';

import { useEffect, useState } from 'react';
import { Card, CardContent } from '@/components/ui/card';
import { FadeIn } from '@/components/ui/animate';
import {
  Building2,
  Crown,
  Shield,
  User as UserIcon,
  Users,
  GitBranch,
} from 'lucide-react';
import { cn } from '@/lib/utils';
import { formatSlackName } from '@/lib/slack-name';
import { useTranslation } from '@/context/locale-context';
import { useLiveRefresh } from '@/context/live-updates-context';

interface OrgUser {
  id: string;
  name: string;
  email: string;
  slackName?: string;
  role: string;
  isSuperAdmin?: boolean;
  isActive?: boolean;
}

interface OrgDepartment {
  id: string;
  name: string;
  head: OrgUser | null;
  employees: OrgUser[];
  employeeCount: number;
}

interface OrgChartData {
  admins: OrgUser[];
  departments: OrgDepartment[];
  unassigned: OrgUser[];
}

const ROLE_STYLES: Record<string, { icon: typeof UserIcon; badge: string; ring: string }> = {
  ADMIN: { icon: Shield, badge: 'bg-danger/15 text-danger', ring: 'ring-danger/25' },
  HEAD: { icon: Crown, badge: 'bg-primary/15 text-primary', ring: 'ring-primary/25' },
  EMPLOYEE: { icon: UserIcon, badge: 'bg-info/15 text-info', ring: 'ring-info/25' },
};

function PersonNode({
  user,
  variant = 'default',
  compact = false,
}: {
  user: OrgUser;
  variant?: 'default' | 'head';
  compact?: boolean;
}) {
  const { roleLabels, t } = useTranslation();
  const style = ROLE_STYLES[user.role] ?? ROLE_STYLES.EMPLOYEE;
  const Icon = variant === 'head' ? Crown : style.icon;
  const roleLabel = roleLabels[user.role] ?? user.role;
  const initials = user.name.trim().split(/\s+/).map((p) => p[0]).slice(0, 2).join('').toUpperCase();

  return (
    <div
      className={cn(
        'flex items-center gap-3 rounded-md border bg-card p-3 transition-all duration-fast ease-standard hover:border-primary/40 hover:shadow-sm',
        variant === 'head' ? 'border-primary/40 ring-1 ring-primary/20' : 'border-border',
        compact && 'p-3 gap-3'
      )}
    >
      <div
        className={cn(
          'flex shrink-0 items-center justify-center rounded-lg font-semibold',
          compact ? 'h-9 w-9 text-xs' : 'h-10 w-10 text-sm',
          style.badge
        )}
      >
        {initials}
      </div>
      <div className="min-w-0 flex-1">
        <div className="flex items-center gap-1.5">
          <Icon className={cn('shrink-0 text-primary', compact ? 'h-3.5 w-3.5' : 'h-4 w-4')} />
          <p className={cn('font-medium truncate', compact ? 'text-sm' : 'text-base')}>{user.name}</p>
        </div>
        <p className="text-xs text-muted-foreground truncate">
          {formatSlackName(user.slackName) || '—'}
        </p>
        <div className="flex flex-wrap items-center gap-1.5 mt-1">
          <span className={cn('inline-block text-xs uppercase tracking-wide px-1.5 py-0.5 rounded-full', style.badge)}>
            {roleLabel}
          </span>
          <span
            className={cn(
              'inline-block text-xs uppercase tracking-wide px-1.5 py-0.5 rounded-full',
              user.isActive !== false
                ? 'bg-status-done/15 text-status-done'
                : 'bg-muted text-muted-foreground'
            )}
          >
            {user.isActive !== false ? t('users.statusActive') : t('users.statusInactive')}
          </span>
          {user.isSuperAdmin && (
            <span className="inline-block text-xs uppercase tracking-wide px-1.5 py-0.5 rounded-full bg-warning/15 text-warning">
              {t('users.superAdminBadge')}
            </span>
          )}
        </div>
      </div>
    </div>
  );
}

function Connector({ vertical = false, className }: { vertical?: boolean; className?: string }) {
  return (
    <div
      className={cn(
        'bg-border',
        vertical ? 'w-px h-6 mx-auto' : 'h-px flex-1 min-w-[24px]',
        className
      )}
    />
  );
}

export function OrgChartView({ className }: { className?: string }) {
  const { t, roleLabels } = useTranslation();
  const [data, setData] = useState<OrgChartData | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    fetch('/api/org-chart')
      .then((r) => r.json())
      .then(setData)
      .catch(console.error)
      .finally(() => setLoading(false));
  }, []);

  useLiveRefresh(['org', 'users', 'departments'], () => {
    fetch('/api/org-chart')
      .then((r) => r.json())
      .then(setData)
      .catch(console.error);
  });

  if (loading) {
    return (
      <div className={cn('space-y-6', className)}>
        <div className="h-24 bg-muted rounded-xl animate-pulse" />
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {Array.from({ length: 3 }).map((_, i) => (
            <div key={i} className="h-64 bg-muted rounded-xl animate-pulse" />
          ))}
        </div>
      </div>
    );
  }

  if (!data) {
    return <p className="text-muted-foreground text-center py-8">{t('orgChart.loadError')}</p>;
  }

  const hasAdmins = data.admins.length > 0;
  const hasDepartments = data.departments.length > 0;
  const isEmpty = !hasAdmins && !hasDepartments && data.unassigned.length === 0;

  if (isEmpty) {
    return (
      <Card>
        <CardContent className="p-10 text-center">
          <GitBranch className="h-10 w-10 text-muted-foreground mx-auto mb-3" />
          <p className="font-medium">{t('orgChart.empty')}</p>
          <p className="text-sm text-muted-foreground mt-1">{t('orgChart.emptyHint')}</p>
        </CardContent>
      </Card>
    );
  }

  return (
    <div className={cn('space-y-8', className)}>
      {/* Legend */}
      <div className="flex flex-wrap gap-3 text-xs">
        {(['ADMIN', 'HEAD', 'EMPLOYEE'] as const).map((role) => (
          <span key={role} className={cn('inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full', ROLE_STYLES[role].badge)}>
            {role === 'ADMIN' && <Shield className="h-3 w-3" />}
            {role === 'HEAD' && <Crown className="h-3 w-3" />}
            {role === 'EMPLOYEE' && <UserIcon className="h-3 w-3" />}
            {roleLabels[role]}
          </span>
        ))}
      </div>

      {/* Admins tier */}
      {hasAdmins && (
        <FadeIn>
          <div className="text-center space-y-3">
            <p className="text-xs font-semibold uppercase tracking-widest text-muted-foreground">
              {t('orgChart.adminsTier')}
            </p>
            <div className="flex flex-wrap justify-center gap-3 max-w-3xl mx-auto">
              {data.admins.map((admin) => (
                <div key={admin.id} className="w-full sm:w-72">
                  <PersonNode user={admin} />
                </div>
              ))}
            </div>
            {hasDepartments && (
              <div className="flex justify-center pt-2">
                <Connector vertical />
              </div>
            )}
          </div>
        </FadeIn>
      )}

      {/* Departments tier */}
      {hasDepartments && (
        <FadeIn delay={0.1}>
          <div className="space-y-4">
            <p className="text-xs font-semibold uppercase tracking-widest text-muted-foreground text-center">
              {t('orgChart.departmentsTier')}
            </p>
            <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-6">
              {data.departments.map((dept) => (
                <Card key={dept.id} className="overflow-hidden border-border">
                  <CardContent className="p-0">
                    {/* Department header */}
                    <div className="flex items-center gap-2 border-b border-border bg-muted/40 px-4 py-3">
                      <Building2 className="h-4 w-4 text-primary shrink-0" aria-hidden />
                      <span className="font-display font-semibold truncate">{dept.name}</span>
                      <span className="ml-auto text-xs text-muted-foreground shrink-0">
                        {dept.employeeCount + (dept.head ? 1 : 0)} {t('orgChart.members')}
                      </span>
                    </div>

                    <div className="p-4 space-y-3">
                      {/* Head */}
                      {dept.head ? (
                        <div className="space-y-2">
                          <p className="text-xs uppercase tracking-wide text-muted-foreground px-1">
                            {t('orgChart.departmentHead')}
                          </p>
                          <PersonNode user={dept.head} variant="head" compact />
                        </div>
                      ) : (
                        <p className="text-xs text-warning px-1 italic">{t('orgChart.noHead')}</p>
                      )}

                      {/* Connector to employees */}
                      {dept.head && dept.employees.length > 0 && (
                        <div className="flex items-center gap-2 px-4">
                          <div className="w-4 border-l-2 border-b-2 border-border h-4 rounded-bl-md" />
                          <Connector className="flex-1" />
                        </div>
                      )}

                      {/* Employees */}
                      {dept.employees.length > 0 && (
                        <div className="space-y-2 pl-4 border-l-2 border-border/60 ml-2">
                          <p className="text-xs uppercase tracking-wide text-muted-foreground">
                            {t('orgChart.employees')} ({dept.employees.length})
                          </p>
                          <div className="space-y-2">
                            {dept.employees.map((emp) => (
                              <PersonNode key={emp.id} user={emp} compact />
                            ))}
                          </div>
                        </div>
                      )}

                      {!dept.head && dept.employees.length === 0 && (
                        <p className="text-xs text-muted-foreground text-center py-4">{t('orgChart.noMembers')}</p>
                      )}
                    </div>
                  </CardContent>
                </Card>
              ))}
            </div>
          </div>
        </FadeIn>
      )}

      {/* Unassigned */}
      {data.unassigned.length > 0 && (
        <FadeIn delay={0.2}>
          <Card className="border-dashed border-warning/30 bg-warning/5">
            <CardContent className="p-4 space-y-3">
              <div className="flex items-center gap-2">
                <Users className="h-4 w-4 text-warning" aria-hidden />
                <p className="text-sm font-medium">{t('orgChart.unassigned')}</p>
                <span className="text-xs text-muted-foreground">({data.unassigned.length})</span>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2">
                {data.unassigned.map((user) => (
                  <PersonNode key={user.id} user={user} compact />
                ))}
              </div>
            </CardContent>
          </Card>
        </FadeIn>
      )}
    </div>
  );
}
