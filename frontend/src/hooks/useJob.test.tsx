import { act, renderHook, waitFor } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import type { Job } from '../api/jobs.ts';
import { emitJobUpdate, emitReconnect, listenerCount } from '../test/fake-realtime.ts';
import { makeJob } from '../test/utils.tsx';
import { useJob } from './useJob.ts';

/** A backend whose job answers are taken, in order, from the list (the last one repeats). */
function backendAnswering(...jobs: Job[]) {
  let call = 0;
  const fetch = vi.fn(async () => {
    const job = jobs[Math.min(call++, jobs.length - 1)];
    return new Response(JSON.stringify(job), { status: 200 });
  });
  vi.stubGlobal('fetch', fetch);
  return fetch;
}

const update = (id: string, status: Job['status']) => ({
  id,
  status,
  updatedAt: new Date().toISOString(),
});

describe('useJob', () => {
  it('loads the job and loads it again as soon as the backend announces a change', async () => {
    const fetch = backendAnswering(makeJob({ status: 'COMPILING' }), makeJob({ status: 'QUEUED' }));
    const { result } = renderHook(() => useJob('job-1'));
    await waitFor(() => expect(result.current.job?.status).toBe('COMPILING'));

    act(() => emitJobUpdate(update('job-1', 'QUEUED')));

    await waitFor(() => expect(result.current.job?.status).toBe('QUEUED'));
    expect(fetch).toHaveBeenCalledTimes(2);
    expect(fetch).toHaveBeenLastCalledWith('/api/jobs/job-1', expect.anything());
  });

  it('ignores the changes of other jobs', async () => {
    const fetch = backendAnswering(makeJob({ status: 'RUNNING' }));
    const { result } = renderHook(() => useJob('job-1'));
    await waitFor(() => expect(result.current.job).not.toBeNull());

    act(() => emitJobUpdate(update('job-2', 'COMPLETED')));

    expect(fetch).toHaveBeenCalledTimes(1);
  });

  it('catches up after the connection comes back', async () => {
    const fetch = backendAnswering(
      makeJob({ status: 'RUNNING' }),
      makeJob({ status: 'COMPLETED' }),
    );
    const { result } = renderHook(() => useJob('job-1'));
    await waitFor(() => expect(result.current.job?.status).toBe('RUNNING'));

    act(() => emitReconnect());

    await waitFor(() => expect(result.current.job?.status).toBe('COMPLETED'));
    expect(fetch).toHaveBeenCalledTimes(2);
  });

  it('stops listening when the job is no longer shown', async () => {
    backendAnswering(makeJob());
    const { unmount } = renderHook(() => useJob('job-1'));
    expect(listenerCount()).toBe(2);

    unmount();

    expect(listenerCount()).toBe(0);
  });
});
