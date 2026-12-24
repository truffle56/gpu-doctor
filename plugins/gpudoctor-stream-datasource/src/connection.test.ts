import { backoffDelay, ConnectionStatus, TelemetryConnection } from './connection';
import { normalizeQuery } from './query';
import { ServerMessage } from './shared';
import { requestOnce, WebSocketLike } from './socket';

class FakeSocket implements WebSocketLike {
  onopen: (() => void) | null = null;
  onmessage: ((data: string) => void) | null = null;
  onclose: ((code: number, reason: string) => void) | null = null;
  onerror: (() => void) | null = null;
  sent: string[] = [];
  closed = false;
  send(data: string): void {
    this.sent.push(data);
  }
  close(): void {
    this.closed = true;
  }
}

describe('normalizeQuery', () => {
  it('fills defaults and drops invalid values', () => {
    const q = normalizeQuery({ refId: 'B', metrics: [], windowSize: 0, intensity: 5 });
    expect(q.mode).toBe('stream');
    expect(q.metrics).toEqual(['temp_c', 'util_pct', 'power_w', 'fan_pct', 'clock_mhz']);
    expect(q.windowSize).toBe(1);
    expect(q.intensity).toBe(1);
    expect(q.fault).toBe('none');
  });
});

describe('backoffDelay', () => {
  it('doubles and caps', () => {
    expect([1, 2, 3, 4, 10].map((a) => backoffDelay(a))).toEqual([1000, 2000, 4000, 8000, 30000]);
  });
});

describe('TelemetryConnection', () => {
  beforeEach(() => jest.useFakeTimers());
  afterEach(() => jest.useRealTimers());

  it('retries with backoff, resets after open, and stops on close', () => {
    const sockets: FakeSocket[] = [];
    const statuses: ConnectionStatus[] = [];
    const conn = new TelemetryConnection(
      'ws://test',
      {
        onOpen: (send) => send({ type: 'subscribe', fault: 'none', intensity: 0 }),
        onMessage: () => undefined,
        onStatus: (s) => statuses.push(s),
      },
      () => {
        const s = new FakeSocket();
        sockets.push(s);
        return s;
      }
    );
    conn.start();
    sockets[0].onclose?.(1006, '');
    expect(statuses.at(-1)).toEqual({ state: 'retrying', attempt: 1, delayMs: 1000, reason: 'cannot connect' });
    jest.advanceTimersByTime(1000);
    sockets[1].onclose?.(1006, '');
    expect(statuses.at(-1)).toMatchObject({ state: 'retrying', delayMs: 2000 });
    jest.advanceTimersByTime(2000);
    sockets[2].onopen?.();
    expect(sockets[2].sent).toEqual(['{"type":"subscribe","fault":"none","intensity":0}']);
    sockets[2].onclose?.(1006, '');
    expect(statuses.at(-1)).toMatchObject({ state: 'retrying', delayMs: 1000, reason: 'connection lost' });
    conn.close();
    jest.advanceTimersByTime(60000);
    expect(sockets).toHaveLength(3);
  });
});

describe('requestOnce', () => {
  const isPong = (m: ServerMessage): m is Extract<ServerMessage, { type: 'pong' }> => m.type === 'pong';

  it('resolves with the reply and closes the socket', async () => {
    const socket = new FakeSocket();
    const p = requestOnce('ws://test', { type: 'ping', id: '1' }, isPong, 1000, () => socket);
    socket.onopen?.();
    const info = { mode: 'replay', source: 'x.csv', recording: 'x.csv', recordingRows: 1, badRows: 0, temporaryRecording: false, intervalMs: 1000 };
    socket.onmessage?.(JSON.stringify({ type: 'pong', id: '1', info }));
    await expect(p).resolves.toMatchObject({ type: 'pong', id: '1' });
    expect(socket.sent).toEqual(['{"type":"ping","id":"1"}']);
    expect(socket.closed).toBe(true);
  });

  it('rejects with a clear error when the server is unreachable', async () => {
    const socket = new FakeSocket();
    const p = requestOnce('ws://down:1', { type: 'ping', id: '1' }, isPong, 1000, () => socket);
    socket.onclose?.(1006, '');
    await expect(p).rejects.toThrow('Cannot connect to the telemetry server at ws://down:1');
  });
});
