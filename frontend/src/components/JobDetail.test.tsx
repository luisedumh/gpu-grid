import { screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { client, makeJob, mockFetch, renderWithProviders } from '../test/utils.tsx';
import { JobDetail } from './JobDetail.tsx';

describe('JobDetail', () => {
  it('says which machine and GPU ran the job', async () => {
    mockFetch(
      200,
      makeJob({ status: 'COMPLETED', agentName: 'lab-pc-1', gpuName: 'NVIDIA GeForce RTX 3060' }),
    );
    renderWithProviders(<JobDetail jobId="job-1" />, { user: client });

    expect(await screen.findByText('lab-pc-1 · NVIDIA GeForce RTX 3060')).toBeInTheDocument();
  });

  it('says when the job was sent, started and finished, and how long it waited', async () => {
    mockFetch(
      200,
      makeJob({
        status: 'COMPLETED',
        createdAt: '2026-12-14T10:00:00.000Z',
        startedAt: '2026-12-14T10:00:04.500Z',
        finishedAt: '2026-12-14T10:00:06.000Z',
      }),
    );
    renderWithProviders(<JobDetail jobId="job-1" />, { user: client });

    expect(await screen.findByText('Started')).toBeInTheDocument();
    expect(screen.getByText('Waited').nextElementSibling).toHaveTextContent('4.50 s');
  });

  it('says nothing about the machine before the job runs', async () => {
    mockFetch(200, makeJob({ status: 'QUEUED' }));
    renderWithProviders(<JobDetail jobId="job-1" />, { user: client });

    expect(await screen.findByText('Attempts')).toBeInTheDocument();
    expect(screen.queryByText('Ran on')).not.toBeInTheDocument();
  });

  it('shows the command of a job of the mini terminal, and offers the terminal', async () => {
    mockFetch(
      200,
      makeJob({ status: 'COMPLETED', command: './program 1000', parentJobId: 'job-0', files: [] }),
    );
    renderWithProviders(<JobDetail jobId="job-1" />, { user: client });

    expect(await screen.findByText('./program 1000')).toBeInTheDocument();
    expect(screen.getByLabelText('Command')).toBeInTheDocument();
  });
});
