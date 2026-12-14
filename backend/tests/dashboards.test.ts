import request from 'supertest';
import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import { createApp } from '../src/app.js';
import type { JobKind, JobStatus } from '../src/generated/prisma/enums.js';
import { dayOf } from '../src/lib/days.js';
import { prisma } from '../src/lib/prisma.js';
import { loggedIn, resetDatabase } from './helpers.js';

/** Search, filters and dashboards of clients and providers. */
const app = createApp({ agentToken: 'token', listAgents: () => [] });

let client: Awaited<ReturnType<typeof loggedIn>>;

beforeEach(async () => {
  await resetDatabase();
  client = await loggedIn(app, 'CLIENT');
});

afterAll(async () => {
  await prisma.$disconnect();
});

const HOUR = 3_600_000;
const DAY = 24 * HOUR;

/** Creates a job directly in the database, as if it had already gone through the system. */
function addJob(data: {
  name: string;
  clientId?: string;
  status?: JobStatus;
  kind?: JobKind;
  createdAt?: Date;
  startedAt?: Date;
  durationMs?: number;
  agentName?: string;
  gpuName?: string;
}) {
  return prisma.job.create({
    data: { sourceCode: '', ...data, clientId: data.clientId ?? client.user.id },
  });
}

const names = (body: { jobs: { name: string }[] }) => body.jobs.map((job) => job.name);

describe('searching and filtering My jobs', () => {
  beforeEach(async () => {
    const now = Date.now();
    await addJob({
      name: 'Matrix multiply',
      status: 'COMPLETED',
      createdAt: new Date(now - 3 * DAY),
      durationMs: 900,
      agentName: 'lab-pc',
    });
    await addJob({
      name: 'Vector addition',
      status: 'FAILED',
      createdAt: new Date(now - 2 * DAY),
      durationMs: 4000,
      agentName: 'laptop',
    });
    await addJob({
      name: 'GPU info',
      kind: 'DOCKER',
      status: 'TIMED_OUT',
      createdAt: new Date(now - DAY),
      durationMs: 60_000,
      agentName: 'lab-pc',
    });
    await addJob({ name: 'matrix transpose', status: 'QUEUED', createdAt: new Date(now) });
  });

  it('finds jobs by name without minding capitals, by the start of the id and by machine', async () => {
    const job = await prisma.job.findFirstOrThrow({ where: { name: 'Vector addition' } });

    expect(names((await client.get('/api/jobs?q=MATRIX')).body)).toEqual([
      'matrix transpose',
      'Matrix multiply',
    ]);
    expect(names((await client.get(`/api/jobs?q=${job.id.slice(0, 8)}`)).body)).toEqual([
      'Vector addition',
    ]);
    expect(names((await client.get('/api/jobs?q=laptop')).body)).toEqual(['Vector addition']);
  });

  it('filters by a group of statuses, by type and by dates', async () => {
    const since = new Date(Date.now() - 2.5 * DAY).toISOString();
    const until = new Date(Date.now() - 0.5 * DAY).toISOString();

    expect(names((await client.get('/api/jobs?status=errors')).body)).toEqual([
      'GPU info',
      'Vector addition',
    ]);
    expect(names((await client.get('/api/jobs?kind=DOCKER')).body)).toEqual(['GPU info']);
    expect(names((await client.get(`/api/jobs?from=${since}&to=${until}`)).body)).toEqual([
      'GPU info',
      'Vector addition',
    ]);
  });

  it('sorts by date, duration or name; jobs that have not run go last', async () => {
    expect(names((await client.get('/api/jobs?sort=oldest')).body)[0]).toBe('Matrix multiply');
    expect(names((await client.get('/api/jobs?sort=longest')).body)).toEqual([
      'GPU info',
      'Vector addition',
      'Matrix multiply',
      'matrix transpose',
    ]);
    expect(names((await client.get('/api/jobs?sort=shortest')).body).at(-1)).toBe(
      'matrix transpose',
    );
    expect(names((await client.get('/api/jobs?sort=name')).body)[0]).toBe('GPU info');
  });

  it('answers in pages and says how many jobs match in total', async () => {
    const first = await client.get('/api/jobs?limit=3');
    const second = await client.get('/api/jobs?limit=3&page=2');

    expect(first.body).toMatchObject({ total: 4, page: 1, limit: 3 });
    expect(first.body.jobs).toHaveLength(3);
    expect(names(second.body)).toEqual(['Matrix multiply']);
  });

  it('keeps counting every status over all the jobs, whatever the filters', async () => {
    const response = await client.get('/api/jobs?q=nothing-like-this');

    expect(response.body.total).toBe(0);
    expect(response.body.counts).toMatchObject({ COMPLETED: 1, FAILED: 1, QUEUED: 1 });
  });

  it('shows when and where each job ran in the list', async () => {
    const response = await client.get('/api/jobs?q=info');

    expect(response.body.jobs[0]).toMatchObject({
      kind: 'DOCKER',
      agentName: 'lab-pc',
      durationMs: 60_000,
    });
    expect(response.body.jobs[0]).toHaveProperty('startedAt');
  });

  it('never finds the jobs of other clients', async () => {
    const other = await loggedIn(app, 'CLIENT');

    expect((await other.get('/api/jobs?q=matrix')).body.total).toBe(0);
  });
});

describe('dashboard of a client (GET /api/jobs/stats)', () => {
  it('adds up the jobs, the GPU time used and how many ended well', async () => {
    await addJob({ name: 'a', status: 'COMPLETED', durationMs: 1000, agentName: 'lab-pc' });
    await addJob({ name: 'b', status: 'COMPLETED', durationMs: 3000, agentName: 'laptop' });
    await addJob({ name: 'c', status: 'FAILED', durationMs: 2000, agentName: 'lab-pc' });
    await addJob({ name: 'd', status: 'COMPILE_FAILED' });
    await addJob({ name: 'e', status: 'RUNNING', kind: 'DOCKER', agentName: 'laptop' });

    const response = await client.get('/api/jobs/stats');

    expect(response.status).toBe(200);
    expect(response.body.totals).toEqual({
      jobs: 5,
      completed: 2,
      errors: 2,
      inProgress: 1,
      gpuMs: 6000,
      avgDurationMs: 2000,
      successRate: 50,
    });
    expect(response.body.byKind).toEqual({ CUDA: 4, DOCKER: 1 });
    expect(response.body.machines).toEqual([
      { agentName: 'lab-pc', jobs: 2, gpuMs: 3000 },
      { agentName: 'laptop', jobs: 2, gpuMs: 3000 },
    ]);
  });

  it('gives the jobs sent each day, on the day of the time zone of the user', async () => {
    // Yesterday at 23:30 UTC: still yesterday in London, already today in Madrid
    const today = new Date();
    const lateYesterday = new Date(
      Date.UTC(today.getUTCFullYear(), today.getUTCMonth(), today.getUTCDate() - 1, 23, 30),
    );
    await addJob({ name: 'late', status: 'COMPLETED', createdAt: lateYesterday, durationMs: 500 });
    await addJob({ name: 'old', createdAt: new Date(Date.now() - 30 * DAY) });

    const utc = await client.get('/api/jobs/stats?days=2&tz=UTC');
    const madrid = await client.get('/api/jobs/stats?days=2&tz=Europe/Madrid');
    const bucket = (body: { byDay: { date: string }[] }, tz: string) =>
      body.byDay.find((day) => day.date === dayOf(lateYesterday, tz));

    expect(utc.body.byDay).toHaveLength(2);
    expect(dayOf(lateYesterday, 'UTC')).not.toBe(dayOf(lateYesterday, 'Europe/Madrid'));
    expect(bucket(utc.body, 'UTC')).toMatchObject({
      completed: 1,
      errors: 0,
      other: 0,
      gpuMs: 500,
    });
    expect(bucket(madrid.body, 'Europe/Madrid')).toMatchObject({ completed: 1, gpuMs: 500 });
    // The job of a month ago is not on the chart, but it is in the totals
    expect(utc.body.totals.jobs).toBe(2);
  });

  it('starts empty, without a success rate until a job ends', async () => {
    const response = await client.get('/api/jobs/stats?days=7');

    expect(response.body.totals).toMatchObject({ jobs: 0, avgDurationMs: null, successRate: null });
    expect(response.body.byDay).toHaveLength(7);
  });

  it('only counts the jobs of the user, but all of them for administrators', async () => {
    const other = await loggedIn(app, 'CLIENT');
    await addJob({ name: 'theirs', clientId: other.user.id });
    await addJob({ name: 'mine' });
    const admin = await loggedIn(app, 'ADMIN');

    expect((await client.get('/api/jobs/stats')).body.totals.jobs).toBe(1);
    expect((await admin.get('/api/jobs/stats')).body.totals.jobs).toBe(2);
  });

  it('needs a session and a real time zone', async () => {
    const anonymous = await request(app).get('/api/jobs/stats');

    expect(anonymous.status).toBe(401);
    const response = await client.get('/api/jobs/stats?tz=Mars/Olympus');
    expect(response.status).toBe(400);
    expect(response.body.details[0].field).toBe('tz');
  });
});

describe('dashboard of the providers (GET /api/agents/stats)', () => {
  it('accumulates the use of each GPU of each machine, the most used first', async () => {
    const recent = new Date(Date.now() - HOUR);
    const older = new Date(Date.now() - 2 * HOUR);
    const gpu = { agentName: 'lab-pc', gpuName: 'RTX 3060' };
    await addJob({ name: 'a', status: 'COMPLETED', durationMs: 1000, startedAt: older, ...gpu });
    await addJob({ name: 'b', status: 'FAILED', durationMs: 500, startedAt: recent, ...gpu });
    await addJob({
      name: 'c',
      status: 'COMPLETED',
      durationMs: 9000,
      startedAt: recent,
      agentName: 'laptop',
      gpuName: 'MX550',
    });
    await addJob({
      name: 'd',
      status: 'RUNNING',
      startedAt: recent,
      agentName: 'laptop',
      gpuName: 'MX550',
    });
    await addJob({ name: 'never ran', status: 'QUEUED' });
    const provider = await loggedIn(app, 'PROVIDER');

    const response = await provider.get('/api/agents/stats');

    expect(response.status).toBe(200);
    expect(response.body.totals).toEqual({
      jobs: 4,
      completed: 2,
      errors: 1,
      running: 1,
      gpuMs: 10_500,
      avgDurationMs: 3500,
      successRate: 66.7,
    });
    expect(response.body.gpus).toMatchObject([
      { agentName: 'laptop', gpuName: 'MX550', jobs: 2, completed: 1, errors: 0, gpuMs: 9000 },
      { agentName: 'lab-pc', gpuName: 'RTX 3060', jobs: 2, completed: 1, errors: 1, gpuMs: 1500 },
    ]);
    expect(response.body.gpus[1].lastJobAt).toBe(recent.toISOString());
    expect(response.body.byDay.at(-1)).toMatchObject({ jobs: 4, gpuMs: 10_500 });
  });

  it('is only for providers and administrators', async () => {
    expect((await client.get('/api/agents/stats')).status).toBe(403);
    expect((await (await loggedIn(app, 'ADMIN')).get('/api/agents/stats')).status).toBe(200);
  });
});

describe('jobs run by the machines (GET /api/agents/jobs)', () => {
  beforeEach(async () => {
    const at = (hoursAgo: number) => new Date(Date.now() - hoursAgo * HOUR);
    await addJob({ name: 'Matrix', status: 'COMPLETED', startedAt: at(3), agentName: 'lab-pc' });
    await addJob({ name: 'Vector', status: 'FAILED', startedAt: at(2), agentName: 'laptop' });
    await addJob({ name: 'Matrix 2', status: 'COMPLETED', startedAt: at(1), agentName: 'laptop' });
    await addJob({ name: 'Waiting', status: 'QUEUED' });
  });

  it('filters by machine, search and status, and answers in pages', async () => {
    const provider = await loggedIn(app, 'PROVIDER');

    expect(names((await provider.get('/api/agents/jobs?agent=laptop')).body)).toEqual([
      'Matrix 2',
      'Vector',
    ]);
    expect(names((await provider.get('/api/agents/jobs?q=matrix&status=COMPLETED')).body)).toEqual([
      'Matrix 2',
      'Matrix',
    ]);
    const page = await provider.get('/api/agents/jobs?limit=2&page=2');
    expect(page.body).toMatchObject({ total: 3, page: 2 });
    expect(names(page.body)).toEqual(['Matrix']);
  });

  it('filters by the day the jobs started', async () => {
    const provider = await loggedIn(app, 'PROVIDER');
    const from = new Date(Date.now() - 2.5 * HOUR).toISOString();

    expect(names((await provider.get(`/api/agents/jobs?from=${from}`)).body)).toEqual([
      'Matrix 2',
      'Vector',
    ]);
  });
});
