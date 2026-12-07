import path from 'node:path';

/** Runtime settings, read once from environment variables (with defaults for development). */
export const config = {
  port: Number(process.env.PORT) || 3000,
  /** Where each job gets its own folder with the source code and the compiled binary. */
  jobsDir: path.resolve(process.env.JOBS_DIR ?? 'data/jobs'),
  /** Where the Docker images uploaded as .tar are saved until their job finishes. */
  uploadsDir: path.resolve(process.env.UPLOADS_DIR ?? 'data/uploads'),
  /** Docker image that provides nvcc (built from compiler/Dockerfile). */
  compilerImage: process.env.COMPILER_IMAGE ?? 'gpugrid-compiler',
  /** Maximum time a single compilation may take. */
  compileTimeoutMs: Number(process.env.COMPILE_TIMEOUT_MS) || 120_000,
  /** How many compilations may run at the same time. */
  compileConcurrency: Number(process.env.COMPILE_CONCURRENCY) || 2,
  /** Shared secret that provider agents must present to connect. */
  agentToken: process.env.AGENT_TOKEN ?? '',
  /** Secret used to sign session tokens (JWT). Anyone who knows it can forge sessions. */
  jwtSecret: process.env.JWT_SECRET ?? '',
  /**
   * Send the session cookie only over HTTPS. On by default in production; a deployment
   * served over plain HTTP (e.g. on the local network) sets SECURE_COOKIES=false.
   */
  secureCookies: secureCookiesFrom(process.env),
};

/** SECURE_COOKIES=true/false decides; without it, only production uses secure cookies. */
export function secureCookiesFrom(env: NodeJS.ProcessEnv): boolean {
  const value = env.SECURE_COOKIES?.trim().toLowerCase();
  if (value === 'true' || value === '1') return true;
  if (value === 'false' || value === '0') return false;
  return env.NODE_ENV === 'production';
}
