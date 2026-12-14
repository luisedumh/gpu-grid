import type { ReactNode } from 'react';

interface PanelProps {
  title: string;
  /** Something on the right of the title, e.g. a link or a selector. */
  action?: ReactNode;
  children: ReactNode;
  className?: string;
}

/** A white box with a title, for each part of the dashboards. */
export function Panel({ title, action, children, className = '' }: Readonly<PanelProps>) {
  return (
    <section className={`rounded-xl border border-slate-200 bg-white ${className}`}>
      <div className="flex items-center justify-between gap-3 border-b border-slate-200 px-4 py-2.5">
        <h2 className="text-sm font-semibold">{title}</h2>
        {action}
      </div>
      <div className="p-4">{children}</div>
    </section>
  );
}

interface ShareBarProps {
  /** Part of the total, between 0 and 1. */
  fraction: number;
  label: string;
}

/** A thin horizontal bar with the share of a total, e.g. of the GPU time. */
export function ShareBar({ fraction, label }: Readonly<ShareBarProps>) {
  const percent = Math.round(Math.min(1, Math.max(0, fraction)) * 100);
  return (
    <div className="flex items-center gap-2">
      <div
        role="meter"
        aria-label={label}
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={percent}
        className="h-1.5 w-24 overflow-hidden rounded-full bg-slate-100"
      >
        <div className="h-full rounded-full bg-brand-500" style={{ width: `${percent}%` }} />
      </div>
      <span className="w-9 text-right text-xs text-slate-500">{percent} %</span>
    </div>
  );
}
