import { describe, expect, it } from 'vitest';
import { niceMax } from './charts.ts';
import { formatDay, formatDuration, formatPercent, formatTotalTime } from './format.ts';

describe('formatTotalTime', () => {
  it('writes each amount of time in the unit that reads best', () => {
    expect(formatTotalTime(null)).toBe('—');
    expect(formatTotalTime(850)).toBe('850 ms');
    expect(formatTotalTime(12_340)).toBe('12.3 s');
    expect(formatTotalTime(5 * 60_000)).toBe('5 min');
    expect(formatTotalTime(5 * 60_000 + 3000)).toBe('5 min 3 s');
    expect(formatTotalTime(2 * 3_600_000)).toBe('2 h');
    expect(formatTotalTime(2 * 3_600_000 + 15 * 60_000)).toBe('2 h 15 min');
  });

  it('keeps the shorter format of the durations of a single job', () => {
    expect(formatDuration(1840)).toBe('1.84 s');
  });
});

describe('days, percentages and axes of the charts', () => {
  it('writes a day of the charts briefly', () => {
    expect(formatDay('2026-12-14')).toBe('14 Dec');
  });

  it('writes percentages, or a dash when there is nothing to compute them from', () => {
    expect(formatPercent(75)).toBe('75 %');
    expect(formatPercent(66.666)).toBe('66.7 %');
    expect(formatPercent(null)).toBe('—');
  });

  it('rounds the top of the axis up to a round number', () => {
    expect(niceMax(0)).toBe(1);
    expect(niceMax(7)).toBe(10);
    expect(niceMax(180_000)).toBe(200_000);
    expect(niceMax(2300)).toBe(2500);
  });

  it('keeps the half of the axis a whole number when counting jobs', () => {
    expect(niceMax(0, true)).toBe(2);
    expect(niceMax(3, true)).toBe(4);
    expect(niceMax(10, true)).toBe(10);
    expect(niceMax(13, true)).toBe(20);
  });
});
