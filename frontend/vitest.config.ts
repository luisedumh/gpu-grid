import react from '@vitejs/plugin-react';
import { defineConfig } from 'vitest/config';

// Unit tests run in Node with jsdom, a browser simulated in memory
export default defineConfig({
  plugins: [react()],
  test: {
    environment: 'jsdom',
    setupFiles: ['./src/test/setup.ts'],
    // npm run test:coverage: which lines of src/ the tests run (coverage/index.html),
    // plus coverage/lcov.info, the file that the CI uploads to Codecov
    coverage: {
      provider: 'v8',
      include: ['src/**/*.{ts,tsx}'],
      // Test helpers, the start-up file and the Monaco set-up are not unit-tested
      exclude: ['src/**/*.test.{ts,tsx}', 'src/test/**', 'src/main.tsx', 'src/lib/monaco.ts'],
      // lcov paths from the repository root (frontend/src/...), as Codecov expects
      reporter: ['text-summary', 'html', ['lcov', { projectRoot: '..' }], 'json-summary'],
    },
  },
});
