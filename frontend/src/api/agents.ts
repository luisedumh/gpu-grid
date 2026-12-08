/**
 * Typed access to the provider machines (agents) connected to the platform.
 * Mirrors what backend/src/agents/scheduler.ts returns in listAgents().
 */
import { request } from './http.ts';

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
