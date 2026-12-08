import { io, type Socket } from 'socket.io-client';
import type { JobStatus } from '../api/jobs.ts';

/** What the backend sends when one of the user's jobs changes (see realtime-server.ts). */
export interface JobUpdate {
  id: string;
  status: JobStatus;
  updatedAt: string;
}

type Listener = (update: JobUpdate) => void;

let socket: Socket | null = null;

/**
 * One Socket.IO connection for the whole app, opened the first time something listens.
 * It goes to the same origin as the page (Vite or Nginx forwards /socket.io to the
 * backend), so the browser sends the session cookie with it.
 */
function getSocket(): Socket {
  socket ??= io({ path: '/socket.io', withCredentials: true });
  return socket;
}

/** Calls the listener every time one of the user's jobs changes. Returns a function that stops it. */
export function subscribeToJobs(listener: Listener): () => void {
  const s = getSocket();
  s.on('job:updated', listener);
  return () => {
    s.off('job:updated', listener);
  };
}

/**
 * Calls the listener every time a provider machine connects, disconnects or starts or
 * finishes a job (only providers and administrators receive it). Returns a function that stops it.
 */
export function subscribeToAgents(listener: () => void): () => void {
  const s = getSocket();
  s.on('agents:updated', listener);
  return () => {
    s.off('agents:updated', listener);
  };
}

/** Calls the listener every time the connection is (re)established, to catch up on missed changes. */
export function onReconnect(listener: () => void): () => void {
  const s = getSocket();
  s.io.on('reconnect', listener);
  return () => {
    s.io.off('reconnect', listener);
  };
}

/**
 * Closes the connection. The next listener opens a new one, with the cookie of the
 * new session: call it when the user logs in or out.
 */
export function resetRealtime(): void {
  socket?.disconnect();
  socket = null;
}
