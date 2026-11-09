import { promises as fs } from 'fs';
import os from 'os';
import { HeadBucketCommand } from '@aws-sdk/client-s3';
import { Prisma } from '@prisma/client';
import { createS3Client, getBucketConfig } from '@/lib/aws-config';
import { UPLOAD_DIR, useLocalStorage } from '@/lib/file-storage';
import { getLiveClientCount } from '@/lib/live-events';
import { prisma } from '@/lib/prisma';
import { isSlackConfigured } from '@/lib/slack';

export type HealthLevel = 'ok' | 'warn' | 'critical' | 'off';

export type HealthCheck = {
  id: 'database' | 'schema' | 'storage' | 'slack' | 'config';
  level: HealthLevel;
  latencyMs?: number;
  /** Translated by the client; `message` carries raw text when there is no code. */
  code?: 'local' | 's3' | 'not_configured' | 'missing_items' | 'skipped';
  items?: string[];
  message?: string;
};

export type ResourceUsage = {
  usedBytes: number;
  totalBytes: number;
  percent: number;
  level: HealthLevel;
};

export type SystemHealth = {
  status: HealthLevel;
  checkedAt: string;
  /** Null where the platform has no load average (Windows dev machines). */
  cpu: {
    cores: number;
    load1: number;
    load5: number;
    load15: number;
    percent: number;
    level: HealthLevel;
  } | null;
  memory: ResourceUsage & { source: 'container' | 'host' };
  swap: ResourceUsage | null;
  disk: ResourceUsage | null;
  app: {
    uptimeSec: number;
    hostUptimeSec: number;
    nodeVersion: string;
    environment: string;
    processRssBytes: number;
    heapUsedBytes: number;
    liveConnections: number;
    liveUsers: number;
  };
  database: {
    sizeBytes: number | null;
    connections: number | null;
    maxConnections: number | null;
    users: number | null;
    tasks: number | null;
    attachments: number | null;
  };
  checks: HealthCheck[];
};

const CHECK_TIMEOUT_MS = 5_000;
const SLOW_DB_MS = 500;
const SLACK_CACHE_MS = 60_000;
const REQUIRED_ENV = ['DATABASE_URL', 'NEXTAUTH_URL', 'NEXTAUTH_SECRET', 'AUTH_SECRET'];

function levelFor(percent: number, warnAt: number, criticalAt: number): HealthLevel {
  if (percent >= criticalAt) return 'critical';
  if (percent >= warnAt) return 'warn';
  return 'ok';
}

function usage(usedBytes: number, totalBytes: number, warnAt: number, criticalAt: number): ResourceUsage {
  const percent = totalBytes > 0 ? (usedBytes / totalBytes) * 100 : 0;
  return { usedBytes, totalBytes, percent, level: levelFor(percent, warnAt, criticalAt) };
}

function errorMessage(e: unknown): string {
  const text = e instanceof Error ? e.message : String(e);
  // Prisma errors are multi-line with source context; the cause is on the last line.
  const lines = text.split('\n').map((l) => l.trim()).filter(Boolean);
  return (lines[lines.length - 1] ?? 'Unknown error').slice(0, 200);
}

async function withTimeout<T>(work: Promise<T>): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const timeout = new Promise<never>((_, reject) => {
    timer = setTimeout(() => reject(new Error(`Timed out after ${CHECK_TIMEOUT_MS} ms`)), CHECK_TIMEOUT_MS);
  });
  try {
    return await Promise.race([work, timeout]);
  } finally {
    clearTimeout(timer);
  }
}

async function readText(file: string): Promise<string | null> {
  return fs.readFile(file, 'utf8').catch(() => null);
}

/** Memory limit of the container, or null when it is unlimited or not in a cgroup. */
async function readContainerMemory(): Promise<{ used: number; limit: number } | null> {
  const variants = [
    { limit: '/sys/fs/cgroup/memory.max', used: '/sys/fs/cgroup/memory.current', stat: '/sys/fs/cgroup/memory.stat', cacheKey: 'inactive_file' },
    { limit: '/sys/fs/cgroup/memory/memory.limit_in_bytes', used: '/sys/fs/cgroup/memory/memory.usage_in_bytes', stat: '/sys/fs/cgroup/memory/memory.stat', cacheKey: 'total_inactive_file' },
  ];
  for (const v of variants) {
    const limit = Number(await readText(v.limit));
    const current = Number(await readText(v.used));
    // cgroup v1 reports "unlimited" as a huge number, v2 as the word "max" (NaN here).
    if (!Number.isFinite(limit) || limit <= 0 || limit > 2 ** 60 || !Number.isFinite(current)) continue;
    const stat = (await readText(v.stat)) ?? '';
    const cache = Number(stat.match(new RegExp(`^${v.cacheKey} (\\d+)`, 'm'))?.[1] ?? 0);
    return { used: Math.max(0, current - cache), limit };
  }
  return null;
}

async function readMemory(): Promise<SystemHealth['memory']> {
  const container = await readContainerMemory();
  if (container) {
    return { ...usage(container.used, container.limit, 85, 95), source: 'container' };
  }
  const total = os.totalmem();
  return { ...usage(total - os.freemem(), total, 85, 95), source: 'host' };
}

async function readSwap(): Promise<ResourceUsage | null> {
  const info = await readText('/proc/meminfo');
  if (!info) return null;
  const kb = (key: string) => Number(info.match(new RegExp(`^${key}:\\s+(\\d+)`, 'm'))?.[1] ?? 0) * 1024;
  const total = kb('SwapTotal');
  return total > 0 ? usage(total - kb('SwapFree'), total, 60, 90) : null;
}

async function readDisk(): Promise<ResourceUsage | null> {
  try {
    await fs.mkdir(UPLOAD_DIR, { recursive: true });
    const s = await fs.statfs(UPLOAD_DIR);
    const used = (s.blocks - s.bfree) * s.bsize;
    // Same as df: blocks reserved for root do not count as capacity.
    return usage(used, used + s.bavail * s.bsize, 80, 90);
  } catch {
    return null;
  }
}

function readCpu(): SystemHealth['cpu'] {
  if (process.platform === 'win32') return null;
  const cores = os.availableParallelism();
  const [load1, load5, load15] = os.loadavg();
  const percent = (load5 / cores) * 100;
  return { cores, load1, load5, load15, percent, level: levelFor(percent, 80, 100) };
}

async function checkDatabase(): Promise<HealthCheck> {
  const started = performance.now();
  try {
    await withTimeout(prisma.$queryRaw`SELECT 1`);
    const latencyMs = Math.round(performance.now() - started);
    return { id: 'database', level: latencyMs > SLOW_DB_MS ? 'warn' : 'ok', latencyMs };
  } catch (e) {
    return { id: 'database', level: 'critical', message: errorMessage(e) };
  }
}

/** Finds tables and columns Prisma expects but the database lacks (a skipped `prisma db push`). */
async function checkSchema(): Promise<HealthCheck> {
  try {
    const rows = await withTimeout(
      prisma.$queryRaw<{ table_name: string; column_name: string }[]>`
        SELECT table_name, column_name FROM information_schema.columns
        WHERE table_schema = current_schema()`,
    );
    const existing = new Set(rows.map((r) => `${r.table_name}.${r.column_name}`));
    const tables = new Set(rows.map((r) => r.table_name));
    const missing: string[] = [];
    for (const model of Prisma.dmmf.datamodel.models) {
      const table = model.dbName ?? model.name;
      if (!tables.has(table)) {
        missing.push(table);
        continue;
      }
      for (const field of model.fields) {
        if (field.kind === 'object') continue;
        const column = field.dbName ?? field.name;
        if (!existing.has(`${table}.${column}`)) missing.push(`${table}.${column}`);
      }
    }
    return missing.length > 0
      ? { id: 'schema', level: 'critical', code: 'missing_items', items: missing }
      : { id: 'schema', level: 'ok' };
  } catch (e) {
    return { id: 'schema', level: 'critical', message: errorMessage(e) };
  }
}

async function checkStorage(): Promise<HealthCheck> {
  const started = performance.now();
  try {
    if (useLocalStorage()) {
      await fs.mkdir(UPLOAD_DIR, { recursive: true });
      await fs.access(UPLOAD_DIR, fs.constants.W_OK);
      return { id: 'storage', level: 'ok', code: 'local' };
    }
    await createS3Client().send(new HeadBucketCommand({ Bucket: getBucketConfig().bucketName }), {
      abortSignal: AbortSignal.timeout(CHECK_TIMEOUT_MS),
    });
    return { id: 'storage', level: 'ok', code: 's3', latencyMs: Math.round(performance.now() - started) };
  } catch (e) {
    return { id: 'storage', level: 'critical', message: errorMessage(e) };
  }
}

let slackCache: { at: number; result: HealthCheck } | null = null;

/** Verifies the bot token against Slack; cached so that open panels do not spam the API. */
async function checkSlack(): Promise<HealthCheck> {
  if (!isSlackConfigured()) return { id: 'slack', level: 'off', code: 'not_configured' };
  if (slackCache && Date.now() - slackCache.at < SLACK_CACHE_MS) return slackCache.result;

  let result: HealthCheck;
  const started = performance.now();
  try {
    const res = await fetch('https://slack.com/api/auth.test', {
      method: 'POST',
      headers: { Authorization: `Bearer ${process.env.SLACK_BOT_TOKEN?.trim()}` },
      signal: AbortSignal.timeout(CHECK_TIMEOUT_MS),
    });
    const data = (await res.json()) as { ok: boolean; error?: string };
    result = data.ok
      ? { id: 'slack', level: 'ok', latencyMs: Math.round(performance.now() - started) }
      : { id: 'slack', level: 'critical', message: data.error ?? 'auth.test failed' };
  } catch (e) {
    // Slack being unreachable degrades notifications only; the app itself keeps working.
    result = { id: 'slack', level: 'warn', message: errorMessage(e) };
  }
  slackCache = { at: Date.now(), result };
  return result;
}

function checkConfig(): HealthCheck {
  const missing = REQUIRED_ENV.filter((key) => !process.env[key]?.trim());
  return missing.length > 0
    ? { id: 'config', level: 'critical', code: 'missing_items', items: missing }
    : { id: 'config', level: 'ok' };
}

async function optional<T>(load: () => Promise<T>): Promise<T | null> {
  try {
    return await withTimeout(load());
  } catch {
    return null;
  }
}

async function readDatabaseStats(): Promise<SystemHealth['database']> {
  const [size, connections, users, tasks, attachments] = await Promise.all([
    optional(() => prisma.$queryRaw<{ size: bigint }[]>`SELECT pg_database_size(current_database()) AS size`),
    optional(() => prisma.$queryRaw<{ active: bigint; max: string }[]>`
      SELECT (SELECT count(*) FROM pg_stat_activity WHERE datname = current_database()) AS active,
             current_setting('max_connections') AS max`),
    optional(() => prisma.user.count()),
    optional(() => prisma.task.count()),
    optional(() => prisma.attachment.count()),
  ]);
  return {
    sizeBytes: size ? Number(size[0].size) : null,
    connections: connections ? Number(connections[0].active) : null,
    maxConnections: connections ? Number(connections[0].max) : null,
    users,
    tasks,
    attachments,
  };
}

const EMPTY_DATABASE_STATS: SystemHealth['database'] = {
  sizeBytes: null,
  connections: null,
  maxConnections: null,
  users: null,
  tasks: null,
  attachments: null,
};

const LEVEL_RANK: Record<HealthLevel, number> = { off: 0, ok: 1, warn: 2, critical: 3 };

export async function getSystemHealth(): Promise<SystemHealth> {
  const database = await checkDatabase();
  const databaseUp = database.level !== 'critical';

  const [memory, swap, disk, schema, storage, slack, databaseStats] = await Promise.all([
    readMemory(),
    readSwap(),
    readDisk(),
    databaseUp ? checkSchema() : Promise.resolve<HealthCheck>({ id: 'schema', level: 'off', code: 'skipped' }),
    checkStorage(),
    checkSlack(),
    databaseUp ? readDatabaseStats() : Promise.resolve(EMPTY_DATABASE_STATS),
  ]);

  const cpu = readCpu();
  const checks = [database, schema, storage, slack, checkConfig()];
  const process_ = process.memoryUsage();
  const live = getLiveClientCount();

  const status = [...checks.map((c) => c.level), cpu?.level, memory.level, swap?.level, disk?.level]
    .filter((level): level is HealthLevel => Boolean(level))
    .reduce((worst, level) => (LEVEL_RANK[level] > LEVEL_RANK[worst] ? level : worst), 'ok' as HealthLevel);

  return {
    status,
    checkedAt: new Date().toISOString(),
    cpu,
    memory,
    swap,
    disk,
    app: {
      uptimeSec: Math.floor(process.uptime()),
      hostUptimeSec: Math.floor(os.uptime()),
      nodeVersion: process.version,
      environment: process.env.NODE_ENV ?? 'unknown',
      processRssBytes: process_.rss,
      heapUsedBytes: process_.heapUsed,
      liveConnections: live.connections,
      liveUsers: live.users,
    },
    database: databaseStats,
    checks,
  };
}
