import { screen, waitFor, within } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import type { Agent } from '../api/agents.ts';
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

/** Fake backend: GET /api/agents answers each list in turn (the last one from then on). */
function fakeAgents(...answers: Agent[][]) {
  let call = 0;
  const fetch = vi.fn(async () => {
    const body = answers[Math.min(call++, answers.length - 1)];
    return new Response(JSON.stringify(body), { status: 200 });
  });
  vi.stubGlobal('fetch', fetch);
  return fetch;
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
    await waitFor(() => expect(fetch).toHaveBeenCalledTimes(2));
  });
});
