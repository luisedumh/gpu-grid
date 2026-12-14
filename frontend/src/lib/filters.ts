/**
 * Search and filters of the job lists (My jobs and the jobs run by the machines),
 * and how they are sent to the API.
 */
import type { JobKind } from '../api/jobs.ts';

export type JobSortOption = 'newest' | 'oldest' | 'longest' | 'shortest' | 'name';

export interface JobFilters {
  /** Text to look for in the name, the id or the machine. */
  q: string;
  /** A status, a group ("active", "errors") or '' for all. */
  status: string;
  kind: '' | JobKind;
  /** Days chosen in the date boxes, "2026-12-14" ('' = no limit). Both are included. */
  from: string;
  to: string;
  sort: JobSortOption;
  page: number;
  /** Only in the Providers page: the jobs of one machine. */
  agent?: string;
}

export const EMPTY_FILTERS: JobFilters = {
  q: '',
  status: '',
  kind: '',
  from: '',
  to: '',
  sort: 'newest',
  page: 1,
};

export const STATUS_OPTIONS = [
  { value: '', label: 'All statuses' },
  { value: 'active', label: 'In progress' },
  { value: 'COMPLETED', label: 'Completed' },
  { value: 'errors', label: 'With errors' },
  { value: 'PENDING', label: 'Pending' },
  { value: 'COMPILING', label: 'Compiling' },
  { value: 'QUEUED', label: 'Queued' },
  { value: 'RUNNING', label: 'Running' },
  { value: 'COMPILE_FAILED', label: 'Compile failed' },
  { value: 'FAILED', label: 'Failed' },
  { value: 'TIMED_OUT', label: 'Timed out' },
] as const;

export const SORT_OPTIONS: { value: JobSortOption; label: string }[] = [
  { value: 'newest', label: 'Newest first' },
  { value: 'oldest', label: 'Oldest first' },
  { value: 'longest', label: 'Longest first' },
  { value: 'shortest', label: 'Shortest first' },
  { value: 'name', label: 'Name (A–Z)' },
];

/** Whether anything narrows the list (the order and the page do not). */
export function hasFilters(filters: JobFilters): boolean {
  return Boolean(
    filters.q.trim() ||
    filters.status ||
    filters.kind ||
    filters.from ||
    filters.to ||
    filters.agent,
  );
}

/** Midnight at the start of a day of the date boxes, in the time zone of the browser. */
function startOfDay(day: string, plusDays = 0): Date {
  const [year, month, date] = day.split('-').map(Number);
  return new Date(year, month - 1, date + plusDays);
}

/**
 * The query string for the API. The days of the date boxes become moments: "to" is the
 * start of the next day, so that the last day chosen is included whole.
 */
export function filtersToQuery(filters: JobFilters, limit: number): URLSearchParams {
  const query = new URLSearchParams({
    sort: filters.sort,
    page: String(filters.page),
    limit: String(limit),
  });
  const q = filters.q.trim();
  if (q) query.set('q', q);
  if (filters.status) query.set('status', filters.status);
  if (filters.kind) query.set('kind', filters.kind);
  if (filters.agent) query.set('agent', filters.agent);
  if (filters.from) query.set('from', startOfDay(filters.from).toISOString());
  if (filters.to) query.set('to', startOfDay(filters.to, 1).toISOString());
  return query;
}

/** Time zone of the browser, e.g. "Atlantic/Canary", for the days of the charts. */
export function browserTimeZone(): string {
  return Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC';
}
