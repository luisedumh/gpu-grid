import { describe, expect, it, vi } from 'vitest';
import { jobChanged, onJobChanged } from '../../src/lib/job-events.js';

describe('job events', () => {
  it('tells every listener about each change until it stops listening', () => {
    const listener = vi.fn();
    const stop = onJobChanged(listener);

    jobChanged('job-1', 'COMPILING');
    stop();
    jobChanged('job-1', 'QUEUED');

    expect(listener).toHaveBeenCalledTimes(1);
    expect(listener).toHaveBeenCalledWith({ id: 'job-1', status: 'COMPILING' });
  });
});
