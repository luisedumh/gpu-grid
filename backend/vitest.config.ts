import { config } from 'dotenv';
import { defineConfig } from 'vitest/config';

// Tests run against their own database, never the development one
const testEnv = config({ path: '.env.test', override: true, quiet: true }).parsed ?? {};

export default defineConfig({
  test: {
    env: testEnv,
    globalSetup: ['tests/global-setup.ts'],
    // Test files share one database, so they must not run at the same time
    fileParallelism: false,
    // npm run test:coverage: which lines of src/ the tests run (report in coverage/index.html),
    // plus coverage/lcov.info for Codecov (paths from the repository root: backend/src/...)
    // and coverage/coverage-summary.json for the summary of the CI
    coverage: {
      provider: 'v8',
      include: ['src/**/*.ts'],
      // Generated code, the start-up script and command-line scripts are not unit-tested
      exclude: ['src/generated/**', 'src/server.ts', 'src/scripts/**', 'src/types/**'],
      reporter: ['text', 'html', ['lcov', { projectRoot: '..' }], 'json-summary'],
    },
  },
});
