import { Cpu, Loader2 } from 'lucide-react';
import type { Agent } from '../api/agents.ts';
import { EmptyState } from '../components/EmptyState.tsx';
import { PageHeader } from '../components/PageHeader.tsx';
import { StatCard } from '../components/StatCard.tsx';
import { useAgents } from '../hooks/useAgents.ts';
import { formatRelativeTime } from '../lib/format.ts';

/**
 * Summary of the provider machines connected right now: how many there are, their GPUs
 * and which ones are running a job. It updates by itself (see useAgents).
 */
export function ProvidersPage() {
  const { agents, error } = useAgents();
  const list = agents ?? [];
  const gpus = list.reduce((total, agent) => total + agent.gpus.length, 0);
  const busy = list.filter((agent) => agent.busy).length;

  return (
    <>
      <PageHeader title="Providers" subtitle="Machines currently offering their GPUs" />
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
