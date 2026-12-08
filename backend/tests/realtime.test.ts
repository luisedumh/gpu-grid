import type { Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { io as connect, type Socket } from 'socket.io-client';
import request from 'supertest';
import { afterAll, afterEach, beforeEach, describe, expect, it } from 'vitest';
import WebSocket from 'ws';
import { attachAgentServer } from '../src/agents/agent-server.js';
import { Scheduler } from '../src/agents/scheduler.js';
import { createApp } from '../src/app.js';
import { jobChanged } from '../src/lib/job-events.js';
import { prisma } from '../src/lib/prisma.js';
import { agentsChanged } from '../src/lib/agent-events.js';
import {
  AGENTS_UPDATED,
  attachRealtimeServer,
  JOB_UPDATED,
  type JobUpdate,
} from '../src/realtime/realtime-server.js';
import { claimNextJob } from '../src/services/execution.service.js';
import { createJob, createUser, resetDatabase, sessionCookie } from './helpers.js';

const TOKEN = 'test-agent-token';

let server: Server;
let baseUrl: string;
let realtime: ReturnType<typeof attachRealtimeServer>;
const sockets: Socket[] = [];

beforeEach(async () => {
  await resetDatabase();
  const app = createApp({ agentToken: TOKEN });
  server = app.listen(0);
  attachAgentServer(server, { token: TOKEN, scheduler: new Scheduler() });
  realtime = attachRealtimeServer(server);
  baseUrl = `http://localhost:${(server.address() as AddressInfo).port}`;
});

afterEach(async () => {
  sockets.forEach((s) => s.disconnect());
  sockets.length = 0;
  await realtime.close();
  await new Promise((resolve) => server.close(resolve));
});

afterAll(async () => {
  await prisma.$disconnect();
});

/** A browser connected to the real-time server, recording every job update it receives. */
async function browser(cookie?: string) {
  const socket = connect(baseUrl, {
    path: '/socket.io',
    transports: ['websocket'],
    extraHeaders: cookie ? { Cookie: cookie } : {},
    reconnection: false,
  });
  sockets.push(socket);
  const updates: JobUpdate[] = [];
  socket.on(JOB_UPDATED, (update: JobUpdate) => updates.push(update));
  await new Promise<void>((resolve, reject) => {
    socket.once('connect', () => resolve());
    socket.once('connect_error', reject);
  });
  return { socket, updates };
}

/** A logged-in user and their browser. */
async function loggedInBrowser(role: 'CLIENT' | 'PROVIDER' | 'ADMIN' = 'CLIENT') {
  const user = await createUser(role);
  const cookie = await sessionCookie(user);
  return { user, cookie, ...(await browser(cookie)) };
}

/** Waits until the check is true (or fails after 2 s). */
async function waitFor(check: () => boolean) {
  const start = Date.now();
  while (!check()) {
    if (Date.now() - start > 2000) throw new Error('Timed out waiting for condition');
    await new Promise((resolve) => setTimeout(resolve, 20));
  }
}

const pause = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

describe('real-time job updates', () => {
  it('only accepts browsers with a session', async () => {
    await expect(browser()).rejects.toThrow('You need to log in');
    await expect(browser('gpugrid_session=forged')).rejects.toThrow('You need to log in');
  });

  it('tells the client as soon as one of its jobs is created', async () => {
    const ana = await loggedInBrowser();

    const created = await request(server)
      .post('/api/jobs')
      .set('Cookie', ana.cookie)
      .send({ name: 'Job', sourceCode: 'int main() {}' });

    await waitFor(() => ana.updates.length === 1);
    expect(ana.updates[0]).toMatchObject({ id: created.body.id, status: 'PENDING' });
    expect(Date.parse(ana.updates[0].updatedAt)).not.toBeNaN();
  });

  it('sends the changes in the order they happened', async () => {
    const ana = await loggedInBrowser();
    const job = await createJob({ name: 'Ana', sourceCode: 'x', clientId: ana.user.id });

    jobChanged(job.id, 'PENDING');
    jobChanged(job.id, 'COMPILING');
    jobChanged(job.id, 'QUEUED');

    await waitFor(() => ana.updates.length === 3);
    expect(ana.updates.map((u) => u.status)).toEqual(['PENDING', 'COMPILING', 'QUEUED']);
  });

  it('sends each change only to the owner of the job and to administrators', async () => {
    const ana = await loggedInBrowser();
    const bruno = await loggedInBrowser();
    const admin = await loggedInBrowser('ADMIN');
    const job = await createJob({
      name: 'Ana',
      sourceCode: 'x',
      status: 'QUEUED',
      clientId: ana.user.id,
    });

    await claimNextJob();

    await waitFor(() => ana.updates.length === 1 && admin.updates.length === 1);
    expect(ana.updates[0]).toMatchObject({ id: job.id, status: 'RUNNING' });
    expect(admin.updates[0]).toMatchObject({ id: job.id, status: 'RUNNING' });
    await pause(100);
    expect(bruno.updates).toEqual([]);
  });

  it('keeps the agents connection working on the same server', async () => {
    await loggedInBrowser();
    const ws = new WebSocket(`${baseUrl.replace('http', 'ws')}/ws/agent`, {
      headers: { Authorization: `Bearer ${TOKEN}` },
    });
    const welcome = new Promise((resolve) =>
      ws.once('message', (data) => resolve(JSON.parse(data.toString()))),
    );
    await new Promise((resolve) => ws.once('open', resolve));
    ws.send(JSON.stringify({ type: 'hello', name: 'agent', gpus: [] }));

    expect(await welcome).toMatchObject({ type: 'welcome' });
    // Still open after a while: the real-time server does not close it
    await pause(1200);
    expect(ws.readyState).toBe(WebSocket.OPEN);
    ws.terminate();
  });
});

describe('provider machines', () => {
  it('tells providers and administrators when the machines change, but not clients', async () => {
    const provider = await loggedInBrowser('PROVIDER');
    const admin = await loggedInBrowser('ADMIN');
    const client = await loggedInBrowser('CLIENT');
    const received = { provider: 0, admin: 0, client: 0 };
    provider.socket.on(AGENTS_UPDATED, () => received.provider++);
    admin.socket.on(AGENTS_UPDATED, () => received.admin++);
    client.socket.on(AGENTS_UPDATED, () => received.client++);

    agentsChanged();

    await waitFor(() => received.provider === 1 && received.admin === 1);
    await new Promise((resolve) => setTimeout(resolve, 100));
    expect(received.client).toBe(0);
  });
});
