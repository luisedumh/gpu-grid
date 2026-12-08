import { afterAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { jobMessage } from '../src/agents/scheduler.js';
import { createApp } from '../src/app.js';
import { prisma } from '../src/lib/prisma.js';
import { createJob, loggedIn, resetDatabase } from './helpers.js';

/**
 * SCRUM-71, mini terminal: POST /api/jobs/:id/commands runs a command line next to the
 * compiled program of a job (e.g. "./program 1000"), as a new job.
 */
const onJobQueued = vi.fn();
let app: ReturnType<typeof createApp>;
let client: Awaited<ReturnType<typeof loggedIn>>;

beforeEach(async () => {
  await resetDatabase();
  onJobQueued.mockClear();
  app = createApp({ onJobQueued });
  client = await loggedIn(app, 'CLIENT');
});

afterAll(() => prisma.$disconnect());

/** A job of the client that compiled and ran: its program is at binaryPath. */
async function compiledJob(clientId = client.user.id) {
  const job = await createJob({ name: 'Vector add', sourceCode: 'int main() {}', clientId });
  return prisma.job.update({
    where: { id: job.id },
    data: { status: 'COMPLETED', binaryPath: '/data/jobs/abc/program', timeoutSeconds: 45 },
  });
}

describe('POST /api/jobs/:id/commands', () => {
  it('queues a new job that runs the command with the program of the job', async () => {
    const parent = await compiledJob();

    const response = await client
      .post(`/api/jobs/${parent.id}/commands`)
      .send({ command: '  ./program 1000  ' });

    expect(response.status).toBe(201);
    expect(response.body.status).toBe('QUEUED');
    const job = await prisma.job.findUniqueOrThrow({ where: { id: response.body.id } });
    expect(job).toMatchObject({
      name: 'Vector add $ ./program 1000',
      kind: 'CUDA',
      command: './program 1000',
      parentJobId: parent.id,
      binaryPath: '/data/jobs/abc/program',
      timeoutSeconds: 45,
      clientId: client.user.id,
    });
    // It is already compiled: straight to the queue, nothing to compile
    expect(onJobQueued).toHaveBeenCalledWith(job.id);
  });

  it('sends the command to the agent with the job', async () => {
    const parent = await compiledJob();
    const { body } = await client.post(`/api/jobs/${parent.id}/commands`).send({ command: 'ls' });
    const job = await prisma.job.findUniqueOrThrow({ where: { id: body.id } });

    expect(jobMessage(job)).toEqual({
      type: 'job',
      jobId: job.id,
      timeoutSeconds: 45,
      kind: 'CUDA',
      binaryPath: `/api/agent/jobs/${job.id}/binary`,
      command: 'ls',
    });
  });

  it('sends no command for a normal job, which runs the program alone', async () => {
    const parent = await compiledJob();

    expect(jobMessage(parent)).toMatchObject({ kind: 'CUDA', command: null });
  });

  it('a command shows no code: it has none of its own', async () => {
    const parent = await compiledJob();
    const { body } = await client.post(`/api/jobs/${parent.id}/commands`).send({ command: 'ls' });

    const response = await client.get(`/api/jobs/${body.id}`);

    expect(response.body).toMatchObject({ command: 'ls', parentJobId: parent.id, files: [] });
  });

  it('rejects an empty command or one that is too long', async () => {
    const parent = await compiledJob();

    const empty = await client.post(`/api/jobs/${parent.id}/commands`).send({ command: '   ' });
    const long = await client
      .post(`/api/jobs/${parent.id}/commands`)
      .send({ command: 'x'.repeat(1001) });

    expect(empty.status).toBe(400);
    expect(long.status).toBe(400);
    expect(await prisma.job.count()).toBe(1);
  });

  it('refuses jobs without a compiled program', async () => {
    const failed = await createJob({
      name: 'Broken',
      sourceCode: 'oops',
      status: 'COMPILE_FAILED',
      clientId: client.user.id,
    });

    const response = await client.post(`/api/jobs/${failed.id}/commands`).send({ command: 'ls' });

    expect(response.status).toBe(409);
    expect(response.body.error).toMatch(/no compiled program/);
  });

  it('does not let a client use the job of another client', async () => {
    const other = await loggedIn(app, 'CLIENT');
    const parent = await compiledJob(other.user.id);

    const response = await client.post(`/api/jobs/${parent.id}/commands`).send({ command: 'ls' });

    expect(response.status).toBe(404);
  });

  it('needs a session, and providers cannot send jobs', async () => {
    const parent = await compiledJob();
    const provider = await loggedIn(app, 'PROVIDER');

    expect(
      (await provider.post(`/api/jobs/${parent.id}/commands`).send({ command: 'ls' })).status,
    ).toBe(403);
  });
});
