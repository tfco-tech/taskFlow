'use client';

import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react';
import {
  Activity,
  CircleAlert,
  CircleCheck,
  CircleX,
  Cpu,
  Database,
  HardDrive,
  MemoryStick,
  MinusCircle,
  RefreshCw,
  Server,
} from 'lucide-react';
import { PageHeader } from '@/components/layouts/page-header';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Progress } from '@/components/ui/progress';
import { Skeleton } from '@/components/ui/skeleton';
import { useTranslation } from '@/context/locale-context';
import { formatDateTime } from '@/lib/date-format';
import { cn } from '@/lib/utils';
import type { HealthCheck, HealthLevel, ResourceUsage, SystemHealth } from '@/lib/system-health';

const POLL_MS = 15_000;
const MAX_LISTED_ITEMS = 12;

const LEVEL_TEXT: Record<HealthLevel, string> = {
  ok: 'text-success',
  warn: 'text-warning',
  critical: 'text-destructive',
  off: 'text-muted-foreground',
};
const LEVEL_BAR: Record<HealthLevel, string> = {
  ok: '[&>div]:bg-success',
  warn: '[&>div]:bg-warning',
  critical: '[&>div]:bg-destructive',
  off: '[&>div]:bg-muted-foreground',
};
const LEVEL_ICON = { ok: CircleCheck, warn: CircleAlert, critical: CircleX, off: MinusCircle };

function formatBytes(bytes: number): string {
  const units = ['B', 'KB', 'MB', 'GB', 'TB'];
  let value = bytes;
  let unit = 0;
  while (value >= 1024 && unit < units.length - 1) {
    value /= 1024;
    unit += 1;
  }
  return `${value.toFixed(unit === 0 || value >= 100 ? 0 : 1)} ${units[unit]}`;
}

function SectionCard({ icon, title, children }: { icon: ReactNode; title: string; children: ReactNode }) {
  return (
    <Card>
      <CardHeader className="p-4 pb-2">
        <CardTitle className="flex items-center gap-2 !text-sm font-semibold">
          {icon}
          {title}
        </CardTitle>
      </CardHeader>
      <CardContent className="space-y-3 p-4 pt-1">{children}</CardContent>
    </Card>
  );
}

function Row({ label, value }: { label: string; value: ReactNode }) {
  return (
    <div className="flex items-baseline justify-between gap-3 text-xs">
      <span className="text-muted-foreground">{label}</span>
      <span className="text-right font-medium tabular-nums">{value}</span>
    </div>
  );
}

function Meter({ percent, level, detail }: { percent: number; level: HealthLevel; detail: string }) {
  return (
    <div className="space-y-1.5">
      <div className="flex items-baseline justify-between gap-2">
        <span className={cn('text-2xl font-semibold tabular-nums', LEVEL_TEXT[level])}>
          {Math.round(percent)}%
        </span>
        <span className="text-xs text-muted-foreground tabular-nums">{detail}</span>
      </div>
      <Progress value={Math.min(100, percent)} className={cn('h-2', LEVEL_BAR[level])} />
    </div>
  );
}

export function SystemHealthClient() {
  const { t } = useTranslation();
  const [health, setHealth] = useState<SystemHealth | null>(null);
  const [unreachable, setUnreachable] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const inFlight = useRef(false);

  const load = useCallback(async () => {
    if (inFlight.current) return;
    inFlight.current = true;
    setRefreshing(true);
    try {
      const res = await fetch('/api/admin/system-health', { cache: 'no-store' });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      setHealth((await res.json()) as SystemHealth);
      setUnreachable(false);
    } catch {
      // Keep the last snapshot visible: it shows what was happening just before the failure.
      setUnreachable(true);
    } finally {
      inFlight.current = false;
      setRefreshing(false);
    }
  }, []);

  useEffect(() => {
    load();
    const timer = setInterval(() => {
      if (!document.hidden) load();
    }, POLL_MS);
    const onVisible = () => {
      if (!document.hidden) load();
    };
    document.addEventListener('visibilitychange', onVisible);
    return () => {
      clearInterval(timer);
      document.removeEventListener('visibilitychange', onVisible);
    };
  }, [load]);

  const used = (r: ResourceUsage) =>
    t('system.usedOf', { used: formatBytes(r.usedBytes), total: formatBytes(r.totalBytes) });
  const orDash = (value: ReactNode) => value ?? '—';
  const uptime = (sec: number) =>
    t('system.uptimeValue', {
      days: Math.floor(sec / 86_400),
      hours: Math.floor((sec % 86_400) / 3_600),
      minutes: Math.floor((sec % 3_600) / 60),
    });

  function checkDetail(check: HealthCheck): string {
    const parts: string[] = [];
    if (check.code === 'missing_items') {
      const items = check.items ?? [];
      const shown = items.slice(0, MAX_LISTED_ITEMS).join(', ');
      const rest = items.length - MAX_LISTED_ITEMS;
      parts.push(`${t(`system.detail.missing_${check.id}`)}: ${shown}${rest > 0 ? ` +${rest}` : ''}`);
    } else if (check.code) {
      parts.push(t(`system.detail.${check.code}`));
    }
    if (check.message) parts.push(check.message);
    if (check.latencyMs !== undefined) parts.push(`${check.latencyMs} ms`);
    return parts.join(' · ');
  }

  const overall: HealthLevel = unreachable ? 'critical' : (health?.status ?? 'off');
  const OverallIcon = LEVEL_ICON[overall];

  return (
    <div>
      <PageHeader
        title={t('system.title')}
        description={t('system.description')}
        icon={<Activity className="h-6 w-6 text-primary" />}
        actions={
          <Button variant="outline" size="sm" className="gap-1.5" onClick={load} disabled={refreshing}>
            <RefreshCw className={cn('h-3.5 w-3.5', refreshing && 'animate-spin')} />
            {t('system.refresh')}
          </Button>
        }
      />

      {!health && !unreachable ? (
        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
          {[0, 1, 2, 3].map((i) => (
            <Skeleton key={i} className="h-36 rounded-lg" />
          ))}
        </div>
      ) : (
        <div className="space-y-4">
          <Card>
            <CardContent className="flex flex-wrap items-center gap-3 p-4">
              <OverallIcon className={cn('h-6 w-6 shrink-0', LEVEL_TEXT[overall])} />
              <div className="min-w-0 flex-1">
                <p className={cn('text-sm font-semibold', LEVEL_TEXT[overall])}>
                  {unreachable ? t('system.unreachable') : t(`system.overall.${overall}`)}
                </p>
                {health && (
                  <p className="text-xs text-muted-foreground">
                    {t('system.checkedAt', { time: formatDateTime(health.checkedAt) })}
                  </p>
                )}
              </div>
            </CardContent>
          </Card>

          {health && (
            <>
              <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
                <SectionCard icon={<Cpu className="h-4 w-4 text-primary" />} title={t('system.cpu')}>
                  {health.cpu ? (
                    <>
                      <Meter
                        percent={health.cpu.percent}
                        level={health.cpu.level}
                        detail={t('system.cores', { count: health.cpu.cores })}
                      />
                      <Row
                        label={t('system.loadAverage')}
                        value={`${health.cpu.load1.toFixed(2)} / ${health.cpu.load5.toFixed(2)} / ${health.cpu.load15.toFixed(2)}`}
                      />
                    </>
                  ) : (
                    <p className="text-xs text-muted-foreground">{t('system.notAvailable')}</p>
                  )}
                </SectionCard>

                <SectionCard icon={<MemoryStick className="h-4 w-4 text-primary" />} title={t('system.memory')}>
                  <Meter percent={health.memory.percent} level={health.memory.level} detail={used(health.memory)} />
                  <Row
                    label={t('system.swap')}
                    value={health.swap ? used(health.swap) : t('system.noSwap')}
                  />
                </SectionCard>

                <SectionCard icon={<HardDrive className="h-4 w-4 text-primary" />} title={t('system.disk')}>
                  {health.disk ? (
                    <>
                      <Meter percent={health.disk.percent} level={health.disk.level} detail={used(health.disk)} />
                      <Row
                        label={t('system.diskFree')}
                        value={formatBytes(health.disk.totalBytes - health.disk.usedBytes)}
                      />
                    </>
                  ) : (
                    <p className="text-xs text-muted-foreground">{t('system.notAvailable')}</p>
                  )}
                </SectionCard>

                <SectionCard icon={<Server className="h-4 w-4 text-primary" />} title={t('system.application')}>
                  <Row label={t('system.appUptime')} value={uptime(health.app.uptimeSec)} />
                  <Row label={t('system.hostUptime')} value={uptime(health.app.hostUptimeSec)} />
                  <Row label={t('system.processMemory')} value={formatBytes(health.app.processRssBytes)} />
                  <Row
                    label={t('system.liveConnections')}
                    value={t('system.liveValue', {
                      connections: health.app.liveConnections,
                      users: health.app.liveUsers,
                    })}
                  />
                  <Row label="Node.js" value={`${health.app.nodeVersion} · ${health.app.environment}`} />
                </SectionCard>
              </div>

              <div className="grid gap-4 lg:grid-cols-2">
                <SectionCard icon={<Activity className="h-4 w-4 text-primary" />} title={t('system.services')}>
                  <ul className="space-y-2.5">
                    {health.checks.map((check) => {
                      const Icon = LEVEL_ICON[check.level];
                      const detail = checkDetail(check);
                      return (
                        <li key={check.id} className="flex items-start gap-2 text-xs">
                          <Icon className={cn('mt-px h-4 w-4 shrink-0', LEVEL_TEXT[check.level])} />
                          <div className="min-w-0 flex-1">
                            <p className="font-medium">{t(`system.check.${check.id}`)}</p>
                            {detail && <p className="break-words text-muted-foreground">{detail}</p>}
                          </div>
                          <span className={cn('shrink-0 font-medium', LEVEL_TEXT[check.level])}>
                            {t(`system.level.${check.level}`)}
                          </span>
                        </li>
                      );
                    })}
                  </ul>
                </SectionCard>

                <SectionCard icon={<Database className="h-4 w-4 text-primary" />} title={t('system.database')}>
                  <Row
                    label={t('system.dbSize')}
                    value={health.database.sizeBytes === null ? '—' : formatBytes(health.database.sizeBytes)}
                  />
                  <Row
                    label={t('system.dbConnections')}
                    value={
                      health.database.connections === null
                        ? '—'
                        : `${health.database.connections} / ${health.database.maxConnections}`
                    }
                  />
                  <Row label={t('system.dbUsers')} value={orDash(health.database.users)} />
                  <Row label={t('system.dbTasks')} value={orDash(health.database.tasks)} />
                  <Row label={t('system.dbAttachments')} value={orDash(health.database.attachments)} />
                </SectionCard>
              </div>
            </>
          )}
        </div>
      )}
    </div>
  );
}
