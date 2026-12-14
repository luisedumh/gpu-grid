interface StatCardProps {
  label: string;
  value: number | string;
  /** Optional colour for the number, e.g. text-red-600 */
  tone?: string;
  /** A small line under the number, e.g. "of 12 finished". */
  hint?: string;
  /** Makes the card a button, e.g. to filter the list by what it counts. */
  onClick?: () => void;
  /** The filter of this card is the one applied. */
  selected?: boolean;
}

/** A small box with a figure, as in the mockups' summary row. */
export function StatCard({
  label,
  value,
  tone = 'text-slate-900',
  hint,
  onClick,
  selected = false,
}: Readonly<StatCardProps>) {
  const content = (
    <>
      <div className="text-xs text-slate-500">{label}</div>
      <div className={`mt-1.5 text-2xl font-bold tracking-tight ${tone}`}>{value}</div>
      {hint && <div className="mt-0.5 text-xs text-slate-400">{hint}</div>}
    </>
  );
  const box = `rounded-xl border bg-white px-4 py-3.5 text-left ${
    selected ? 'border-brand-500 ring-1 ring-brand-500' : 'border-slate-200'
  }`;

  if (!onClick) return <div className={box}>{content}</div>;
  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={selected}
      className={`${box} transition-colors hover:border-brand-500`}
    >
      {content}
    </button>
  );
}
