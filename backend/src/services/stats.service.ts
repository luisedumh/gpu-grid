import type { SessionUser } from '../auth/session.js';
import type { JobStatus } from '../generated/prisma/enums.js';
import { dayOf, lastDays, safeStartOf } from '../lib/days.js';
import { prisma } from '../lib/prisma.js';
import { STATUS_GROUPS, type StatsQuery } from '../schemas/jobs.schema.js';
import { visibleTo } from './jobs.service.js';

/**
 * Figures of the dashboards: the client's (their jobs) and the providers' (use of the
 * GPUs of the machines). Everything is counted in the database except the days of the
 * charts, which depend on the time zone of the user.
 */

const isError = (status: JobStatus) => (STATUS_GROUPS.errors as readonly string[]).includes(status);
const isActive = (status: JobStatus) =>
  (STATUS_GROUPS.active as readonly string[]).includes(status);

/** Of the jobs that have ended, the % that ended well (null if none has ended yet). */
function successRate(completed: number, errors: number) {
  const ended = completed + errors;
  return ended === 0 ? null : Math.round((completed / ended) * 1000) / 10;
}

/**
 * Dashboard of a client (GET /api/jobs/stats): totals of their jobs, how much GPU time
 * they have used, which types and machines, and how many jobs they sent each day.
 */
export async function clientStats({ days, tz }: StatsQuery, viewer: SessionUser) {
  const visible = visibleTo(viewer);
  const chartDays = lastDays(days, tz);
  const [byStatus, byKind, byMachine, recent, timed] = await Promise.all([
    prisma.job.groupBy({
      by: ['status'],
      where: visible,
      _count: { _all: true },
      _sum: { durationMs: true },
    }),
    prisma.job.groupBy({ by: ['kind'], where: visible, _count: { _all: true } }),
    prisma.job.groupBy({
      by: ['agentName'],
      where: { ...visible, agentName: { not: null } },
      _count: { _all: true },
      _sum: { durationMs: true },
    }),
    prisma.job.findMany({
      where: { ...visible, createdAt: { gte: safeStartOf(days) } },
      select: { createdAt: true, status: true, durationMs: true },
    }),
    prisma.job.aggregate({
      where: { ...visible, durationMs: { not: null } },
      _avg: { durationMs: true },
    }),
  ]);

  let jobs = 0;
  let completed = 0;
  let errors = 0;
  let inProgress = 0;
  let gpuMs = 0;
  for (const group of byStatus) {
    const count = group._count._all;
    jobs += count;
    gpuMs += group._sum.durationMs ?? 0;
    if (group.status === 'COMPLETED') completed += count;
    else if (isError(group.status)) errors += count;
    else if (isActive(group.status)) inProgress += count;
  }

  const perDay = new Map(
    chartDays.map((day) => [day, { date: day, completed: 0, errors: 0, other: 0, gpuMs: 0 }]),
  );
  for (const job of recent) {
    const bucket = perDay.get(dayOf(job.createdAt, tz));
    if (!bucket) continue;
    if (job.status === 'COMPLETED') bucket.completed++;
    else if (isError(job.status)) bucket.errors++;
    else bucket.other++;
    bucket.gpuMs += job.durationMs ?? 0;
  }

  return {
    totals: {
      jobs,
      completed,
      errors,
      inProgress,
      gpuMs,
      avgDurationMs: roundOrNull(timed._avg.durationMs),
      successRate: successRate(completed, errors),
    },
    byKind: {
      CUDA: byKind.find((k) => k.kind === 'CUDA')?._count._all ?? 0,
      DOCKER: byKind.find((k) => k.kind === 'DOCKER')?._count._all ?? 0,
    },
    machines: byMachine
      .map((m) => ({ agentName: m.agentName!, jobs: m._count._all, gpuMs: m._sum.durationMs ?? 0 }))
      .sort(mostUsedFirst),
    byDay: [...perDay.values()],
  };
}

/**
 * Dashboard of the providers (GET /api/agents/stats): accumulated use of each GPU of
 * each machine, totals, and jobs and GPU time per day (by the day they started).
 */
export async function providerStats({ days, tz }: StatsQuery) {
  const ran = { agentName: { not: null } };
  const chartDays = lastDays(days, tz);
  const [groups, recent, timed] = await Promise.all([
    prisma.job.groupBy({
      by: ['agentName', 'gpuName', 'status'],
      where: ran,
      _count: { _all: true },
      _sum: { durationMs: true },
      _max: { startedAt: true },
    }),
    prisma.job.findMany({
      where: { ...ran, startedAt: { gte: safeStartOf(days) } },
      select: { startedAt: true, durationMs: true },
    }),
    prisma.job.aggregate({
      where: { ...ran, durationMs: { not: null } },
      _avg: { durationMs: true },
    }),
  ]);

  // One row per GPU of each machine
  const gpus = new Map<
    string,
    {
      agentName: string;
      gpuName: string | null;
      jobs: number;
      completed: number;
      errors: number;
      gpuMs: number;
      lastJobAt: Date | null;
    }
  >();
  const totals = { jobs: 0, completed: 0, errors: 0, running: 0, gpuMs: 0 };
  for (const group of groups) {
    const key = `${group.agentName}\u0000${group.gpuName ?? ''}`;
    const row = gpus.get(key) ?? {
      agentName: group.agentName!,
      gpuName: group.gpuName,
      jobs: 0,
      completed: 0,
      errors: 0,
      gpuMs: 0,
      lastJobAt: null,
    };
    const count = group._count._all;
    const ms = group._sum.durationMs ?? 0;
    row.jobs += count;
    row.gpuMs += ms;
    totals.jobs += count;
    totals.gpuMs += ms;
    if (group.status === 'COMPLETED') {
      row.completed += count;
      totals.completed += count;
    } else if (isError(group.status)) {
      row.errors += count;
      totals.errors += count;
    } else if (group.status === 'RUNNING') {
      totals.running += count;
    }
    const last = group._max.startedAt;
    if (last && (!row.lastJobAt || last > row.lastJobAt)) row.lastJobAt = last;
    gpus.set(key, row);
  }

  const perDay = new Map(chartDays.map((day) => [day, { date: day, jobs: 0, gpuMs: 0 }]));
  for (const job of recent) {
    const bucket = job.startedAt && perDay.get(dayOf(job.startedAt, tz));
    if (!bucket) continue;
    bucket.jobs++;
    bucket.gpuMs += job.durationMs ?? 0;
  }

  return {
    totals: {
      ...totals,
      avgDurationMs: roundOrNull(timed._avg.durationMs),
      successRate: successRate(totals.completed, totals.errors),
    },
    gpus: [...gpus.values()].sort(mostUsedFirst),
    byDay: [...perDay.values()],
  };
}

/** The most GPU time first; on a tie, by name, so the order never changes between visits. */
function mostUsedFirst(
  a: { agentName: string; gpuMs: number },
  b: { agentName: string; gpuMs: number },
) {
  return b.gpuMs - a.gpuMs || a.agentName.localeCompare(b.agentName);
}

function roundOrNull(value: number | null) {
  return value == null ? null : Math.round(value);
}
