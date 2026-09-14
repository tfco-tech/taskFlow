'use client';

import { useEffect, useState } from 'react';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { FadeIn, SlideIn } from '@/components/ui/animate';
import { Skeleton } from '@/components/ui/skeleton';
import { PageHeader } from '@/components/layouts/page-header';
import {
  ListTodo,
  PlayCircle,
  Search,
  CheckCircle2,
  XCircle,
  AlertTriangle,
  Building2,
  Users,
  Layers,
} from 'lucide-react';
import {
  STATUS_COLORS,
  STATUS_TINT,
  STATUS_RING,
} from '@/lib/constants';
import { STATUS_KEYS } from '@/lib/i18n/dictionaries';
import { cn } from '@/lib/utils';
import { Tooltip, TooltipTrigger, TooltipContent } from '@/components/ui/tooltip';
import { HelpTip } from '@/components/ui/help-tip';
import { OnboardingGuide } from '@/components/onboarding-guide';
import { useTranslation } from '@/context/locale-context';
import { hasAdminAccess } from '@/lib/admin-access';
import { useLiveRefresh } from '@/context/live-updates-context';
import { Button } from '@/components/ui/button';

const STATUS_ICONS: Record<string, React.ComponentType<{ className?: string; style?: React.CSSProperties }>> = {
  TODO: ListTodo,
  NEW: Layers,
  IN_PROGRESS: PlayCircle,
  REVIEW: Search,
  DONE: CheckCircle2,
  REJECTED: XCircle,
  PROBLEM: AlertTriangle,
};

export function DashboardClient({ role = 'EMPLOYEE', isSuperAdmin = false }: { role?: string; isSuperAdmin?: boolean }) {
  const [stats, setStats] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(false);
  const { t, statusLabels, statusDescriptions } = useTranslation();
  const canSeeDepartments = hasAdminAccess({ role, isSuperAdmin });

  function loadStats() {
    setError(false);
    return fetch('/api/tasks/stats')
      .then((r) => {
        if (!r.ok) throw new Error('stats failed');
        return r.json();
      })
      .then(setStats)
      .catch(() => setError(true));
  }

  useEffect(() => {
    loadStats().finally(() => setLoading(false));
  }, []);

  useLiveRefresh(['stats', 'tasks'], () => {
    loadStats();
  });

  if (loading) {
    return (
      <div className="space-y-8" aria-busy="true" aria-label={t('common.loading')}>
        <div className="space-y-2">
          <Skeleton className="h-9 w-48" />
          <Skeleton className="h-4 w-72" />
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
          {Array.from({ length: 3 }).map((_, i) => (
            <Skeleton key={i} className="h-24 rounded-lg" />
          ))}
        </div>
        <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-6 gap-3">
          {Array.from({ length: 6 }).map((_, i) => (
            <Skeleton key={i} className="h-28 rounded-lg" />
          ))}
        </div>
      </div>
    );
  }

  if (error && !stats) {
    return (
      <div className="rounded-lg border border-border bg-muted/30 p-8 text-center space-y-3" role="alert">
        <p className="font-medium">{t('common.serverError')}</p>
        <p className="text-sm text-muted-foreground">{t('dashboard.loadErrorHint')}</p>
        <Button
          variant="outline"
          onClick={() => {
            setLoading(true);
            loadStats().finally(() => setLoading(false));
          }}
        >
          {t('common.retry')}
        </Button>
      </div>
    );
  }

  const counts = stats?.counts ?? {};
  const departments = stats?.departments ?? [];
  const totalTasks = Object.values(counts).reduce((a: number, b: any) => a + (Number(b) || 0), 0);
  const activeTasks = (counts.NEW ?? 0) + (counts.IN_PROGRESS ?? 0) + (counts.REVIEW ?? 0);
  const doneTasks = counts.DONE ?? 0;
  const donePct = totalTasks > 0 ? Math.round((doneTasks / totalTasks) * 100) : 0;

  return (
    <div className="space-y-8">
      <FadeIn>
        <PageHeader
          title={t('dashboard.title')}
          description={t('dashboard.subtitle')}
          tip={<HelpTip text={t('dashboard.helpTip')} />}
        />
      </FadeIn>

      <FadeIn>
        <OnboardingGuide role={role} isSuperAdmin={isSuperAdmin} />
      </FadeIn>

      <section aria-label={t('dashboard.totalTasks')}>
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
          <SlideIn from="bottom">
            <div className="flex items-center gap-4 rounded-lg border border-border bg-surface-elevated p-5">
              <div className="rounded-md bg-primary/12 p-3">
                <Layers className="h-5 w-5 text-primary" aria-hidden />
              </div>
              <div>
                <p className="text-3xl font-bold font-mono leading-none tabular-nums">{totalTasks}</p>
                <p className="text-sm text-muted-foreground mt-1">{t('dashboard.totalTasks')}</p>
              </div>
            </div>
          </SlideIn>
          <SlideIn from="bottom" delay={0.04}>
            <div className="flex items-center gap-4 rounded-lg border border-border bg-surface-elevated p-5">
              <div className="rounded-md bg-warning/12 p-3">
                <PlayCircle className="h-5 w-5 text-warning" aria-hidden />
              </div>
              <div>
                <p className="text-3xl font-bold font-mono leading-none tabular-nums">{activeTasks}</p>
                <p className="text-sm text-muted-foreground mt-1">{t('dashboard.activeNow')}</p>
              </div>
            </div>
          </SlideIn>
          <SlideIn from="bottom" delay={0.08}>
            <div className="flex items-center gap-4 rounded-lg border border-border bg-surface-elevated p-5">
              <div className="rounded-md bg-success/12 p-3">
                <CheckCircle2 className="h-5 w-5 text-success" aria-hidden />
              </div>
              <div className="flex-1 min-w-0">
                <p className="text-3xl font-bold font-mono leading-none tabular-nums">{donePct}%</p>
                <p className="text-sm text-muted-foreground mt-1">{t('dashboard.donePercent', { count: doneTasks })}</p>
                <div className="mt-2 h-1.5 w-full rounded-full bg-muted overflow-hidden" role="progressbar" aria-valuenow={donePct} aria-valuemin={0} aria-valuemax={100}>
                  <div className="h-full rounded-full bg-success transition-[width] duration-slow ease-standard" style={{ width: `${donePct}%` }} />
                </div>
              </div>
            </div>
          </SlideIn>
        </div>
      </section>

      <section>
        <h2 className="text-xs font-semibold text-muted-foreground uppercase tracking-wide mb-3">
          {t('dashboard.byStatus')}
        </h2>
        <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-6 gap-3">
          {STATUS_KEYS.map((key, i) => {
            const Icon = STATUS_ICONS[key] ?? ListTodo;
            const label = statusLabels[key] ?? key;
            return (
              <SlideIn key={key} from="bottom" delay={Math.min(i * 0.04, 0.2)}>
                <Tooltip>
                  <TooltipTrigger asChild>
                    <div
                      className={cn(
                        'relative overflow-hidden cursor-help rounded-lg border border-transparent p-4 text-center transition-all duration-fast ease-standard',
                        STATUS_TINT[key],
                        STATUS_RING[key]
                      )}
                    >
                      <div
                        className="inline-flex rounded-md p-2"
                        style={{ backgroundColor: STATUS_COLORS[key]?.bg ?? 'transparent' }}
                      >
                        <Icon className="h-5 w-5" style={{ color: STATUS_COLORS[key]?.text }} aria-hidden />
                      </div>
                      <p className="text-2xl font-bold font-mono mt-3 tabular-nums">{counts[key] ?? 0}</p>
                      <p className="text-xs text-muted-foreground mt-1">{label}</p>
                    </div>
                  </TooltipTrigger>
                  <TooltipContent side="bottom" className="max-w-xs text-xs">{statusDescriptions[key]}</TooltipContent>
                </Tooltip>
              </SlideIn>
            );
          })}
        </div>
      </section>

      {canSeeDepartments && (
        <FadeIn delay={0.12}>
          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2 text-lg">
                <Building2 className="h-5 w-5 text-primary" aria-hidden />
                {t('dashboard.departmentsTitle')}
              </CardTitle>
            </CardHeader>
            <CardContent>
              {(departments?.length ?? 0) === 0 ? (
                <p className="text-muted-foreground text-sm">{t('dashboard.noDepartments')}</p>
              ) : (
                <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
                  {departments.map((dept: any) => (
                    <div
                      key={dept?.id}
                      className="rounded-md border border-border bg-muted/30 p-4 transition-colors duration-fast ease-standard hover:border-primary/40 hover:bg-muted/50"
                    >
                      <div className="flex items-center gap-2">
                        <div className="rounded-md bg-primary/12 p-1.5">
                          <Building2 className="h-4 w-4 text-primary" aria-hidden />
                        </div>
                        <p className="font-semibold truncate">{dept?.name ?? ''}</p>
                      </div>
                      <div className="flex gap-4 mt-3 text-sm">
                        <span className="flex items-center gap-1 text-muted-foreground">
                          <Users className="h-3.5 w-3.5" aria-hidden />
                          {dept?._count?.employees ?? 0} {t('common.employeesShort')}
                        </span>
                        <span className="flex items-center gap-1 text-muted-foreground">
                          <ListTodo className="h-3.5 w-3.5" aria-hidden />
                          {dept?._count?.tasks ?? 0} {t('common.tasksShort')}
                        </span>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </CardContent>
          </Card>
        </FadeIn>
      )}
    </div>
  );
}
