import { useState } from 'react';
import { niceMax } from '../lib/charts.ts';
import { formatDay } from '../lib/format.ts';

export interface BarSeries {
  key: string;
  label: string;
  /** Colour of the bars, e.g. #059669 */
  color: string;
}

export interface BarChartProps {
  /** One bar per day ("2026-12-14"), oldest first. */
  days: { date: string; values: Record<string, number> }[];
  /** What each bar is made of; several series are stacked, the first one at the bottom. */
  series: BarSeries[];
  /** How a value is written in the axis and the tooltip, e.g. a duration. */
  format?: (value: number) => string;
  /** Short description of the chart, for screen readers and the hidden table. */
  title: string;
  height?: number;
}

/** With many days, only one label of every few fits under the bars. */
function labelStep(count: number) {
  if (count > 16) return Math.ceil(count / 8);
  return count > 10 ? 2 : 1;
}

/**
 * Bar chart of the dashboards: one bar per day, stacked when there are several series.
 * Hovering (or focusing) a bar shows its values. Each series has a name in the legend,
 * so colour is never the only clue, and a hidden table repeats the data for screen readers.
 */
export function BarChart({
  days,
  series,
  format = String,
  title,
  height = 160,
}: Readonly<BarChartProps>) {
  const [active, setActive] = useState<number | null>(null);
  const total = (values: Record<string, number>) =>
    series.reduce((sum, s) => sum + (values[s.key] ?? 0), 0);
  // Without a format of their own, the values are counts (jobs)
  const top = niceMax(Math.max(0, ...days.map((day) => total(day.values))), format === String);
  const labelEvery = labelStep(days.length);

  return (
    // relative: the hidden table stays inside the chart, so it never stretches the page
    <figure className="relative m-0">
      {series.length > 1 && (
        <ul className="mb-3 flex flex-wrap gap-x-4 gap-y-1 text-xs text-slate-600">
          {series.map((s) => (
            <li key={s.key} className="flex items-center gap-1.5">
              <span className="size-2.5 rounded-sm" style={{ backgroundColor: s.color }} />
              {s.label}
            </li>
          ))}
        </ul>
      )}

      <div className="flex gap-2">
        {/* Axis: 0, half and the top, with light lines across the chart */}
        <div
          className="flex w-14 shrink-0 flex-col justify-between text-right text-[11px] text-slate-400"
          style={{ height }}
          aria-hidden
        >
          <span className="-translate-y-1/2">{format(top)}</span>
          <span>{format(top / 2)}</span>
          <span className="translate-y-1/2">{format(0)}</span>
        </div>

        <div className="relative min-w-0 flex-1">
          <div className="absolute inset-x-0 top-0 border-t border-slate-100" aria-hidden />
          <div
            className="absolute inset-x-0 border-t border-slate-100"
            style={{ top: height / 2 }}
            aria-hidden
          />
          <div
            className="relative flex items-end gap-1 border-b border-slate-300"
            style={{ height }}
            onMouseLeave={() => setActive(null)}
          >
            {days.map((day, index) => {
              const dayTotal = total(day.values);
              const shown = series.filter((s) => (day.values[s.key] ?? 0) > 0);
              return (
                <div
                  key={day.date}
                  role="img"
                  tabIndex={0}
                  aria-label={`${formatDay(day.date)}: ${series
                    .map((s) => `${s.label} ${format(day.values[s.key] ?? 0)}`)
                    .join(', ')}`}
                  onMouseEnter={() => setActive(index)}
                  onFocus={() => setActive(index)}
                  onBlur={() => setActive(null)}
                  // The whole column reacts to the mouse, not only the bar: easier to hit
                  className={`relative flex h-full flex-1 cursor-default flex-col justify-end rounded-t outline-none focus-visible:bg-brand-50 ${
                    active === index ? 'bg-slate-50' : ''
                  }`}
                >
                  <div
                    className="mx-auto flex w-full max-w-7 flex-col-reverse gap-0.5"
                    style={{ height: `${(dayTotal / top) * 100}%` }}
                  >
                    {shown.map((s, i) => (
                      <div
                        key={s.key}
                        className={i === shown.length - 1 ? 'rounded-t' : ''}
                        style={{
                          backgroundColor: s.color,
                          flexGrow: day.values[s.key],
                          minHeight: 2,
                        }}
                      />
                    ))}
                  </div>

                  {active === index && (
                    <div
                      role="tooltip"
                      className={`pointer-events-none absolute bottom-full z-10 mb-1 rounded-lg bg-slate-900 px-2.5 py-1.5 text-xs whitespace-nowrap text-white shadow-lg ${
                        index > days.length / 2 ? 'right-0' : 'left-0'
                      }`}
                    >
                      <div className="font-semibold">{formatDay(day.date)}</div>
                      {series.map((s) => (
                        <div key={s.key} className="flex items-center gap-1.5">
                          <span
                            className="size-2 rounded-sm"
                            style={{ backgroundColor: s.color }}
                          />
                          {s.label}: {format(day.values[s.key] ?? 0)}
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
          <div className="mt-1.5 flex h-4 gap-1 text-[11px] text-slate-400" aria-hidden>
            {days.map((day, index) => (
              <span key={day.date} className="relative flex-1">
                {index % labelEvery === (days.length - 1) % labelEvery && (
                  <span className="absolute left-1/2 -translate-x-1/2 whitespace-nowrap">
                    {formatDay(day.date)}
                  </span>
                )}
              </span>
            ))}
          </div>
        </div>
      </div>

      {/* A caption is drawn outside its table, so the whole table goes in a hidden box */}
      <div className="sr-only">
        <table>
          <caption>{title}</caption>
          <thead>
            <tr>
              <th>Day</th>
              {series.map((s) => (
                <th key={s.key}>{s.label}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {days.map((day) => (
              <tr key={day.date}>
                <td>{formatDay(day.date)}</td>
                {series.map((s) => (
                  <td key={s.key}>{format(day.values[s.key] ?? 0)}</td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </figure>
  );
}
