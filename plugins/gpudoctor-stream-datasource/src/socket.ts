import { ClientMessage, parseServerMessage, ServerMessage } from './shared';

/** Minimal socket surface so the connection logic can be tested without a browser. */
export interface WebSocketLike {
  onopen: (() => void) | null;
  onmessage: ((data: string) => void) | null;
  onclose: ((code: number, reason: string) => void) | null;
  onerror: (() => void) | null;
  send(data: string): void;
  close(): void;
}

export type SocketFactory = (url: string) => WebSocketLike;

export const browserSocket: SocketFactory = (url) => {
  const ws = new WebSocket(url);
  const like: WebSocketLike = {
    onopen: null,
    onmessage: null,
    onclose: null,
    onerror: null,
    send: (data) => ws.send(data),
    close: () => ws.close(),
  };
  ws.onopen = () => like.onopen?.();
  ws.onmessage = (ev: MessageEvent) => like.onmessage?.(typeof ev.data === 'string' ? ev.data : '');
  ws.onclose = (ev: CloseEvent) => like.onclose?.(ev.code, ev.reason);
  ws.onerror = () => like.onerror?.();
  return like;
};

export function errorMessage(err: unknown): string {
  return err instanceof Error ? err.message : String(err);
}

export function unreachableMessage(url: string): string {
  return `Cannot connect to the telemetry server at ${url}. Is it running? Start it with "docker compose up" or "npm start" in telemetry-server/.`;
}

function closeQuietly(socket: WebSocketLike): void {
  socket.onopen = null;
  socket.onmessage = null;
  socket.onclose = null;
  socket.onerror = null;
  try {
    socket.close();
  } catch {
    // already closed
  }
}

/** Opens a socket, sends one message, resolves with the first matching reply, then closes. */
export function requestOnce<T extends ServerMessage>(
  url: string,
  message: ClientMessage,
  isReply: (m: ServerMessage) => m is T,
  timeoutMs: number,
  factory: SocketFactory = browserSocket
): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    let socket: WebSocketLike | null = null;
    let settled = false;
    const finish = (fn: () => void): void => {
      if (settled) {
        return;
      }
      settled = true;
      clearTimeout(timer);
      if (socket) {
        closeQuietly(socket);
      }
      fn();
    };
    const timer = setTimeout(
      () => finish(() => reject(new Error(`No reply from the telemetry server at ${url} within ${timeoutMs} ms.`))),
      timeoutMs
    );
    try {
      socket = factory(url);
    } catch (err) {
      finish(() => reject(new Error(`Invalid telemetry server URL "${url}": ${errorMessage(err)}`)));
      return;
    }
    const s = socket;
    s.onopen = () => s.send(JSON.stringify(message));
    s.onmessage = (raw) => {
      const m = parseServerMessage(raw);
      if (!m) {
        return;
      }
      if (m.type === 'error') {
        finish(() => reject(new Error(`Telemetry server error: ${m.message}`)));
      } else if (isReply(m)) {
        finish(() => resolve(m));
      }
    };
    s.onclose = () => finish(() => reject(new Error(unreachableMessage(url))));
  });
}
