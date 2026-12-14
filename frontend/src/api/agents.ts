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

/** Answer of GET /api/agents/jobs: one page of the jobs that match the filters. */
export interface ExecutedJobList {
  jobs: ExecutedJob[];
  total: number;
  page: number;
  limit: number;
}

/** The jobs that ran on the machines that match the filters (see lib/filters.ts). */
export function getExecutedJobs(query: URLSearchParams): Promise<ExecutedJobList> {
  return request<ExecutedJobList>(`/api/agents/jobs?${query}`);
}

/** Accumulated use of one GPU of a machine. */
export interface GpuUsage {
  agentName: string;
  gpuName: string | null;
  jobs: number;
  completed: number;
  errors: number;
  gpuMs: number;
  lastJobAt: string | null;
}

/** Figures of the dashboard of the providers (GET /api/agents/stats). Times in milliseconds. */
export interface ProviderStats {
  totals: {
    jobs: number;
    completed: number;
    errors: number;
    running: number;
    gpuMs: number;
    avgDurationMs: number | null;
    successRate: number | null;
  };
  /** One row per GPU of each machine, the most used first. */
  gpus: GpuUsage[];
  /** Jobs started and GPU time each day ("2026-12-14"), oldest first. */
  byDay: { date: string; jobs: number; gpuMs: number }[];
}

export function getProviderStats(days: number, timeZone: string): Promise<ProviderStats> {
  const query = new URLSearchParams({ days: String(days), tz: timeZone });
  return request<ProviderStats>(`/api/agents/stats?${query}`);
}
