import type { Server as HttpServer } from 'node:http';
import { parseCookie } from 'cookie';
import { Server } from 'socket.io';
import { readSessionToken, SESSION_COOKIE, type SessionUser } from '../auth/session.js';
import { onAgentsChanged } from '../lib/agent-events.js';
import { onJobChanged, type JobChange } from '../lib/job-events.js';
import { prisma } from '../lib/prisma.js';

/** Path of the Socket.IO connection, on the same HTTP server as the API. */
export const REALTIME_PATH = '/socket.io';

/** Event the browser receives when one of its jobs changes. */
export const JOB_UPDATED = 'job:updated';

/** Event the Providers page receives when a machine connects, disconnects or starts or finishes a job. */
export const AGENTS_UPDATED = 'agents:updated';

export interface JobUpdate extends JobChange {
  updatedAt: string;
}

const ADMINS = 'admins';
const PROVIDERS = 'providers';
const userRoom = (userId: string) => `user:${userId}`;

/**
 * Sends job changes to the browsers in real time with Socket.IO.
 * Only logged-in users can connect (the same session cookie as the API), and each
 * one only receives the changes of their own jobs; administrators receive all.
 */
export function attachRealtimeServer(server: HttpServer) {
  const io = new Server(server, {
    path: REALTIME_PATH,
    serveClient: false,
    // The agents' WebSocket shares this HTTP server: leave its upgrades alone
    destroyUpgrade: false,
  });

  // Authentication: the browser sends the session cookie when it connects
  io.use(async (socket, next) => {
    const cookies = parseCookie(socket.handshake.headers.cookie ?? '');
    const user = await readSessionToken(cookies[SESSION_COOKIE]);
    if (!user) {
      next(new Error('You need to log in'));
      return;
    }
    socket.data.user = user;
    next();
  });

  io.on('connection', (socket) => {
    const user = socket.data.user as SessionUser;
    void socket.join(userRoom(user.id));
    if (user.role === 'ADMIN') void socket.join(ADMINS);
    if (user.role === 'PROVIDER') void socket.join(PROVIDERS);
  });

  // Changes are sent one after another, in the order they happened: each one waits
  // for the previous to be sent (looking up the owner of a job takes a moment)
  let previous = Promise.resolve();
  const stopListening = onJobChanged((change) => {
    previous = previous
      .then(() => sendJobUpdate(io, change))
      .catch((err) => console.error('Could not send job update:', err));
  });

  // The machines are not secret among providers: everyone who can open the Providers
  // page is told to refresh it (it then asks GET /api/agents)
  const stopListeningToAgents = onAgentsChanged(() => {
    io.to(ADMINS).to(PROVIDERS).emit(AGENTS_UPDATED);
  });

  return {
    io,
    close: async () => {
      stopListening();
      stopListeningToAgents();
      await io.close();
    },
  };
}

async function sendJobUpdate(io: Server, change: JobChange) {
  const job = await prisma.job.findUnique({
    where: { id: change.id },
    select: { clientId: true, updatedAt: true },
  });
  if (!job) return;
  const update: JobUpdate = { ...change, updatedAt: job.updatedAt.toISOString() };
  // A socket in both rooms (an administrator's own job) receives it only once
  io.to(userRoom(job.clientId)).to(ADMINS).emit(JOB_UPDATED, update);
}
