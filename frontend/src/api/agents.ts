/**
 * Typed access to the provider machines (agents) connected to the platform.
 * Mirrors what backend/src/agents/scheduler.ts returns in listAgents().
 */
import { request } from './http.ts';
import type { JobKind, JobStatus } from './jobs.ts';

export interface Gpu {
  name: string;
  memoryMb: number;
  /** e.g. "8.6" */
  computeCapability: string;
}

/** A provider machine connected right now. */
export interface Agent {
  id: string;
  name: string;
  gpus: Gpu[];
  /** Running a job right now. */
  busy: boolean;
  connectedAt: string;
  /** Jobs it has finished since it connected. */
  jobsDone: number;
}

export function getAgents(): Promise<Agent[]> {
  return request<Agent[]>('/api/agents');
}

/** A job that ran (or is running) on a provider machine: no code, output or owner. */
export interface ExecutedJob {
  id: string;
  name: string;
  kind: JobKind;
  status: JobStatus;
  agentName: string;
  gpuName: string | null;
  durationMs: number | null;
  startedAt: string;
  finishedAt: string | null;
}

/** The last jobs that ran on the machines, the most recent first. */
export function getExecutedJobs(limit = 20): Promise<ExecutedJob[]> {
  return request<ExecutedJob[]>(`/api/agents/jobs?limit=${limit}`);
}
