import { useEffect, useState } from 'react';
import { FINAL_STATUSES, getJob, type Job } from '../api/jobs.ts';
import { onReconnect, subscribeToJobs } from '../realtime/socket.ts';

interface Snapshot {
  jobId: string;
  job: Job | null;
  error: string | null;
}

/**
 * In case a change is missed (connection lost), the job is also checked now and then.
 * The real-time updates are what make the page change at once.
 */
export const SAFETY_REFRESH_MS = 15_000;

/**
 * Follows a job until it reaches a final state. The backend announces every change of
 * the job in real time (Socket.IO); when one arrives, the job is fetched again.
 */
export function useJob(jobId: string | null) {
  const [snapshot, setSnapshot] = useState<Snapshot | null>(null);

  useEffect(() => {
    if (!jobId) return;
    let cancelled = false;
    let finished = false;

    const load = async () => {
      try {
        const job = await getJob(jobId);
        if (cancelled) return;
        finished = FINAL_STATUSES.includes(job.status);
        setSnapshot({ jobId, job, error: null });
      } catch (err) {
        if (cancelled) return;
        setSnapshot((prev) => ({
          jobId,
          job: prev?.jobId === jobId ? prev.job : null,
          error: (err as Error).message,
        }));
      }
    };

    void load();
    const stopUpdates = subscribeToJobs((update) => {
      if (update.id === jobId) void load();
    });
    const stopReconnect = onReconnect(() => void load());
    const timer = setInterval(() => {
      if (!finished) void load();
    }, SAFETY_REFRESH_MS);

    // Stop following if the job changes or the page is left
    return () => {
      cancelled = true;
      stopUpdates();
      stopReconnect();
      clearInterval(timer);
    };
  }, [jobId]);

  // Only return data that belongs to the job being followed now
  const current = snapshot?.jobId === jobId ? snapshot : null;
  return { job: current?.job ?? null, error: current?.error ?? null };
}
