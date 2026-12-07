import { EventEmitter } from 'node:events';
import type { JobStatus } from '../generated/prisma/enums.js';

/** A job whose status has just changed. */
export interface JobChange {
  id: string;
  status: JobStatus;
}

/**
 * In-process notice board of job changes. The services announce every change of
 * status here, and whoever is interested (the real-time server) listens.
 * The services do not need to know who is listening.
 */
const board = new EventEmitter();

/** Announces that a job has changed to the given status. */
export function jobChanged(id: string, status: JobStatus): void {
  board.emit('change', { id, status } satisfies JobChange);
}

/** Calls the listener on every change; returns a function that stops listening. */
export function onJobChanged(listener: (change: JobChange) => void): () => void {
  board.on('change', listener);
  return () => {
    board.off('change', listener);
  };
}
