import type { EventEmitter } from 'node:events';

/** The part of a WebSocket the watchdog needs; the tests pass a fake one. */
export type WatchedSocket = EventEmitter & { terminate(): void };

/**
 * SCRUM-55, the agent's side: the backend pings every agent regularly (every 15 s).
 * If no ping or message arrives for timeoutMs, the backend or the network is gone
 * without the connection being closed; the agent then drops the connection itself,
 * which makes it reconnect (see the 'close' handler in agent.ts).
 */
export function watchServer(ws: WatchedSocket, timeoutMs: number, onSilence?: () => void) {
  let timer: ReturnType<typeof setTimeout> | undefined;

  const restart = () => {
    clearTimeout(timer);
    timer = setTimeout(() => {
      onSilence?.();
      ws.terminate();
    }, timeoutMs);
  };

  ws.on('open', restart);
  ws.on('ping', restart);
  ws.on('message', restart);
  ws.on('close', () => clearTimeout(timer));
}
