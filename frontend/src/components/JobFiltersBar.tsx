import { Search, X } from 'lucide-react';
import { useEffect, useEffectEvent, useState } from 'react';
import {
  EMPTY_FILTERS,
  hasFilters,
  SORT_OPTIONS,
  STATUS_OPTIONS,
  type JobFilters,
  type JobSortOption,
} from '../lib/filters.ts';

/** The search is sent once the user stops typing for this long. */
export const SEARCH_DELAY_MS = 300;

interface JobFiltersBarProps {
  filters: JobFilters;
  /** Called with what changed; the list goes back to its first page. */
  onChange: (changes: Partial<JobFilters>) => void;
  /** Machines to choose from (Providers page). Without them, there is no machine filter. */
  machines?: string[];
  /** What the search looks in, shown in the empty box. */
  searchPlaceholder?: string;
}

const field =
  'rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-sm text-slate-700 focus:border-brand-500 focus:outline-none';

/** Search box and filters of a job list: status, type, machine, dates and order. */
export function JobFiltersBar({
  filters,
  onChange,
  machines,
  searchPlaceholder = 'Search by name, id or machine',
}: Readonly<JobFiltersBarProps>) {
  const [text, setText] = useState(filters.q);
  // When the filters are cleared from outside, empty the box too
  const [lastQ, setLastQ] = useState(filters.q);
  if (filters.q !== lastQ) {
    setLastQ(filters.q);
    setText(filters.q);
  }
  const search = useEffectEvent((q: string) => onChange({ q }));

  // Search as the user types, but only once they stop for a moment
  useEffect(() => {
    if (text === filters.q) return;
    const timer = setTimeout(() => search(text), SEARCH_DELAY_MS);
    return () => clearTimeout(timer);
  }, [text, filters.q]);

  return (
    <div className="flex flex-wrap items-center gap-2">
      <label className="relative min-w-56 flex-1">
        <span className="sr-only">Search jobs</span>
        <Search className="pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-slate-400" />
        <input
          type="search"
          value={text}
          onChange={(event) => setText(event.target.value)}
          placeholder={searchPlaceholder}
          maxLength={100}
          className={`${field} w-full pl-8`}
        />
      </label>

      <select
        aria-label="Filter by status"
        value={filters.status}
        onChange={(event) => onChange({ status: event.target.value })}
        className={field}
      >
        {STATUS_OPTIONS.map((option) => (
          <option key={option.value} value={option.value}>
            {option.label}
          </option>
        ))}
      </select>

      <select
        aria-label="Filter by type"
        value={filters.kind}
        onChange={(event) => onChange({ kind: event.target.value as JobFilters['kind'] })}
        className={field}
      >
        <option value="">CUDA and Docker</option>
        <option value="CUDA">CUDA</option>
        <option value="DOCKER">Docker</option>
      </select>

      {machines && (
        <select
          aria-label="Filter by machine"
          value={filters.agent ?? ''}
          onChange={(event) => onChange({ agent: event.target.value || undefined })}
          className={field}
        >
          <option value="">All machines</option>
          {machines.map((name) => (
            <option key={name} value={name}>
              {name}
            </option>
          ))}
        </select>
      )}

      <label className="flex items-center gap-1.5 text-sm text-slate-500">
        From
        <input
          type="date"
          aria-label="From day"
          value={filters.from}
          max={filters.to || undefined}
          onChange={(event) => onChange({ from: event.target.value })}
          className={field}
        />
      </label>
      <label className="flex items-center gap-1.5 text-sm text-slate-500">
        To
        <input
          type="date"
          aria-label="To day"
          value={filters.to}
          min={filters.from || undefined}
          onChange={(event) => onChange({ to: event.target.value })}
          className={field}
        />
      </label>

      <select
        aria-label="Sort by"
        value={filters.sort}
        onChange={(event) => onChange({ sort: event.target.value as JobSortOption })}
        className={field}
      >
        {SORT_OPTIONS.map((option) => (
          <option key={option.value} value={option.value}>
            {option.label}
          </option>
        ))}
      </select>

      {hasFilters(filters) && (
        <button
          type="button"
          onClick={() => {
            setText('');
            onChange({ ...EMPTY_FILTERS, sort: filters.sort, agent: undefined });
          }}
          className="flex items-center gap-1 rounded-lg px-2 py-1.5 text-sm text-slate-500 hover:bg-slate-100 hover:text-slate-800"
        >
          <X className="size-4" /> Clear filters
        </button>
      )}
    </div>
  );
}
