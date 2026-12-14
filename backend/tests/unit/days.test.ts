import { describe, expect, it } from 'vitest';
import { dayOf, lastDays, safeStartOf } from '../../src/lib/days.js';

describe('days of the charts', () => {
  it('puts each moment on the day of the time zone of the user', () => {
    const lateNight = new Date('2026-12-13T23:30:00Z');

    expect(dayOf(lateNight, 'UTC')).toBe('2026-12-13');
    // 00:30 in Madrid (UTC+1) is already the next day
    expect(dayOf(lateNight, 'Europe/Madrid')).toBe('2026-12-14');
    // 15:30 in Los Angeles is still the same day
    expect(dayOf(lateNight, 'America/Los_Angeles')).toBe('2026-12-13');
  });

  it('lists the last days ending today, oldest first, across months and years', () => {
    const now = new Date('2027-01-02T10:00:00Z');

    expect(lastDays(4, 'UTC', now)).toEqual([
      '2026-12-30',
      '2026-12-31',
      '2027-01-01',
      '2027-01-02',
    ]);
  });

  it('does not skip or repeat days when the clocks change', () => {
    // Spain changes to summer time on 28 March 2027
    const days = lastDays(5, 'Europe/Madrid', new Date('2027-03-30T00:30:00+02:00'));

    expect(days).toEqual(['2027-03-26', '2027-03-27', '2027-03-28', '2027-03-29', '2027-03-30']);
  });

  it('asks the database for a little more than the days shown, so no time zone is left out', () => {
    const now = new Date('2026-12-14T12:00:00Z');
    const start = safeStartOf(7, now);
    const firstDay = lastDays(7, 'Pacific/Kiritimati', now)[0]; // UTC+14

    expect(start.getTime()).toBeLessThan(new Date(`${firstDay}T00:00:00+14:00`).getTime());
  });
});
