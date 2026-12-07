import { act, screen, waitFor } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { JOB_STATUSES, type Job } from '../api/jobs.ts';
import { emitJobUpdate } from '../test/fake-realtime.ts';
import { client, makeJob, renderWithProviders } from '../test/utils.tsx';
import { JobsPage } from './JobsPage.tsx';

/** A backend whose job list is the one given at each moment. */
function backendWith(state: { jobs: Job[] }) {
  const fetch = vi.fn(async () => {
    const counts = Object.fromEntries(JOB_STATUSES.map((s) => [s, 0]));
    state.jobs.forEach((job) => counts[job.status]++);
    return new Response(JSON.stringify({ jobs: state.jobs, counts }), { status: 200 });
  });
  vi.stubGlobal('fetch', fetch);
  return fetch;
}

describe('JobsPage', () => {
  it('reloads the history when the backend announces that a job has changed', async () => {
    const state = { jobs: [makeJob({ status: 'RUNNING' })] };
    const fetch = backendWith(state);
    renderWithProviders(<JobsPage />, { route: '/jobs', user: client });
    expect(await screen.findByText('Running')).toBeInTheDocument();

    state.jobs = [makeJob({ status: 'COMPLETED' })];
    act(() => {
      // Two changes that arrive together trigger a single reload
      emitJobUpdate({ id: 'job-1', status: 'COMPLETED', updatedAt: '2026-12-07T10:00:00.000Z' });
      emitJobUpdate({ id: 'job-1', status: 'COMPLETED', updatedAt: '2026-12-07T10:00:00.000Z' });
    });

    expect(await screen.findAllByText('Completed')).not.toHaveLength(0);
    await waitFor(() => expect(fetch).toHaveBeenCalledTimes(2));
  });
});
