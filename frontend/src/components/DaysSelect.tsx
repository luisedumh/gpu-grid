/** Periods the dashboards can show. */
const DAY_OPTIONS = [7, 14, 30, 90] as const;

interface DaysSelectProps {
  value: number;
  onChange: (days: number) => void;
}

/** Chooses how many days the charts of a dashboard show. */
export function DaysSelect({ value, onChange }: Readonly<DaysSelectProps>) {
  return (
    <select
      aria-label="Period of the charts"
      value={value}
      onChange={(event) => onChange(Number(event.target.value))}
      className="rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-sm text-slate-700"
    >
      {DAY_OPTIONS.map((days) => (
        <option key={days} value={days}>
          Last {days} days
        </option>
      ))}
    </select>
  );
}
