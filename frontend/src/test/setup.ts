import '@testing-library/jest-dom/vitest';
import { cleanup } from '@testing-library/react';
import { afterEach, vi } from 'vitest';
import { resetFakeRealtime } from './fake-realtime.ts';

// No test opens a real Socket.IO connection: they use a fake one they control
vi.mock('../realtime/socket.ts', () => import('./fake-realtime.ts'));

// Unmount what each test rendered and undo mocks such as a fake fetch
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  resetFakeRealtime();
});
