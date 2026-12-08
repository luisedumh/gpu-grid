import { vi } from 'vitest';
import type { JobUpdate } from '../realtime/socket.ts';

/**
 * Stand-in for src/realtime/socket.ts in the tests (see setup.ts): no real connection
 * is opened, and a test announces job changes itself with emitJobUpdate().
 */
const listeners = new Set<(update: JobUpdate) => void>();
const reconnectListeners = new Set<() => void>();
const agentListeners = new Set<() => void>();

export function subscribeToJobs(listener: (update: JobUpdate) => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function subscribeToAgents(listener: () => void) {
  agentListeners.add(listener);
  return () => {
    agentListeners.delete(listener);
  };
}

export function onReconnect(listener: () => void) {
  reconnectListeners.add(listener);
  return () => {
    reconnectListeners.delete(listener);
  };
}

export const resetRealtime = vi.fn();

/** What the backend would send when a job changes. */
export function emitJobUpdate(update: JobUpdate) {
  listeners.forEach((listener) => listener(update));
}

/** What the backend sends when a provider machine changes. */
export function emitAgentsUpdate() {
  agentListeners.forEach((listener) => listener());
}

/** As if the connection had come back after being lost. */
export function emitReconnect() {
  reconnectListeners.forEach((listener) => listener());
}

/** How many parts of the app are listening right now. */
export function listenerCount() {
  return listeners.size + reconnectListeners.size + agentListeners.size;
}

export function resetFakeRealtime() {
  listeners.clear();
  reconnectListeners.clear();
  agentListeners.clear();
  resetRealtime.mockClear();
}
