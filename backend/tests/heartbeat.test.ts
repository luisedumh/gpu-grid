import type { Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import WebSocket from 'ws';
import { attachAgentServer } from '../src/agents/agent-server.js';
import type { ServerMessage } from '../src/agents/protocol.js';
import { Scheduler } from '../src/agents/scheduler.js';
import { createApp } from '../src/app.js';
import { prisma } from '../src/lib/prisma.js';
import { createJob } from './helpers.js';

/**
 * SCRUM-55: machines that hang or lose the network do not close their connection,
 * so the backend pings every agent and disconnects the ones that stop answering.
 * Here the ping is every 100 ms instead of 15 s, so the tests are fast.
 */
const TOKEN = 'test-agent-token';
const HEARTBEAT_MS = 100;

let server: Server;
let baseUrl: string;
let scheduler: Scheduler;
const openSockets: WebSocket[] = [];

beforeEach(async () => {
  await prisma.job.deleteMany();
  scheduler = new Scheduler();
  const app = createApp({ agentToken: TOKEN, listAgents: () => scheduler.listAgents() });
  server = app.listen(0);
  attachAgentServer(server, { token: TOKEN, scheduler, heartbeatMs: HEARTBEAT_MS });
  baseUrl = `ws://localhost:${(server.address() as AddressInfo).port}/ws/agent`;
});

afterEach(async () => {
  openSockets.forEach((ws) => ws.terminate());
  openSockets.length = 0;
  await new Promise((resolve) => server.close(resolve));
});

/**
 * A fake agent. With answersPings false it behaves like a machine that has hung:
 * the connection stays open, but nothing answers the pings.
 */
async function connectAgent(name: string, answersPings: boolean) {
  const ws = new WebSocket(baseUrl, {
    headers: { Authorization: `Bearer ${TOKEN}` },
    autoPong: answersPings,
  });
  openSockets.push(ws);
  const messages: ServerMessage[] = [];
  ws.on('message', (data) => messages.push(JSON.parse(data.toString())));
  await new Promise<void>((resolve, reject) => {
    ws.once('open', () => resolve());
    ws.once('error', reject);
  });
  ws.send(
    JSON.stringify({
      type: 'hello',
      name,
      gpus: [{ name: 'Fake GPU', memoryMb: 8192, computeCapability: '8.6' }],
    }),
  );
  return { ws, messages };
}

/** Polls until the check returns something truthy (or fails after 3 s). */
async function waitFor<T>(check: () => T | Promise<T>, timeoutMs = 3000): Promise<NonNullable<T>> {
  const start = Date.now();
  for (;;) {
    const value = await check();
    if (value) return value as NonNullable<T>;
    if (Date.now() - start > timeoutMs) throw new Error('Timed out waiting for condition');
    await new Promise((resolve) => setTimeout(resolve, 20));
  }
}

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

describe('heartbeat', () => {
  it('keeps the agents that answer the pings', async () => {
    const agent = await connectAgent('healthy', true);
    await waitFor(() => scheduler.listAgents().length === 1);

    await sleep(HEARTBEAT_MS * 6);

    expect(scheduler.listAgents()).toHaveLength(1);
    expect(agent.ws.readyState).toBe(WebSocket.OPEN);
  });

  it('disconnects an agent that stops answering', async () => {
    const agent = await connectAgent('frozen', false);
    await waitFor(() => scheduler.listAgents().length === 1);

    // One ping to notice it did not answer, the next one to give up: about 200 ms
    await waitFor(() => agent.ws.readyState === WebSocket.CLOSED);
    expect(scheduler.listAgents()).toHaveLength(0);
  });

  it('puts the job of a frozen agent back in the queue for another machine', async () => {
    const created = await createJob({ name: 'Job', sourceCode: 'int main() {}' });
    const job = await prisma.job.update({
      where: { id: created.id },
      data: { status: 'QUEUED', binaryPath: '/tmp/fake-program' },
    });
    const frozen = await connectAgent('frozen', false);
    await waitFor(() => frozen.messages.find((m) => m.type === 'job'));

    const backup = await connectAgent('backup', true);
    const reassigned = await waitFor(() => backup.messages.find((m) => m.type === 'job'));

    expect(reassigned).toMatchObject({ jobId: job.id });
    const retried = await prisma.job.findUniqueOrThrow({ where: { id: job.id } });
    expect(retried).toMatchObject({ status: 'RUNNING', attempts: 2 });
  });
});
