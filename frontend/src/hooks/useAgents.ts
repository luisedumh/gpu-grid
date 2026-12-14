import { getAgents, getExecutedJobs, getProviderStats } from '../api/agents.ts';
import { filtersToQuery, type JobFilters } from '../lib/filters.ts';
import { subscribeToAgents } from '../realtime/socket.ts';
import { useLive } from './useLive.ts';

/** Jobs per page in the list of jobs run by the machines. */
export const EXECUTED_JOBS_PER_PAGE = 20;

/**
 * The provider machines connected right now. The backend announces every change in real
 * time (Socket.IO): a machine connects, disconnects, starts or finishes a job.
 */
export function useAgents() {
  const { data, error } = useLive(getAgents, subscribeToAgents, 'agents');
  return { agents: data, error };
}

/** One page of the jobs run by the machines that match the filters. */
export function useExecutedJobs(filters: JobFilters) {
  const query = filtersToQuery(filters, EXECUTED_JOBS_PER_PAGE);
  return useLive(() => getExecutedJobs(query), subscribeToAgents, query.toString());
}

/** Accumulated use of the GPUs of the machines, with the days in the user's time zone. */
export function useProviderStats(days: number, timeZone: string) {
  return useLive(() => getProviderStats(days, timeZone), subscribeToAgents, `${days}|${timeZone}`);
}
