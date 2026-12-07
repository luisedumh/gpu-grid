import 'dotenv/config';
import { attachAgentServer } from './agents/agent-server.js';
import { Scheduler } from './agents/scheduler.js';
import { createApp } from './app.js';
import { config } from './config.js';
import { compileJob, recoverPendingJobs } from './compiler/compile-job.js';
import { CompileQueue } from './compiler/compile-queue.js';
import { createDockerCompiler } from './compiler/docker-compiler.js';
import { attachRealtimeServer } from './realtime/realtime-server.js';
import { recoverRunningJobs } from './services/execution.service.js';

if (!config.agentToken) {
  console.error('AGENT_TOKEN is not set. Add it to backend/.env (see .env.example).');
  process.exit(1);
}

const scheduler = new Scheduler();

if (!config.jwtSecret) {
  console.error('JWT_SECRET is not set. Add it to backend/.env (see .env.example).');
  process.exit(1);
}

const compiler = createDockerCompiler({
  image: config.compilerImage,
  timeoutMs: config.compileTimeoutMs,
});

// Every successful compilation may have produced work for a free agent
const compileQueue = new CompileQueue(config.compileConcurrency, async (jobId) => {
  await compileJob(jobId, { compiler, jobsDir: config.jobsDir });
  void scheduler.dispatch();
});

// After a restart: running jobs go back to the queue, pending ones are compiled again
const requeued = await recoverRunningJobs();
if (requeued > 0) console.log(`Requeued ${requeued} interrupted job(s)`);
const pending = await recoverPendingJobs();
pending.forEach((jobId) => compileQueue.add(jobId));
if (pending.length > 0) console.log(`Recovered ${pending.length} pending job(s)`);

const app = createApp({
  onJobCreated: (jobId) => compileQueue.add(jobId),
  // Docker jobs are not compiled: they can go to a free agent right away
  onJobQueued: () => void scheduler.dispatch(),
  agentToken: config.agentToken,
  listAgents: () => scheduler.listAgents(),
});

const server = app.listen(config.port, () => {
  console.log(`Backend listening on port ${config.port}`);
});

attachAgentServer(server, { token: config.agentToken, scheduler });

// Browsers receive the changes of their jobs in real time (Socket.IO)
attachRealtimeServer(server);

// Safety net: try to dispatch regularly in case an event was missed
setInterval(() => void scheduler.dispatch(), 10_000);
