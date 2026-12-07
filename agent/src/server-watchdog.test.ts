import assert from 'node:assert/strict';
import { EventEmitter } from 'node:events';
import { afterEach, beforeEach, describe, it, mock } from 'node:test';
import { watchServer } from './server-watchdog.js';

/** A fake WebSocket: the test emits its events and counts the calls to terminate. */
function fakeSocket() {
  const terminate = mock.fn();
  return Object.assign(new EventEmitter(), { terminate });
}

describe('watchServer', () => {
  beforeEach(() => mock.timers.enable({ apis: ['setTimeout'] }));
  afterEach(() => mock.timers.reset());

  it('drops the connection when the server stays silent too long', () => {
    const ws = fakeSocket();
    watchServer(ws, 45_000);
    ws.emit('open');

    mock.timers.tick(44_999);
    assert.equal(ws.terminate.mock.callCount(), 0);
    mock.timers.tick(1);
    assert.equal(ws.terminate.mock.callCount(), 1);
  });

  it('keeps the connection while the pings keep arriving', () => {
    const ws = fakeSocket();
    watchServer(ws, 45_000);
    ws.emit('open');

    // A ping every 15 s, as the backend sends them, for two minutes
    for (let i = 0; i < 8; i++) {
      mock.timers.tick(15_000);
      ws.emit('ping');
    }
    assert.equal(ws.terminate.mock.callCount(), 0);
  });

  it('also counts the messages of the server as signs of life', () => {
    const ws = fakeSocket();
    watchServer(ws, 45_000);
    ws.emit('open');

    mock.timers.tick(40_000);
    ws.emit('message');
    mock.timers.tick(40_000);
    assert.equal(ws.terminate.mock.callCount(), 0);
  });

  it('stops watching when the connection is closed', () => {
    const ws = fakeSocket();
    watchServer(ws, 45_000);
    ws.emit('open');
    ws.emit('close');

    mock.timers.tick(60_000);
    assert.equal(ws.terminate.mock.callCount(), 0);
  });

  it('says why it dropped the connection', () => {
    const ws = fakeSocket();
    const onSilence = mock.fn();
    watchServer(ws, 1000, onSilence);
    ws.emit('open');

    mock.timers.tick(1000);
    assert.equal(onSilence.mock.callCount(), 1);
  });
});
