import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import { Route, Routes } from 'react-router';
import { describe, expect, it } from 'vitest';
import type { ClientStats } from '../api/jobs.ts';
import { emitJobUpdate } from '../test/fake-realtime.ts';
import { client, mockFetch, renderWithProviders } from '../test/utils.tsx';
import { DashboardPage } from './DashboardPage.tsx';

const STATS: ClientStats = {
  totals: {
    jobs: 10,
    completed: 6,
    errors: 2,
    inProgress: 2,
    gpuMs: 754_000,
    avgDurationMs: 94_250,
    successRate: 75,
  },
  byKind: { CUDA: 8, DOCKER: 2 },
  machines: [
    { agentName: 'lab-pc', jobs: 6, gpuMs: 600_000 },
    { agentName: 'laptop', jobs: 2, gpuMs: 154_000 },
  ],
  byDay: [
    { date: '2026-12-13', completed: 2, errors: 1, other: 0, gpuMs: 300_000 },
    { date: '2026-12-14', completed: 4, errors: 1, other: 2, gpuMs: 454_000 },
  ],
};

/** The dashboard, with My jobs behind it to check where its links lead. */
function renderDashboard() {
  return renderWithProviders(
    <Routes>
      <Route path="/dashboard" element={<DashboardPage />} />
      <Route path="/jobs" element={<p>My jobs page</p>} />
    </Routes>,
    { route: '/dashboard', user: client },
  );
}

describe('DashboardPage', () => {
  it('sums up the jobs, how they ended and the GPU time used', async () => {
    mockFetch(200, STATS);
    renderDashboard();

    await screen.findByText('Jobs sent');
    const stat = (label: string) => screen.getByText(label).nextElementSibling;
    expect(stat('Jobs sent')).toHaveTextContent('10');
    expect(stat('Success rate')).toHaveTextContent('75 %');
    expect(screen.getByText('6 of 8 finished')).toBeInTheDocument();
    expect(stat('GPU time used')).toHaveTextContent('12 min 34 s');
    expect(screen.getByText('Average job: 1 min 34 s')).toBeInTheDocument();
  });

  it('shows the machines that ran the jobs, with their share of the GPU time', async () => {
    mockFetch(200, STATS);
    renderDashboard();

    const row = within((await screen.findByText('lab-pc')).closest('tr')!);
    expect(row.getByText('10 min')).toBeInTheDocument();
    expect(row.getByRole('meter')).toHaveAttribute('aria-valuenow', '80');
    expect(screen.getByRole('table', { name: 'Jobs sent per day' })).toBeInTheDocument();
  });

  it('asks for the days chosen, in the time zone of the browser', async () => {
    const fetch = mockFetch(200, STATS);
    renderDashboard();
    await screen.findByText('Jobs sent');

    fireEvent.change(screen.getByLabelText('Period of the charts'), { target: { value: '30' } });

    await waitFor(() => {
      const [lastUrl] = (fetch.mock.calls.at(-1) ?? []) as unknown[];
      const url = new URL(String(lastUrl), 'http://localhost');
      expect(url.pathname).toBe('/api/jobs/stats');
      expect(url.searchParams.get('days')).toBe('30');
      expect(url.searchParams.get('tz')).toBe(Intl.DateTimeFormat().resolvedOptions().timeZone);
    });
  });

  it('opens My jobs with only the jobs with errors', async () => {
    mockFetch(200, STATS);
    const { store } = renderDashboard();

    fireEvent.click(await screen.findByRole('button', { name: /With errors/ }));

    expect(await screen.findByText('My jobs page')).toBeInTheDocument();
    expect(store.getState().jobs.filters.status).toBe('errors');
  });

  it('updates by itself when a job changes', async () => {
    const fetch = mockFetch(200, STATS);
    renderDashboard();
    await screen.findByText('Jobs sent');

    emitJobUpdate({ id: 'job-1', status: 'COMPLETED', updatedAt: '2026-12-14T10:00:00.000Z' });

    await waitFor(() => expect(fetch).toHaveBeenCalledTimes(2));
  });

  it('invites to send a first job when there is nothing yet', async () => {
    mockFetch(200, { ...STATS, totals: { ...STATS.totals, jobs: 0 }, machines: [] });
    renderDashboard();

    expect(await screen.findByText('Nothing to show yet')).toBeInTheDocument();
  });
});
