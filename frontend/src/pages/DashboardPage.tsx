import { BarChart3, Loader2 } from 'lucide-react';
import { useState } from 'react';
import { Link, useNavigate } from 'react-router';
import { getJobStats, type ClientStats } from '../api/jobs.ts';
import { BarChart } from '../components/BarChart.tsx';
import { DaysSelect } from '../components/DaysSelect.tsx';
import { EmptyState } from '../components/EmptyState.tsx';
import { PageHeader } from '../components/PageHeader.tsx';
import { Panel, ShareBar } from '../components/Panel.tsx';
import { StatCard } from '../components/StatCard.tsx';
import { useLive } from '../hooks/useLive.ts';
import { CHART_COLORS } from '../lib/charts.ts';
import { browserTimeZone, EMPTY_FILTERS } from '../lib/filters.ts';
import { formatPercent, formatTotalTime } from '../lib/format.ts';
import { subscribeToJobs } from '../realtime/socket.ts';
import { useAppDispatch, useAppSelector } from '../store/hooks.ts';
import { filtersChanged } from '../store/jobsSlice.ts';

const JOB_SERIES = [
  { key: 'completed', label: 'Completed', color: CHART_COLORS.completed },
  { key: 'errors', label: 'With errors', color: CHART_COLORS.errors },
  { key: 'other', label: 'In progress', color: CHART_COLORS.inProgress },
];

const GPU_SERIES = [{ key: 'gpuMs', label: 'GPU time', color: CHART_COLORS.brand }];

/**
 * Dashboard of a client: how many jobs they have sent and how they ended, the GPU time
 * they have used, and on which machines. It updates by itself when a job changes.
 */
export function DashboardPage() {
  const [days, setDays] = useState(14);
  const timeZone = browserTimeZone();
  const { data: stats, error } = useLive(
    () => getJobStats(days, timeZone),
    subscribeToJobs,
    `${days}|${timeZone}`,
  );
  const user = useAppSelector((state) => state.auth.user);
  const dispatch = useAppDispatch();
  const navigate = useNavigate();

  /** Opens My jobs showing only the jobs of a status (or group). */
  const showJobs = (status: string) => {
    dispatch(filtersChanged({ ...EMPTY_FILTERS, status }));
    navigate('/jobs');
  };

  return (
    <>
      <PageHeader
        title="Dashboard"
        subtitle={
          user?.role === 'ADMIN'
            ? 'Use of GPU Grid by every client'
            : 'Your use of GPU Grid at a glance'
        }
        actions={<DaysSelect value={days} onChange={setDays} />}
      />

      <div className="flex min-h-0 flex-1 flex-col gap-4 overflow-auto p-6">
        {error && <p className="text-sm text-red-600">Could not load the figures: {error}</p>}

        {!stats && !error && (
          <div className="flex flex-1 items-center justify-center">
            <Loader2 className="size-6 animate-spin text-slate-400" />
          </div>
        )}

        {stats?.totals.jobs === 0 && (
          <EmptyState
            icon={BarChart3}
            title="Nothing to show yet"
            description="Send your first job from New job and its figures will appear here."
          />
        )}

        {stats && stats.totals.jobs > 0 && (
          <Figures stats={stats} days={days} onShowJobs={showJobs} />
        )}
      </div>
    </>
  );
}

interface FiguresProps {
  stats: ClientStats;
  days: number;
  onShowJobs: (status: string) => void;
}

function Figures({ stats, days, onShowJobs }: Readonly<FiguresProps>) {
  const { totals, byKind, machines, byDay } = stats;
  const ended = totals.completed + totals.errors;

  return (
    <>
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <StatCard
          label="Jobs sent"
          value={totals.jobs}
          hint={`${totals.inProgress} in progress`}
          onClick={() => onShowJobs('')}
        />
        <StatCard
          label="Success rate"
          value={formatPercent(totals.successRate)}
          tone="text-emerald-600"
          hint={`${totals.completed} of ${ended} finished`}
          onClick={() => onShowJobs('COMPLETED')}
        />
        <StatCard
          label="With errors"
          value={totals.errors}
          tone="text-red-600"
          hint="Compile errors, failures and timeouts"
          onClick={() => onShowJobs('errors')}
        />
        <StatCard
          label="GPU time used"
          value={formatTotalTime(totals.gpuMs)}
          tone="text-brand-600"
          hint={`Average job: ${formatTotalTime(totals.avgDurationMs)}`}
        />
      </div>

      <div className="grid gap-4 xl:grid-cols-2">
        <Panel title={`Jobs sent per day · last ${days} days`}>
          <BarChart
            title="Jobs sent per day"
            series={JOB_SERIES}
            days={byDay.map(({ date, completed, errors, other }) => ({
              date,
              values: { completed, errors, other },
            }))}
          />
        </Panel>
        <Panel title={`GPU time per day · last ${days} days`}>
          <BarChart
            title="GPU time used per day"
            series={GPU_SERIES}
            format={formatTotalTime}
            days={byDay.map((day) => ({ date: day.date, values: { gpuMs: day.gpuMs } }))}
          />
        </Panel>
      </div>

      <div className="grid items-start gap-4 xl:grid-cols-2">
        <Panel title="Type of jobs">
          <ul className="space-y-3 text-sm">
            {(['CUDA', 'DOCKER'] as const).map((kind) => (
              <li key={kind} className="flex items-center justify-between gap-3">
                <span className="font-medium">
                  {kind === 'CUDA' ? 'CUDA programs' : 'Docker images'}
                </span>
                <span className="flex items-center gap-3">
                  <span className="text-slate-500">{byKind[kind]}</span>
                  <ShareBar fraction={byKind[kind] / totals.jobs} label={`Share of ${kind} jobs`} />
                </span>
              </li>
            ))}
          </ul>
        </Panel>

        <Panel
          title="Machines that ran your jobs"
          action={
            <Link to="/jobs" className="text-xs font-semibold text-brand-600 hover:underline">
              See all jobs
            </Link>
          }
        >
          {machines.length === 0 ? (
            <p className="text-sm text-slate-500">None of your jobs has reached a GPU yet.</p>
          ) : (
            <table className="w-full text-sm">
              <thead className="text-left text-xs text-slate-500">
                <tr>
                  <th className="pb-2 font-semibold">Machine</th>
                  <th className="pb-2 font-semibold">Jobs</th>
                  <th className="pb-2 font-semibold">GPU time</th>
                  <th className="pb-2 font-semibold">Share</th>
                </tr>
              </thead>
              <tbody>
                {machines.map((machine) => (
                  <tr key={machine.agentName} className="border-t border-slate-100">
                    <td className="py-2 font-medium">{machine.agentName}</td>
                    <td className="py-2">{machine.jobs}</td>
                    <td className="py-2">{formatTotalTime(machine.gpuMs)}</td>
                    <td className="py-2">
                      <ShareBar
                        fraction={totals.gpuMs ? machine.gpuMs / totals.gpuMs : 0}
                        label={`Share of GPU time on ${machine.agentName}`}
                      />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </Panel>
      </div>
    </>
  );
}
