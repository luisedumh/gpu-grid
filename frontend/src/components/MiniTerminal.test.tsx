import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import type { Job } from '../api/jobs.ts';
import { client, makeJob, renderWithProviders } from '../test/utils.tsx';
import { MiniTerminal } from './MiniTerminal.tsx';

/**
 * Fake backend: POST /api/jobs/job-1/commands creates cmd-1, cmd-2... and
 * GET /api/jobs/cmd-N answers that command finished with the output given for it.
 */
function fakeBackend(outputs: Partial<Job>[], postStatus = 201) {
  let created = 0;
  const fetch = vi.fn(async (url: string, init?: RequestInit) => {
    if (init?.method === 'POST') {
      if (postStatus !== 201) {
        return new Response(JSON.stringify({ error: 'This job has no compiled program' }), {
          status: postStatus,
        });
      }
      created++;
      return new Response(JSON.stringify({ id: `cmd-${created}`, status: 'QUEUED' }), {
        status: 201,
      });
    }
    const n = Number(url.split('cmd-')[1]);
    return new Response(
      JSON.stringify(makeJob({ id: `cmd-${n}`, status: 'COMPLETED', ...outputs[n - 1] })),
      { status: 200 },
    );
  });
  vi.stubGlobal('fetch', fetch);
  return fetch;
}

const ranJob = () => makeJob({ id: 'job-1', status: 'COMPLETED', stdout: 'c[0] = 3.0' });

/** Types a command and presses Enter. */
async function type(command: string) {
  await userEvent.type(screen.getByLabelText('Command'), `${command}{Enter}`);
}

describe('MiniTerminal', () => {
  it('runs a command on the program of the job and shows what it printed', async () => {
    const fetch = fakeBackend([{ stdout: 'Sum of 1000 elements: OK\n' }]);
    renderWithProviders(<MiniTerminal job={ranJob()} />, { user: client });

    await type('./program 1000');

    expect(screen.getByText('$ ./program 1000')).toBeInTheDocument();
    expect(await screen.findByText(/Sum of 1000 elements: OK/)).toBeInTheDocument();
    expect(fetch).toHaveBeenCalledWith(
      '/api/jobs/job-1/commands',
      expect.objectContaining({
        method: 'POST',
        body: JSON.stringify({ command: './program 1000' }),
      }),
    );
    expect(screen.getByLabelText('Command')).toHaveValue('');
  });

  it('keeps every command with its own output, like a terminal', async () => {
    fakeBackend([{ stdout: 'program\n' }, { stderr: 'sh: 1: oops: not found\n', exitCode: 127 }]);
    renderWithProviders(<MiniTerminal job={ranJob()} />, { user: client });

    await type('ls');
    await screen.findByText(/^program$/);
    await type('oops');

    expect(await screen.findByText(/oops: not found/)).toHaveClass('text-red-400');
    expect(screen.getByText('exit code 127')).toBeInTheDocument();
    expect(screen.getByText('$ ls')).toBeInTheDocument();
    expect(screen.getByText(/^program$/)).toBeInTheDocument();
  });

  it('brings back the previous commands with the arrow keys', async () => {
    fakeBackend([{ stdout: 'a' }, { stdout: 'b' }]);
    renderWithProviders(<MiniTerminal job={ranJob()} />, { user: client });
    await type('first');
    await type('second');
    const input = screen.getByLabelText('Command');

    await userEvent.type(input, '{ArrowUp}');
    expect(input).toHaveValue('second');
    await userEvent.type(input, '{ArrowUp}');
    expect(input).toHaveValue('first');
    await userEvent.type(input, '{ArrowDown}{ArrowDown}');
    expect(input).toHaveValue('');
  });

  it('shows why a command could not be sent', async () => {
    fakeBackend([], 409);
    renderWithProviders(<MiniTerminal job={ranJob()} />, { user: client });

    await type('ls');

    expect(await screen.findByText('This job has no compiled program')).toBeInTheDocument();
  });

  it('waits for the program to run, and is not offered without a program', () => {
    for (const job of [
      makeJob({ status: 'RUNNING' }),
      makeJob({ status: 'COMPILE_FAILED' }),
      makeJob({ status: 'COMPLETED', kind: 'DOCKER', image: 'ubuntu:24.04' }),
    ]) {
      const { unmount } = renderWithProviders(<MiniTerminal job={job} />, { user: client });
      expect(screen.queryByLabelText('Command')).not.toBeInTheDocument();
      unmount();
    }
  });

  it('ignores Enter on an empty line', async () => {
    const fetch = fakeBackend([]);
    renderWithProviders(<MiniTerminal job={ranJob()} />, { user: client });

    await type('   ');

    await waitFor(() => expect(fetch).not.toHaveBeenCalled());
  });

  it('does not submit the form it is in when Enter is pressed', async () => {
    fakeBackend([{ stdout: 'ok' }]);
    const onSubmit = vi.fn((event: React.FormEvent) => event.preventDefault());
    renderWithProviders(
      <form onSubmit={onSubmit}>
        <MiniTerminal job={ranJob()} />
      </form>,
      { user: client },
    );

    await type('ls');

    expect(await screen.findByText('$ ls')).toBeInTheDocument();
    expect(onSubmit).not.toHaveBeenCalled();
  });
});
