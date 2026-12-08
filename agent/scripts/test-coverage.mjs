// npm run test:coverage: runs the tests with Node's coverage and writes coverage/lcov.info,
// the report that the CI uploads to Codecov.
import { spawnSync } from 'node:child_process';
import { mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import process from 'node:process';

const REPORT = 'coverage/lcov.info';
mkdirSync('coverage', { recursive: true });

const tests = readdirSync('src')
  .filter((name) => name.endsWith('.test.ts'))
  .map((name) => `src/${name}`);

const run = spawnSync(
  process.execPath,
  [
    '--enable-source-maps', // coverage of the TypeScript lines, not of the compiled code
    '--import',
    'tsx',
    '--test',
    '--experimental-test-coverage',
    '--test-coverage-exclude=src/**/*.test.ts',
    '--test-reporter=spec',
    '--test-reporter-destination=stdout',
    '--test-reporter=lcov',
    `--test-reporter-destination=${REPORT}`,
    ...tests,
  ],
  { stdio: 'inherit' },
);
if (run.status !== 0) process.exit(run.status ?? 1);

// Node writes the paths from agent/ (src/run-job.ts); Codecov needs them from the root of
// the repository (agent/src/run-job.ts): backend and agent both have a src/config.ts.
const report = readFileSync(REPORT, 'utf8');
writeFileSync(REPORT, report.replace(/^SF:(?!agent\/)/gm, 'SF:agent/'));
