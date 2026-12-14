import { act, fireEvent, screen, waitFor, within } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { JOB_STATUSES, type Job } from '../api/jobs.ts';
import { emitJobUpdate } from '../test/fake-realtime.ts';
import { client, makeJob, renderWithProviders } from '../test/utils.tsx';
import { JobsPage } from './JobsPage.tsx';

/** A backend whose job list is the one given at each moment. */
function backendWith(state: { jobs: Job[]; total?: number }) {
  const fetch = vi.fn(async (_url: string) => {
    const counts = Object.fromEntries(JOB_STATUSES.map((s) => [s, 0]));
    state.jobs.forEach((job) => counts[job.status]++);
    const total = state.total ?? state.jobs.length;
    return new Response(JSON.stringify({ jobs: state.jobs, counts, total, page: 1, limit: 25 }), {
      status: 200,
    });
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

  /** The query strings the page has asked the backend for. */
  const queries = (fetch: ReturnType<typeof backendWith>) =>
    fetch.mock.calls.map(([url]) => new URL(url, 'http://localhost').searchParams);

  it('searches as the user types, once they stop for a moment', async () => {
    const fetch = backendWith({ jobs: [makeJob()] });
    renderWithProviders(<JobsPage />, { route: '/jobs', user: client });
    await screen.findByText('Vector addition');

    fireEvent.change(screen.getByRole('searchbox', { name: 'Search jobs' }), {
      target: { value: 'matrix' },
    });

    await waitFor(() => expect(queries(fetch).at(-1)?.get('q')).toBe('matrix'));
    // One request for the page and one for the search, not one per letter
    expect(fetch).toHaveBeenCalledTimes(2);
  });

  it('filters by what a summary card counts, and removes the filter with a second click', async () => {
    const fetch = backendWith({ jobs: [makeJob({ status: 'FAILED' })] });
    renderWithProviders(<JobsPage />, { route: '/jobs', user: client });
    await screen.findByText('Vector addition');
    const card = screen.getByRole('button', { name: /With errors/ });

    fireEvent.click(card);
    await waitFor(() => expect(queries(fetch).at(-1)?.get('status')).toBe('errors'));
    expect(card).toHaveAttribute('aria-pressed', 'true');

    fireEvent.click(card);
    await waitFor(() => expect(queries(fetch).at(-1)?.has('status')).toBe(false));
  });

  it('goes through the pages of a long history', async () => {
    const fetch = backendWith({ jobs: [makeJob()], total: 60 });
    renderWithProviders(<JobsPage />, { route: '/jobs', user: client });

    expect(await screen.findByText('Showing 1–25 of 60')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /Next/ }));

    await waitFor(() => expect(queries(fetch).at(-1)?.get('page')).toBe('2'));
  });

  it('says when nothing matches the search, and lets the user clear the filters', async () => {
    const state = { jobs: [makeJob()] };
    const fetch = backendWith(state);
    renderWithProviders(<JobsPage />, { route: '/jobs', user: client });
    await screen.findByText('Vector addition');

    state.jobs = [];
    fireEvent.change(screen.getByLabelText('Filter by type'), { target: { value: 'DOCKER' } });
    expect(await screen.findByText('No jobs match the search')).toBeInTheDocument();

    state.jobs = [makeJob()];
    fireEvent.click(screen.getByRole('button', { name: /Clear filters/ }));
    expect(await screen.findByText('Vector addition')).toBeInTheDocument();
    expect(queries(fetch).at(-1)?.has('kind')).toBe(false);
  });

  it('shows the date and time of each job and the machine that ran it', async () => {
    backendWith({
      jobs: [
        makeJob({
          status: 'COMPLETED',
          createdAt: '2026-12-14T10:30:00.000Z',
          agentName: 'lab-pc',
          gpuName: 'NVIDIA GeForce RTX 3060',
        }),
      ],
    });
    renderWithProviders(<JobsPage />, { route: '/jobs', user: client });

    const row = within((await screen.findByText('Vector addition')).closest('tr')!);
    expect(row.getByText('lab-pc')).toBeInTheDocument();
    expect(row.getByText('NVIDIA GeForce RTX 3060')).toBeInTheDocument();
    expect(row.getByText(/14 Dec 2026/)).toHaveAttribute('dateTime', '2026-12-14T10:30:00.000Z');
  });
});
