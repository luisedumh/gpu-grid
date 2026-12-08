import { useEffect, useState } from 'react';
import { getAgents, getExecutedJobs, type Agent, type ExecutedJob } from '../api/agents.ts';
import { onReconnect, subscribeToAgents } from '../realtime/socket.ts';

/** In case a change is missed (connection lost), the list is also refreshed now and then. */
export const AGENTS_SAFETY_REFRESH_MS = 30_000;

/** Several changes in a row (a job ends and the next one starts) cause a single refresh. */
const DEBOUNCE_MS = 200;

/**
 * The provider machines connected right now and the last jobs they ran. The backend
 * announces every change in real time (Socket.IO): a machine connects, disconnects,
 * starts or finishes a job.
 */
export function useAgents() {
  const [agents, setAgents] = useState<Agent[] | null>(null);
  const [jobs, setJobs] = useState<ExecutedJob[]>([]);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    let debounce: ReturnType<typeof setTimeout> | undefined;

    const load = async () => {
      try {
        const [list, executed] = await Promise.all([getAgents(), getExecutedJobs()]);
        if (cancelled) return;
        setAgents(list);
        setJobs(executed);
        setError(null);
      } catch (err) {
        if (!cancelled) setError((err as Error).message);
      }
    };
    const refreshSoon = () => {
      clearTimeout(debounce);
      debounce = setTimeout(() => void load(), DEBOUNCE_MS);
    };

    void load();
    const stopUpdates = subscribeToAgents(refreshSoon);
    const stopReconnect = onReconnect(refreshSoon);
    const timer = setInterval(() => void load(), AGENTS_SAFETY_REFRESH_MS);
    return () => {
      cancelled = true;
      stopUpdates();
      stopReconnect();
      clearInterval(timer);
      clearTimeout(debounce);
    };
  }, []);

  return { agents, jobs, error };
}
