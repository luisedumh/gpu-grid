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

  it('says nothing about the machine before the job runs', async () => {
    mockFetch(200, makeJob({ status: 'QUEUED' }));
    renderWithProviders(<JobDetail jobId="job-1" />, { user: client });

    expect(await screen.findByText('Attempts')).toBeInTheDocument();
    expect(screen.queryByText('Ran on')).not.toBeInTheDocument();
  });
});
