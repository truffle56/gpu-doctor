import { ClientMessage, parseServerMessage, ServerMessage } from './shared';
import { browserSocket, errorMessage, SocketFactory, WebSocketLike } from './socket';

export type ConnectionStatus =
  | { state: 'connecting'; attempt: number }
  | { state: 'open' }
  | { state: 'retrying'; attempt: number; delayMs: number; reason: string };

export interface ConnectionHandlers {
  onOpen(send: (message: ClientMessage) => void): void;
  onMessage(message: ServerMessage): void;
  onStatus(status: ConnectionStatus): void;
}

export interface BackoffOptions {
  baseMs: number;
  maxMs: number;
}

export const DEFAULT_BACKOFF: BackoffOptions = { baseMs: 1000, maxMs: 30000 };

/** 1 s, 2 s, 4 s, ... capped at maxMs. */
export function backoffDelay(attempt: number, opts: BackoffOptions = DEFAULT_BACKOFF): number {
  return Math.min(opts.maxMs, opts.baseMs * 2 ** Math.max(0, attempt - 1));
}

/** Long-lived WebSocket that reconnects with exponential backoff until close() is called. */
export class TelemetryConnection {
  private socket: WebSocketLike | null = null;
  private timer: ReturnType<typeof setTimeout> | null = null;
  private attempt = 0;
  private closed = false;

  constructor(
    private readonly url: string,
    private readonly handlers: ConnectionHandlers,
    private readonly factory: SocketFactory = browserSocket,
    private readonly backoff: BackoffOptions = DEFAULT_BACKOFF
  ) {}

  start(): void {
    this.connect();
  }

  close(): void {
    this.closed = true;
    if (this.timer) {
      clearTimeout(this.timer);
      this.timer = null;
    }
    const s = this.socket;
    this.socket = null;
    if (s) {
      s.onopen = null;
      s.onmessage = null;
      s.onclose = null;
      s.onerror = null;
      try {
        s.close();
      } catch {
        // already closed
      }
    }
  }

  private connect(): void {
    if (this.closed) {
      return;
    }
    this.attempt += 1;
    this.handlers.onStatus({ state: 'connecting', attempt: this.attempt });
    let socket: WebSocketLike;
    try {
      socket = this.factory(this.url);
    } catch (err) {
      this.scheduleRetry(`invalid URL: ${errorMessage(err)}`);
      return;
    }
    this.socket = socket;
    let opened = false;
    socket.onopen = () => {
      opened = true;
      this.attempt = 0;
      this.handlers.onStatus({ state: 'open' });
      this.handlers.onOpen((m) => socket.send(JSON.stringify(m)));
    };
    socket.onmessage = (raw) => {
      const m = parseServerMessage(raw);
      if (m) {
        this.handlers.onMessage(m);
      }
    };
    socket.onclose = () => {
      this.socket = null;
      this.scheduleRetry(opened ? 'connection lost' : 'cannot connect');
    };
    socket.onerror = () => {
      // a close event always follows; retry is scheduled there
    };
  }

  private scheduleRetry(reason: string): void {
    if (this.closed) {
      return;
    }
    const delayMs = backoffDelay(Math.max(1, this.attempt), this.backoff);
    this.handlers.onStatus({ state: 'retrying', attempt: Math.max(1, this.attempt), delayMs, reason });
    this.timer = setTimeout(() => {
      this.timer = null;
      this.connect();
    }, delayMs);
  }
}
