/** Helpers of the mini terminal (components/MiniTerminal.tsx). */

/**
 * Position in the history after pressing up or down: up goes to older commands (it stops
 * at the first one); down goes to newer ones, and past the last one, to an empty line (null).
 */
export function moveInHistory(key: string, current: number | null, count: number) {
  if (key === 'ArrowUp') return Math.max(0, (current ?? count) - 1);
  if (current === null || current >= count - 1) return null;
  return current + 1;
}
