import * as http from 'node:http';
import { RawData, WebSocket, WebSocketServer } from 'ws';
import { applyFault, ClientMessage, FaultType, parseClientMessage, ServerInfo, ServerMessage } from './shared';
import { buildHistory } from './history';
import { Recording } from './recording';
import { SampleSource } from './sources/types';

interface Session {
  subscribed: boolean;
  fault: FaultType;
  intensity: number;
  /** Epoch ms when the current fault started; null when no fault. */
  onset: number | null;
}

export interface ServerOptions {
  source: SampleSource;
  recording: Recording | null;
  host: string;
  port: number;
  intervalMs: number;
}

export interface TelemetryServer {
  listen(): Promise<void>;
  close(): Promise<void>;
}

function rawToString(data: RawData): string {
  if (Buffer.isBuffer(data)) {
    return data.toString('utf8');
  }
  return Array.isArray(data) ? Buffer.concat(data).toString('utf8') : Buffer.from(data).toString('utf8');
}

export function createTelemetryServer(opts: ServerOptions): TelemetryServer {
  const sessions = new Map<WebSocket, Session>();

  const info = (): ServerInfo => ({
    mode: opts.source.mode,
    source: opts.source.name,
    recording: opts.recording?.name ?? null,
    recordingRows: opts.recording?.samples.length ?? 0,
    badRows: (opts.recording?.badRows ?? 0) + opts.source.badRows(),
    temporaryRecording: opts.recording?.temporary ?? false,
    intervalMs: opts.intervalMs,
  });

  const httpServer = http.createServer((req, res) => {
    if (req.url === '/health') {
      res.writeHead(200, { 'content-type': 'application/json', 'access-control-allow-origin': '*' });
      res.end(JSON.stringify({ status: 'ok', clients: sessions.size, ...info() }));
      return;
    }
    res.writeHead(404, { 'content-type': 'text/plain' });
    res.end('GPU Doctor telemetry server: connect with WebSocket, or GET /health\n');
  });
  const wss = new WebSocketServer({ server: httpServer });

  const send = (ws: WebSocket, msg: ServerMessage): void => {
    if (ws.readyState === WebSocket.OPEN) {
      ws.send(JSON.stringify(msg));
    }
  };

  const setFault = (session: Session, fault: FaultType, intensity: number): void => {
    session.fault = fault;
    session.intensity = intensity;
    session.onset = fault === 'none' || intensity === 0 ? null : Date.now();
  };

  const handle = (ws: WebSocket, session: Session, msg: ClientMessage): void => {
    switch (msg.type) {
      case 'ping':
        send(ws, { type: 'pong', id: msg.id, info: info() });
        return;
      case 'subscribe':
      case 'setFault':
        if (msg.type === 'subscribe') {
          session.subscribed = true;
        }
        setFault(session, msg.fault, msg.intensity);
        send(ws, { type: 'faultAck', fault: session.fault, intensity: session.intensity, onset: session.onset });
        return;
      case 'history': {
        if (!opts.recording) {
          send(ws, { type: 'error', requestId: msg.requestId, message: 'No recording loaded on the server for history mode' });
          return;
        }
        const history = buildHistory(opts.recording, msg.fault, msg.intensity, Date.now());
        send(ws, { type: 'history', requestId: msg.requestId, ...history, info: info() });
        return;
      }
    }
  };

  wss.on('connection', (ws) => {
    const session: Session = { subscribed: false, fault: 'none', intensity: 0, onset: null };
    sessions.set(ws, session);
    ws.on('message', (data) => {
      const msg = parseClientMessage(rawToString(data));
      if (!msg) {
        send(ws, { type: 'error', message: 'Invalid message' });
        return;
      }
      handle(ws, session, msg);
    });
    ws.on('close', () => sessions.delete(ws));
    ws.on('error', (err) => console.warn(`[ws] client error: ${err.message}`));
  });

  const onSample = (sample: Parameters<typeof applyFault>[0]): void => {
    for (const [ws, s] of sessions) {
      if (!s.subscribed) {
        continue;
      }
      const injected = s.onset !== null;
      const out = s.onset !== null ? applyFault(sample, s.fault, s.intensity, (sample.timestamp - s.onset) / 1000) : sample;
      send(ws, { type: 'sample', sample: out, injected });
    }
  };

  return {
    listen: () =>
      new Promise((resolve, reject) => {
        httpServer.once('error', reject);
        httpServer.listen(opts.port, opts.host, () => {
          opts.source.start(onSample);
          resolve();
        });
      }),
    close: () =>
      new Promise((resolve) => {
        opts.source.stop();
        for (const ws of sessions.keys()) {
          ws.close(1001, 'server shutting down');
        }
        wss.close(() => httpServer.close(() => resolve()));
      }),
  };
}
