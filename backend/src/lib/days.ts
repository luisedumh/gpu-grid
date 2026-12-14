/**
 * Days as the user sees them, for the daily charts of the dashboards.
 * A job sent at 00:30 in Madrid (23:30 UTC) belongs to the Madrid day, not the UTC one.
 */

const MS_PER_DAY = 86_400_000;

/** "2026-12-14": the day of a moment in a time zone. */
export function dayOf(moment: Date, timeZone: string): string {
  // en-CA writes dates as YYYY-MM-DD
  return new Intl.DateTimeFormat('en-CA', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(moment);
}

/** The last `count` days ending today, oldest first: ["2026-12-01", ..., "2026-12-14"]. */
export function lastDays(count: number, timeZone: string, now = new Date()): string[] {
  const [year, month, day] = dayOf(now, timeZone).split('-').map(Number);
  // Calendar arithmetic in UTC: no daylight saving changes, so every step is one day
  return Array.from({ length: count }, (_, i) =>
    new Date(Date.UTC(year, month - 1, day - (count - 1 - i))).toISOString().slice(0, 10),
  );
}

/**
 * A moment surely earlier than the start of the first of the last `count` days, in any
 * time zone. Used to ask the database only for recent jobs; the exact days are then
 * worked out with dayOf().
 */
export function safeStartOf(count: number, now = new Date()): Date {
  return new Date(now.getTime() - (count + 1) * MS_PER_DAY);
}
