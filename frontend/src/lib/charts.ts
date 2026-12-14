/** Helpers of the charts of the dashboards. */

/**
 * Colours of the charts. The three of the statuses match the badges of the jobs and were
 * checked for colour blindness (they stay apart for deutan, protan and tritan vision) and
 * for contrast on white; the legend always names them too.
 */
export const CHART_COLORS = {
  completed: '#059669',
  errors: '#ef4444',
  inProgress: '#3b82f6',
  /** Single-series charts: the colour of the brand. */
  brand: '#5b3fd6',
} as const;

/**
 * A round number just above the highest bar, so the axis shows 0, half and that number.
 * For counts (jobs), the half is a whole number too: 3 jobs -> 4, not 5 (half 2.5).
 */
export function niceMax(value: number, counts = false): number {
  if (value <= 0) return counts ? 2 : 1;
  if (counts && value <= 10) return Math.ceil(value / 2) * 2;
  const magnitude = 10 ** Math.floor(Math.log10(value));
  const step = [1, 2, 2.5, 5, 10].find((n) => n * magnitude >= value) ?? 10;
  return step * magnitude;
}
