import { EventEmitter } from 'node:events';

/**
 * In-process notice board for the provider machines: the scheduler announces here
 * every time a machine connects, disconnects, starts or finishes a job, and the
 * real-time server tells the Providers page to refresh (like job-events.ts for jobs).
 */
const board = new EventEmitter();

/** Announces that the list of machines, or what one of them is doing, has changed. */
export function agentsChanged(): void {
  board.emit('change');
}

/** Calls the listener on every change; returns a function that stops listening. */
export function onAgentsChanged(listener: () => void): () => void {
  board.on('change', listener);
  return () => {
    board.off('change', listener);
  };
}
