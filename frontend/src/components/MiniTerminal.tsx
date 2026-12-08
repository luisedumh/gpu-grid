import { Loader2 } from 'lucide-react';
import { useCallback, useEffect, useRef, useState, type KeyboardEvent } from 'react';
import { FINAL_STATUSES, hasProgram, runCommand, type Job } from '../api/jobs.ts';
import { useJob } from '../hooks/useJob.ts';

/** A command typed in the terminal and the job that runs it. */
interface Entry {
  command: string;
  jobId: string | null;
  error: string | null;
}

/**
 * Mini terminal under the output of a job (SCRUM-71). Each command (./program 1000,
 * ls -l, nvidia-smi) runs as a new job, in a new container with the compiled program
 * in the current folder, on a provider's GPU. Nothing is kept between commands.
 * Only for CUDA jobs whose program has run: before that there is nothing to run.
 */
export function MiniTerminal({ job }: { job: Job }) {
  const [entries, setEntries] = useState<Entry[]>([]);
  const [input, setInput] = useState('');
  // Position in the history while going through it with the arrow keys
  const [historyIndex, setHistoryIndex] = useState<number | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  // Keep the input in view as commands and their output are added
  const scrollToInput = useCallback(() => {
    inputRef.current?.scrollIntoView?.({ block: 'nearest' });
  }, []);
  useEffect(scrollToInput, [entries.length, scrollToInput]);

  if (!hasProgram(job)) return null;

  const send = async (command: string) => {
    const index = entries.length;
    setEntries((current) => [...current, { command, jobId: null, error: null }]);
    const update = (change: Partial<Entry>) =>
      setEntries((current) => current.map((e, i) => (i === index ? { ...e, ...change } : e)));
    try {
      const created = await runCommand(job.id, command);
      update({ jobId: created.id });
    } catch (err) {
      update({ error: (err as Error).message });
    }
  };

  const onKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
    if (event.key === 'Enter') {
      // The terminal may be inside a form (New job): Enter must not submit it
      event.preventDefault();
      const command = input.trim();
      if (!command) return;
      setInput('');
      setHistoryIndex(null);
      void send(command);
      return;
    }
    // Up and down go through the commands already typed, like in a terminal
    if (event.key === 'ArrowUp' || event.key === 'ArrowDown') {
      if (entries.length === 0) return;
      event.preventDefault();
      const last = entries.length - 1;
      const next =
        event.key === 'ArrowUp'
          ? Math.max(0, (historyIndex ?? entries.length) - 1)
          : historyIndex === null || historyIndex >= last
            ? null
            : historyIndex + 1;
      setHistoryIndex(next);
      setInput(next === null ? '' : entries[next].command);
    }
  };

  return (
    <div className="font-mono text-xs leading-relaxed" data-testid="mini-terminal">
      <div className="mt-2 border-t border-slate-800 pt-2 text-slate-500">
        Terminal: each command runs in a new container with your program in the current folder
        (./program). Nothing is kept between commands.
      </div>
      {entries.map((entry, index) => (
        <div key={index} className="mt-1">
          <div className="text-emerald-400">$ {entry.command}</div>
          {entry.error && <div className="text-red-400">{entry.error}</div>}
          {entry.jobId && <CommandOutput jobId={entry.jobId} onChange={scrollToInput} />}
        </div>
      ))}
      <label className="mt-1 flex items-center gap-2">
        <span className="text-emerald-400">$</span>
        <input
          ref={inputRef}
          aria-label="Command"
          value={input}
          onChange={(event) => setInput(event.target.value)}
          onKeyDown={onKeyDown}
          placeholder="./program 1000"
          spellCheck={false}
          autoComplete="off"
          maxLength={1000}
          className="min-w-0 flex-1 bg-transparent text-slate-100 placeholder:text-slate-600 focus:outline-none"
        />
      </label>
    </div>
  );
}

/** What a command printed, followed live (it waits in the queue like any job). */
function CommandOutput({ jobId, onChange }: { jobId: string; onChange: () => void }) {
  const { job, error } = useJob(jobId);
  useEffect(onChange, [job?.status, onChange]);

  if (error) return <div className="text-red-400">{error}</div>;
  if (!job || !FINAL_STATUSES.includes(job.status)) {
    return (
      <div className="flex items-center gap-2 text-slate-500">
        <Loader2 className="size-3 animate-spin" />
        {job?.status === 'RUNNING' ? 'Running…' : 'Waiting for a free GPU…'}
      </div>
    );
  }
  return (
    <>
      {job.stdout && <div className="whitespace-pre-wrap text-slate-200">{job.stdout}</div>}
      {job.stderr && <div className="whitespace-pre-wrap text-red-400">{job.stderr}</div>}
      {job.status === 'TIMED_OUT' && (
        <div className="text-amber-300">Stopped: it went over the time limit.</div>
      )}
      {job.exitCode != null && job.exitCode !== 0 && (
        <div className="text-slate-500">exit code {job.exitCode}</div>
      )}
    </>
  );
}
