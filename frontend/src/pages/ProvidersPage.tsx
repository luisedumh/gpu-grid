import { Cpu, Loader2 } from 'lucide-react';
import { useState } from 'react';
import { Link } from 'react-router';
import type { Agent, ExecutedJob, ProviderStats } from '../api/agents.ts';
import { BarChart } from '../components/BarChart.tsx';
import { DaysSelect } from '../components/DaysSelect.tsx';
import { EmptyState } from '../components/EmptyState.tsx';
import { JobFiltersBar } from '../components/JobFiltersBar.tsx';
import { JobStatusBadge } from '../components/JobStatusBadge.tsx';
import { PageHeader } from '../components/PageHeader.tsx';
import { Pagination } from '../components/Pagination.tsx';
import { Panel, ShareBar } from '../components/Panel.tsx';
import { StatCard } from '../components/StatCard.tsx';
import {
  EXECUTED_JOBS_PER_PAGE,
  useAgents,
  useExecutedJobs,
  useProviderStats,
} from '../hooks/useAgents.ts';
import { CHART_COLORS } from '../lib/charts.ts';
import { browserTimeZone, EMPTY_FILTERS, hasFilters, type JobFilters } from '../lib/filters.ts';
import {
  formatDateTimeShort,
  formatDuration,
  formatPercent,
  formatRelativeTime,
  formatTotalTime,
} from '../lib/format.ts';
import { useAppSelector } from '../store/hooks.ts';

const GPU_SERIES = [{ key: 'gpuMs', label: 'GPU time', color: CHART_COLORS.brand }];
const JOBS_SERIES = [{ key: 'jobs', label: 'Jobs started', color: CHART_COLORS.brand }];

/**
 * Dashboard of the providers: the machines connected right now (how many there are, their
 * GPUs and which ones are running a job), the accumulated use of each GPU, and the jobs
 * the machines ran, with search and filters. It updates by itself (see useAgents).
 */
export function ProvidersPage() {
  const { agents, error } = useAgents();
  const [days, setDays] = useState(14);
  const { data: stats } = useProviderStats(days, browserTimeZone());
  const [filters, setFilters] = useState<JobFilters>(EMPTY_FILTERS);
  const { data: executed } = useExecutedJobs(filters);
  // Administrators may open any job; providers only see what ran on the machines
  const isAdmin = useAppSelector((state) => state.auth.user?.role === 'ADMIN');
  const list = agents ?? [];
  const gpus = list.reduce((total, agent) => total + agent.gpus.length, 0);
  const busy = list.filter((agent) => agent.busy).length;

  return (
    <>
      <PageHeader
        title="Providers"
        subtitle="Machines offering their GPUs, how much they have been used and what they ran"
        actions={<DaysSelect value={days} onChange={setDays} />}
      />
      <div className="flex min-h-0 flex-1 flex-col gap-4 overflow-auto p-6">
        <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
          <StatCard label="Machines online" value={list.length} />
          <StatCard label="GPUs" value={gpus} tone="text-brand-600" />
          <StatCard label="Busy now" value={busy} tone="text-blue-600" />
          <StatCard label="Free now" value={list.length - busy} tone="text-emerald-600" />
        </div>

        {error && <p className="text-sm text-red-600">Could not load the machines: {error}</p>}

        {agents === null && !error && (
          <div className="flex flex-1 items-center justify-center">
            <Loader2 className="size-6 animate-spin text-slate-400" />
          </div>
        )}

        {agents?.length === 0 && (
          <EmptyState
            icon={Cpu}
            title="No machines connected"
            description="Start the GPU Grid agent on a computer with an NVIDIA GPU (npm start in agent/) and it will appear here at once."
          />
        )}

        {list.length > 0 && (
          <ul aria-label="Connected machines" className="grid gap-3 lg:grid-cols-2">
            {list.map((agent) => (
              <MachineCard key={agent.id} agent={agent} />
            ))}
          </ul>
        )}

        {stats && stats.totals.jobs > 0 && <GpuUsage stats={stats} days={days} />}

        {executed && (executed.total > 0 || hasFilters(filters)) && (
          <Panel title="Jobs run on the machines">
            <div className="space-y-3">
              <JobFiltersBar
                filters={filters}
                onChange={(changes) => setFilters((old) => ({ ...old, page: 1, ...changes }))}
                machines={machineNames(list, stats)}
                searchPlaceholder="Search by name, id or machine"
              />
              {executed.jobs.length > 0 ? (
                <ExecutedJobs jobs={executed.jobs} linkToJobs={isAdmin} />
              ) : (
                <p className="py-6 text-center text-sm text-slate-500">
                  No jobs match the search. Try other filters or clear them.
                </p>
              )}
              <Pagination
                page={filters.page}
                limit={EXECUTED_JOBS_PER_PAGE}
                total={executed.total}
                onPage={(page) => setFilters((old) => ({ ...old, page }))}
              />
            </div>
          </Panel>
        )}
      </div>
    </>
  );
}

function MachineCard({ agent }: { agent: Agent }) {
  return (
    <li className="rounded-xl border border-slate-200 bg-white p-4">
      <div className="flex items-center gap-3">
        <div className="flex size-9 items-center justify-center rounded-lg bg-brand-50 text-brand-600">
          <Cpu className="size-5" />
        </div>
        <div className="min-w-0 flex-1">
          <div className="truncate font-semibold">{agent.name}</div>
          <div className="text-xs text-slate-500">
            Connected {formatRelativeTime(agent.connectedAt)} · {agent.jobsDone}{' '}
            {agent.jobsDone === 1 ? 'job' : 'jobs'} finished
          </div>
        </div>
        <span
          className={`rounded-full px-2.5 py-0.5 text-xs font-semibold ${
            agent.busy ? 'bg-blue-50 text-blue-700' : 'bg-emerald-50 text-emerald-700'
          }`}
        >
          {agent.busy ? 'Running a job' : 'Free'}
        </span>
      </div>
      <ul className="mt-3 space-y-1.5">
        {agent.gpus.map((gpu, index) => (
          <li
            key={index}
            className="flex items-center justify-between rounded-lg bg-slate-50 px-3 py-2 text-sm"
          >
            <span className="font-medium">{gpu.name}</span>
            <span className="text-xs text-slate-500">
              {(gpu.memoryMb / 1024).toFixed(gpu.memoryMb % 1024 === 0 ? 0 : 1)} GB · sm{' '}
              {gpu.computeCapability}
            </span>
          </li>
        ))}
      </ul>
    </li>
  );
}

/** Every machine the filter can choose: those connected now and those that ran jobs before. */
function machineNames(agents: Agent[], stats: ProviderStats | null) {
  const names = new Set([
    ...agents.map((agent) => agent.name),
    ...(stats?.gpus.map((gpu) => gpu.agentName) ?? []),
  ]);
  return [...names].sort((a, b) => a.localeCompare(b));
}

/** Accumulated use of the GPUs: totals, use per day and per GPU of each machine. */
function GpuUsage({ stats, days }: Readonly<{ stats: ProviderStats; days: number }>) {
  const { totals, gpus, byDay } = stats;
  return (
    <>
      <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
        <StatCard
          label="GPU time given"
          value={formatTotalTime(totals.gpuMs)}
          tone="text-brand-600"
          hint="Added up over every job"
        />
        <StatCard label="Jobs run" value={totals.jobs} hint={`${totals.running} running now`} />
        <StatCard
          label="Success rate"
          value={formatPercent(totals.successRate)}
          tone="text-emerald-600"
          hint={`${totals.completed} completed · ${totals.errors} with errors`}
        />
        <StatCard
          label="Average job"
          value={formatTotalTime(totals.avgDurationMs)}
          hint="Time on the GPU"
        />
      </div>

      <div className="grid gap-4 xl:grid-cols-2">
        <Panel title={`GPU time per day · last ${days} days`}>
          <BarChart
            title="GPU time given per day"
            series={GPU_SERIES}
            format={formatTotalTime}
            days={byDay.map((day) => ({ date: day.date, values: { gpuMs: day.gpuMs } }))}
          />
        </Panel>
        <Panel title={`Jobs started per day · last ${days} days`}>
          <BarChart
            title="Jobs started per day"
            series={JOBS_SERIES}
            days={byDay.map((day) => ({ date: day.date, values: { jobs: day.jobs } }))}
          />
        </Panel>
      </div>

      <Panel title="Accumulated use of each GPU">
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="text-left text-xs text-slate-500">
              <tr>
                <th className="pb-2 font-semibold">Machine</th>
                <th className="pb-2 font-semibold">Jobs</th>
                <th className="pb-2 font-semibold">Completed</th>
                <th className="pb-2 font-semibold">With errors</th>
                <th className="pb-2 font-semibold">GPU time</th>
                <th className="pb-2 font-semibold">Share</th>
                <th className="pb-2 font-semibold">Last job</th>
              </tr>
            </thead>
            <tbody>
              {gpus.map((gpu) => (
                <tr
                  key={`${gpu.agentName}|${gpu.gpuName ?? ''}`}
                  className="border-t border-slate-100"
                >
                  <td className="py-2">
                    <div className="font-medium">{gpu.agentName}</div>
                    {gpu.gpuName && <div className="text-xs text-slate-500">{gpu.gpuName}</div>}
                  </td>
                  <td className="py-2">{gpu.jobs}</td>
                  <td className="py-2 text-emerald-700">{gpu.completed}</td>
                  <td className="py-2 text-red-600">{gpu.errors}</td>
                  <td className="py-2 font-semibold">{formatTotalTime(gpu.gpuMs)}</td>
                  <td className="py-2">
                    <ShareBar
                      fraction={totals.gpuMs ? gpu.gpuMs / totals.gpuMs : 0}
                      label={`Share of GPU time of ${gpu.agentName}`}
                    />
                  </td>
                  <td className="py-2 whitespace-nowrap text-slate-500">
                    {formatDateTimeShort(gpu.lastJobAt)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Panel>
    </>
  );
}

/** The last jobs that ran on the machines: which machine and GPU, the result and how long. */
function ExecutedJobs({ jobs, linkToJobs }: { jobs: ExecutedJob[]; linkToJobs: boolean }) {
  return (
    <div className="overflow-x-auto rounded-lg border border-slate-100">
      <table className="w-full text-sm">
        <thead className="bg-slate-50 text-left text-xs text-slate-500">
          <tr>
            <th className="px-4 py-2.5 font-semibold">Job</th>
            <th className="px-4 py-2.5 font-semibold">Machine</th>
            <th className="px-4 py-2.5 font-semibold">Status</th>
            <th className="px-4 py-2.5 font-semibold">Duration</th>
            <th className="px-4 py-2.5 font-semibold">Started</th>
          </tr>
        </thead>
        <tbody>
          {jobs.map((job) => (
            <tr key={job.id} className="border-t border-slate-100">
              <td className="px-4 py-3 font-semibold">
                {linkToJobs ? (
                  <Link to={`/jobs/${job.id}`} className="text-brand-600 hover:underline">
                    {job.name}
                  </Link>
                ) : (
                  job.name
                )}
                {job.kind === 'DOCKER' && (
                  <span className="ml-2 text-xs font-normal text-slate-400">Docker</span>
                )}
              </td>
              <td className="px-4 py-3">
                <div className="font-medium">{job.agentName}</div>
                {job.gpuName && <div className="text-xs text-slate-500">{job.gpuName}</div>}
              </td>
              <td className="px-4 py-3">
                <JobStatusBadge status={job.status} />
              </td>
              <td className="px-4 py-3 whitespace-nowrap">{formatDuration(job.durationMs)}</td>
              <td className="px-4 py-3 whitespace-nowrap">
                <time dateTime={job.startedAt}>{formatDateTimeShort(job.startedAt)}</time>
                <div className="text-xs text-slate-400">{formatRelativeTime(job.startedAt)}</div>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
