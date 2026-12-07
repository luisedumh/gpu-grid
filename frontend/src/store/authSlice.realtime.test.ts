import { describe, expect, it, vi } from 'vitest';
import { resetRealtime } from '../test/fake-realtime.ts';
import { client, makeStore } from '../test/utils.tsx';
import { login, logout } from './authSlice.ts';

describe('real-time connection and the session', () => {
  it('reconnects with the new session after logging in and after logging out', async () => {
    const store = makeStore();
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => new Response(JSON.stringify(client), { status: 200 })),
    );
    await store.dispatch(login({ email: client.email, password: 'password123' }));
    expect(resetRealtime).toHaveBeenCalledTimes(1);

    vi.stubGlobal(
      'fetch',
      vi.fn(async () => new Response(null, { status: 204 })),
    );
    await store.dispatch(logout());
    expect(resetRealtime).toHaveBeenCalledTimes(2);
  });
});
