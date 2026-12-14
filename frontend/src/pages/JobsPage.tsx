import { ListChecks, Loader2, SearchX } from 'lucide-react';
import { useEffect } from 'react';
import { Link, useNavigate, useParams } from 'react-router';
import { JOB_STATUSES, type JobStatus, type JobSummary } from '../api/jobs.ts';
import { EmptyState } from '../components/EmptyState.tsx';
import { JobDetail } from '../components/JobDetail.tsx';
import { JobFiltersBar } from '../components/JobFiltersBar.tsx';
import { JobStatusBadge } from '../components/JobStatusBadge.tsx';
import { PageHeader } from '../components/PageHeader.tsx';
import { Pagination } from '../components/Pagination.tsx';
import { StatCard } from '../components/StatCard.tsx';
import { hasFilters, type JobFilters } from '../lib/filters.ts';
import { formatDateTimeShort, formatDuration, formatRelativeTime } from '../lib/format.ts';
import { useAppDispatch, useAppSelector } from '../store/hooks.ts';
import { onReconnect, subscribeToJobs } from '../realtime/socket.ts';
import { fetchJobs, filtersChanged, JOBS_PER_PAGE } from '../store/jobsSlice.ts';

/** Safety refresh in case a real-time update is missed (connection lost). */
const SAFETY_REFRESH_MS = 30_000;
/** Several changes that arrive together (e.g. compiled and queued) trigger a single reload. */
const UPDATE_DELAY_MS = 200;

export function JobsPage() {
  // The selected job lives in the URL (/jobs/<id>), so a job can be shared or bookmarked
  const { jobId } = useParams();
  const navigate = useNavigate();
  const dispatch = useAppDispatch();
  // The view only reads from the store; it never keeps its own copy of the data
  const {
    items: jobs,
    counts,
    total,
    filters,
    status,
    error,
  } = useAppSelector((state) => state.jobs);
  const user = useAppSelector((state) => state.auth.user);

  // Load the jobs when the page opens or the filter changes, and again each time
  // the backend announces in real time that one of them has changed
  useEffect(() => {
    const reload = () => dispatch(fetchJobs(filters));
    reload();
    let pending: ReturnType<typeof setTimeout> | undefined;
    const stopUpdates = subscribeToJobs(() => {
      clearTimeout(pending);
      pending = setTimeout(reload, UPDATE_DELAY_MS);
    });
    const stopReconnect = onReconnect(reload);
    const timer = setInterval(reload, SAFETY_REFRESH_MS);
    return () => {
      stopUpdates();
      stopReconnect();
      clearTimeout(pending);
      clearInterval(timer);
    };
  }, [dispatch, filters]);

  const change = (changes: Partial<JobFilters>) => dispatch(filtersChanged(changes));
  /** The summary cards filter the list by what they count; a second click removes it. */
  const toggleStatus = (value: string) => change({ status: filters.status === value ? '' : value });
  const filtered = hasFilters(filters);

  const sum = (...statuses: JobStatus[]) =>
    counts ? statuses.reduce((total, s) => total + counts[s], 0) : 0;

  return (
    <>
      <PageHeader
        title="My jobs"
        subtitle="Status and results of everything you have submitted"
        actions={
          user?.role !== 'PROVIDER' && (
            <Link
              to="/jobs/new"
              className="rounded-lg bg-brand-500 px-3.5 py-2 text-sm font-semibold text-white hover:bg-brand-600"
            >
              New job
            </Link>
          )
        }
      />

      <div className="flex min-h-0 flex-1 gap-5 p-6">
        <div className="flex min-w-0 flex-1 flex-col gap-4">
          <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
            <StatCard
              label="Total jobs"
              value={sum(...JOB_STATUSES)}
              onClick={() => change({ status: '' })}
              selected={filters.status === ''}
            />
            <StatCard
              label="In progress"
              value={sum('PENDING', 'COMPILING', 'QUEUED', 'RUNNING')}
              tone="text-blue-600"
              onClick={() => toggleStatus('active')}
              selected={filters.status === 'active'}
            />
            <StatCard
              label="Completed"
              value={sum('COMPLETED')}
              tone="text-emerald-600"
              onClick={() => toggleStatus('COMPLETED')}
              selected={filters.status === 'COMPLETED'}
            />
            <StatCard
              label="With errors"
              value={sum('COMPILE_FAILED', 'FAILED', 'TIMED_OUT')}
              tone="text-red-600"
              onClick={() => toggleStatus('errors')}
              selected={filters.status === 'errors'}
            />
          </div>

          <JobFiltersBar filters={filters} onChange={change} />

          {status === 'failed' && jobs.length === 0 && (
            <p className="text-sm text-red-600">Could not load jobs: {error}</p>
          )}

          {status === 'loading' && (
            <div className="flex flex-1 items-center justify-center">
              <Loader2 className="size-6 animate-spin text-slate-400" />
            </div>
          )}

          {status === 'succeeded' && jobs.length === 0 && (
            <EmptyState
              icon={filtered ? SearchX : ListChecks}
              title={filtered ? 'No jobs match the search' : 'No jobs yet'}
              description={
                filtered
                  ? 'Try other words, another status or other dates, or clear the filters.'
                  : 'Jobs you submit from New job will appear here, with their status and output.'
              }
            />
          )}

          {jobs.length > 0 && (
            <>
              <div className="min-h-0 flex-1 overflow-auto rounded-xl border border-slate-200 bg-white">
                <table className="w-full text-sm">
                  <thead className="sticky top-0 bg-slate-50 text-left text-xs text-slate-500">
                    <tr>
                      <th className="px-4 py-2.5 font-semibold">Job</th>
                      <th className="px-4 py-2.5 font-semibold">Status</th>
                      <th className="px-4 py-2.5 font-semibold">Machine</th>
                      <th className="px-4 py-2.5 font-semibold">Duration</th>
                      <th className="px-4 py-2.5 font-semibold">Submitted</th>
                    </tr>
                  </thead>
                  <tbody>
                    {jobs.map((job) => (
                      <JobRow
                        key={job.id}
                        job={job}
                        selected={job.id === jobId}
                        onOpen={() => navigate(`/jobs/${job.id}`)}
                      />
                    ))}
                  </tbody>
                </table>
              </div>
              <Pagination
                page={filters.page}
                limit={JOBS_PER_PAGE}
                total={total}
                onPage={(page) => change({ page })}
              />
            </>
          )}
        </div>

        {jobId && <JobDetail key={jobId} jobId={jobId} />}
      </div>
    </>
  );
}

interface JobRowProps {
  job: JobSummary;
  selected: boolean;
  onOpen: () => void;
}

/** A job of the list: name, type, status, where it ran, how long and when it was sent. */
function JobRow({ job, selected, onOpen }: Readonly<JobRowProps>) {
  return (
    <tr
      onClick={onOpen}
      className={`cursor-pointer border-t border-slate-100 hover:bg-slate-50 ${
        selected ? 'bg-brand-50 hover:bg-brand-50' : ''
      }`}
    >
      <td className="px-4 py-3">
        <div className="font-semibold">{job.name}</div>
        <div className="flex items-center gap-2 text-[11px] text-slate-400">
          <span className="font-mono">{job.id.slice(0, 8)}</span>
          <span>{kindLabel(job)}</span>
        </div>
      </td>
      <td className="px-4 py-3">
        <JobStatusBadge status={job.status} />
      </td>
      <td className="px-4 py-3">
        {job.agentName ? (
          <>
            <div className="font-medium">{job.agentName}</div>
            {job.gpuName && <div className="text-xs text-slate-500">{job.gpuName}</div>}
          </>
        ) : (
          <span className="text-slate-400">—</span>
        )}
      </td>
      <td className="px-4 py-3 whitespace-nowrap">{formatDuration(job.durationMs)}</td>
      <td className="px-4 py-3 whitespace-nowrap">
        <time dateTime={job.createdAt}>{formatDateTimeShort(job.createdAt)}</time>
        <div className="text-xs text-slate-400">{formatRelativeTime(job.createdAt)}</div>
      </td>
    </tr>
  );
}

/** "CUDA", "Docker" or "Terminal" (a command of the mini terminal). */
function kindLabel(job: JobSummary) {
  if (job.kind === 'DOCKER') return 'Docker';
  return job.parentJobId ? 'Terminal' : 'CUDA';
}
