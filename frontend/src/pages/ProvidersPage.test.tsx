import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import type { Agent, ExecutedJob, ProviderStats } from '../api/agents.ts';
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

/** Figures of a platform where no job has run yet. */
const NO_USE: ProviderStats = {
  totals: {
    jobs: 0,
    completed: 0,
    errors: 0,
    running: 0,
    gpuMs: 0,
    avgDurationMs: null,
    successRate: null,
  },
  gpus: [],
  byDay: [],
};

/**
 * Fake backend: GET /api/agents answers each list in turn (the last one from then on),
 * GET /api/agents/jobs answers the given executed jobs and GET /api/agents/stats the figures.
 */
function fakeAgents(...answers: Agent[][]) {
  return fakeBackend(answers, []);
}

function fakeBackend(answers: Agent[][], executed: ExecutedJob[], stats = NO_USE) {
  let call = 0;
  const fetch = vi.fn(async (url: string) => {
    let body: unknown;
    if (url.startsWith('/api/agents/jobs')) {
      body = { jobs: executed, total: executed.length, page: 1, limit: 20 };
    } else if (url.startsWith('/api/agents/stats')) {
      body = stats;
    } else {
      body = answers[Math.min(call++, answers.length - 1)];
    }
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

  it('adds up the GPU time given by each GPU of each machine', async () => {
    fakeBackend([[makeAgent()]], [makeExecutedJob()], {
      totals: {
        jobs: 12,
        completed: 9,
        errors: 3,
        running: 0,
        gpuMs: 5_400_000,
        avgDurationMs: 450_000,
        successRate: 75,
      },
      gpus: [
        {
          agentName: 'lab-pc-1',
          gpuName: 'NVIDIA GeForce RTX 3060',
          jobs: 8,
          completed: 7,
          errors: 1,
          gpuMs: 4_050_000,
          lastJobAt: '2026-12-14T10:30:00.000Z',
        },
        {
          agentName: 'old-laptop',
          gpuName: 'NVIDIA GeForce MX550',
          jobs: 4,
          completed: 2,
          errors: 2,
          gpuMs: 1_350_000,
          lastJobAt: null,
        },
      ],
      byDay: [
        { date: '2026-12-13', jobs: 4, gpuMs: 1_800_000 },
        { date: '2026-12-14', jobs: 8, gpuMs: 3_600_000 },
      ],
    });
    renderWithProviders(<ProvidersPage />, { route: '/providers', user: provider });

    await screen.findByText('Accumulated use of each GPU');
    const stat = (label: string) => screen.getByText(label).nextElementSibling;
    expect(stat('GPU time given')).toHaveTextContent('1 h 30 min');
    expect(stat('Success rate')).toHaveTextContent('75 %');
    const usage = within(screen.getByText('Accumulated use of each GPU').closest('section')!);
    const first = within(usage.getByText('lab-pc-1').closest('tr')!);
    expect(first.getByText('1 h 7 min')).toBeInTheDocument();
    expect(first.getByRole('meter')).toHaveAttribute('aria-valuenow', '75');
    // A machine that is not connected now can still be chosen in the filter
    expect(screen.getByRole('option', { name: 'old-laptop' })).toBeInTheDocument();
    // The data of the charts is also in a table, for screen readers
    expect(screen.getByRole('table', { name: 'GPU time given per day' })).toBeInTheDocument();
  });

  it('asks for the jobs of the chosen machine and status', async () => {
    const fetch = fakeBackend([[makeAgent()]], [makeExecutedJob()]);
    renderWithProviders(<ProvidersPage />, { route: '/providers', user: provider });
    await screen.findByText('Matrix multiplication');

    fireEvent.change(screen.getByLabelText('Filter by machine'), {
      target: { value: 'lab-pc-1' },
    });
    fireEvent.change(screen.getByLabelText('Filter by status'), { target: { value: 'errors' } });

    await waitFor(() => {
      const urls = fetch.mock.calls.map(([url]) => url);
      expect(
        urls.some((url) => url.includes('agent=lab-pc-1') && url.includes('status=errors')),
      ).toBe(true);
    });
  });
});
