import { screen, waitFor, within } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import type { Agent, ExecutedJob } from '../api/agents.ts';
import { emitAgentsUpdate } from '../test/fake-realtime.ts';
import { provider, renderWithProviders } from '../test/utils.tsx';
import { ProvidersPage } from './ProvidersPage.tsx';

function makeAgent(overrides: Partial<Agent> = {}): Agent {
  return {
    id: 'a1',
    name: 'lab-pc-1',
    gpus: [{ name: 'NVIDIA GeForce RTX 3060', memoryMb: 12288, computeCapability: '8.6' }],
    busy: false,
    connectedAt: new Date().toISOString(),
    jobsDone: 0,
    ...overrides,
  };
}

/**
 * Fake backend: GET /api/agents answers each list in turn (the last one from then on),
 * and GET /api/agents/jobs answers the given executed jobs.
 */
function fakeAgents(...answers: Agent[][]) {
  return fakeBackend(answers, []);
}

function fakeBackend(answers: Agent[][], executed: ExecutedJob[]) {
  let call = 0;
  const fetch = vi.fn(async (url: string) => {
    const body = url.startsWith('/api/agents/jobs')
      ? executed
      : answers[Math.min(call++, answers.length - 1)];
    return new Response(JSON.stringify(body), { status: 200 });
  });
  vi.stubGlobal('fetch', fetch);
  return fetch;
}

/** How many times the list of machines was asked for. */
const agentCalls = (fetch: ReturnType<typeof fakeBackend>) =>
  fetch.mock.calls.filter(([url]) => url === '/api/agents').length;

function makeExecutedJob(overrides: Partial<ExecutedJob> = {}): ExecutedJob {
  return {
    id: 'job-1',
    name: 'Matrix multiplication',
    kind: 'CUDA',
    status: 'COMPLETED',
    agentName: 'lab-pc-1',
    gpuName: 'NVIDIA GeForce RTX 3060',
    durationMs: 1840,
    startedAt: new Date().toISOString(),
    finishedAt: new Date().toISOString(),
    ...overrides,
  };
}

describe('ProvidersPage', () => {
  it('shows each connected machine with its GPUs and whether it is busy', async () => {
    fakeAgents([
      makeAgent({ jobsDone: 3 }),
      makeAgent({
        id: 'a2',
        name: 'gaming-laptop',
        busy: true,
        gpus: [{ name: 'NVIDIA GeForce MX550', memoryMb: 2048, computeCapability: '7.5' }],
      }),
    ]);
    renderWithProviders(<ProvidersPage />, { route: '/providers', user: provider });

    await screen.findByText('lab-pc-1');
    const first = within(screen.getByText('lab-pc-1').closest('li')!);
    expect(first.getByText('NVIDIA GeForce RTX 3060')).toBeInTheDocument();
    expect(first.getByText('12 GB · sm 8.6')).toBeInTheDocument();
    expect(first.getByText(/3 jobs finished/)).toBeInTheDocument();
    expect(first.getByText('Free')).toBeInTheDocument();
    const second = within(screen.getByText('gaming-laptop').closest('li')!);
    expect(second.getByText('Running a job')).toBeInTheDocument();
  });

  it('sums up the machines, their GPUs and how many are busy', async () => {
    fakeAgents([
      makeAgent({ busy: true }),
      makeAgent({ id: 'a2', name: 'two-gpus', gpus: [makeAgent().gpus[0], makeAgent().gpus[0]] }),
    ]);
    renderWithProviders(<ProvidersPage />, { route: '/providers', user: provider });

    await screen.findByText('two-gpus');
    const stat = (label: string) => screen.getByText(label).nextElementSibling;
    expect(stat('Machines online')).toHaveTextContent('2');
    expect(stat('GPUs')).toHaveTextContent('3');
    expect(stat('Busy now')).toHaveTextContent('1');
    expect(stat('Free now')).toHaveTextContent('1');
  });

  it('explains how to connect a machine when there is none', async () => {
    fakeAgents([]);
    renderWithProviders(<ProvidersPage />, { route: '/providers', user: provider });

    expect(await screen.findByText('No machines connected')).toBeInTheDocument();
  });

  it('refreshes by itself when the backend says that a machine changed', async () => {
    const fetch = fakeAgents([], [makeAgent({ name: 'new-machine' })]);
    renderWithProviders(<ProvidersPage />, { route: '/providers', user: provider });
    await screen.findByText('No machines connected');

    emitAgentsUpdate();

    expect(await screen.findByText('new-machine')).toBeInTheDocument();
    await waitFor(() => expect(agentCalls(fetch)).toBe(2));
  });

  it('lists the jobs that ran on the machines, with the machine and its GPU', async () => {
    fakeBackend(
      [[makeAgent()]],
      [makeExecutedJob(), makeExecutedJob({ id: 'job-2', name: 'Train', status: 'FAILED' })],
    );
    renderWithProviders(<ProvidersPage />, { route: '/providers', user: provider });

    const table = within(await screen.findByRole('table'));
    const row = within(table.getByText('Matrix multiplication').closest('tr')!);
    expect(row.getByText('lab-pc-1')).toBeInTheDocument();
    expect(row.getByText('NVIDIA GeForce RTX 3060')).toBeInTheDocument();
    expect(row.getByText('Completed')).toBeInTheDocument();
    expect(row.getByText('1.84 s')).toBeInTheDocument();
    expect(table.getByText('Train')).toBeInTheDocument();
    // A provider cannot open the jobs of the clients
    expect(table.queryByRole('link')).not.toBeInTheDocument();
  });

  it('lets administrators open each job', async () => {
    fakeBackend([[makeAgent()]], [makeExecutedJob()]);
    renderWithProviders(<ProvidersPage />, {
      route: '/providers',
      user: { ...provider, role: 'ADMIN' },
    });

    const link = await screen.findByRole('link', { name: 'Matrix multiplication' });
    expect(link).toHaveAttribute('href', '/jobs/job-1');
  });
});
