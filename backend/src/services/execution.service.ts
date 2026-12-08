import { rm } from 'node:fs/promises';
import { jobChanged } from '../lib/job-events.js';
import { prisma } from '../lib/prisma.js';
import type { JobResult } from '../agents/protocol.js';

/** A job may be retried on another provider this many times before it fails for good. */
export const MAX_ATTEMPTS = 3;

/** The provider machine that takes a job (the Providers page shows where each job ran). */
export interface Machine {
  agentName: string;
  gpuName: string | null;
}

/**
 * Takes the oldest QUEUED job and marks it RUNNING, atomically, writing down which
 * machine takes it. Returns null when there is nothing to run.
 */
export async function claimNextJob(machine?: Machine) {
  // Another process may claim the same job first; then we simply try the next one
  for (let tries = 0; tries < 5; tries++) {
    const next = await prisma.job.findFirst({
      where: { status: 'QUEUED' },
      orderBy: { createdAt: 'asc' },
      select: { id: true },
    });
    if (!next) return null;

    const claimed = await prisma.job.updateMany({
      where: { id: next.id, status: 'QUEUED' },
      data: { status: 'RUNNING', startedAt: new Date(), attempts: { increment: 1 }, ...machine },
    });
    if (claimed.count === 1) {
      jobChanged(next.id, 'RUNNING');
      return prisma.job.findUniqueOrThrow({
        where: { id: next.id },
        select: {
          id: true,
          timeoutSeconds: true,
          kind: true,
          image: true,
          archivePath: true,
          command: true,
        },
      });
    }
  }
  return null;
}

/** Final state of a job from what the provider reported. */
function finalStatus(result: JobResult) {
  if (result.timedOut) return 'TIMED_OUT';
  return result.exitCode === 0 ? 'COMPLETED' : 'FAILED';
}

/** Stores what the provider reported and moves the job to its final state. */
export async function saveResult(jobId: string, result: JobResult) {
  const status = finalStatus(result);

  const saved = await prisma.job.updateMany({
    // Only a RUNNING job can finish; late or duplicated results are ignored
    where: { id: jobId, status: 'RUNNING' },
    data: {
      status,
      exitCode: result.exitCode,
      stdout: result.stdout,
      stderr: result.stderr,
      durationMs: result.durationMs,
      finishedAt: new Date(),
    },
  });
  if (saved.count === 1) jobChanged(jobId, status);
  await deleteImageArchive(jobId);
}

/**
 * Once a Docker job has finished, its uploaded .tar is no longer needed:
 * it is deleted so the server's disk does not fill up with images.
 */
async function deleteImageArchive(jobId: string) {
  const job = await prisma.job.findUnique({ where: { id: jobId }, select: { archivePath: true } });
  if (job?.archivePath) await rm(job.archivePath, { force: true });
}

/**
 * The provider running this job is gone. The job goes back to the queue,
 * unless it has already used all its attempts.
 */
export async function releaseJob(jobId: string, reason: string) {
  const job = await prisma.job.findUnique({ where: { id: jobId }, select: { attempts: true } });
  if (!job) return;

  if (job.attempts >= MAX_ATTEMPTS) {
    const failed = await prisma.job.updateMany({
      where: { id: jobId, status: 'RUNNING' },
      data: {
        status: 'FAILED',
        stderr: `${reason} Gave up after ${job.attempts} attempts.`,
        finishedAt: new Date(),
      },
    });
    if (failed.count === 1) jobChanged(jobId, 'FAILED');
    await deleteImageArchive(jobId);
  } else {
    const requeued = await prisma.job.updateMany({
      where: { id: jobId, status: 'RUNNING' },
      data: { status: 'QUEUED', startedAt: null },
    });
    if (requeued.count === 1) jobChanged(jobId, 'QUEUED');
  }
}

/** After a restart no agent is connected, so RUNNING jobs go back to the queue. */
export async function recoverRunningJobs() {
  const { count } = await prisma.job.updateMany({
    where: { status: 'RUNNING' },
    data: { status: 'QUEUED', startedAt: null },
  });
  return count;
}
