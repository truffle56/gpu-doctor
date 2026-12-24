import {
  DataQueryRequest,
  DataQueryResponse,
  DataSourceApi,
  DataSourceInstanceSettings,
  LoadingState,
  TestDataSourceResponse,
} from '@grafana/data';
import { merge, Observable } from 'rxjs';
import { ConnectionStatus, TelemetryConnection } from './connection';
import { buildSummaryFrame, buildTimeSeriesFrame } from './frames';
import { DEFAULT_QUERY, normalizeQuery } from './query';
import { ServerMessage, TelemetrySample } from './shared';
import { errorMessage, requestOnce } from './socket';
import { DEFAULT_BUFFER_SIZE, DEFAULT_URL, NormalizedQuery, StreamOptions, StreamQuery } from './types';

const TEST_TIMEOUT_MS = 4000;
const HISTORY_TIMEOUT_MS = 15000;

let requestCounter = 0;
const nextId = (): string => `${Date.now().toString(36)}-${(requestCounter++).toString(36)}`;

export function retryMessage(url: string, status: Extract<ConnectionStatus, { state: 'retrying' }>): string {
  return `Telemetry server unreachable at ${url} (${status.reason}). Retrying in ${Math.round(status.delayMs / 1000)} s (attempt ${status.attempt}).`;
}

export class StreamDataSource extends DataSourceApi<StreamQuery, StreamOptions> {
  readonly url: string;
  readonly bufferSize: number;

  constructor(settings: DataSourceInstanceSettings<StreamOptions>) {
    super(settings);
    this.url = (settings.jsonData.url ?? '').trim() || DEFAULT_URL;
    const size = settings.jsonData.bufferSize;
    this.bufferSize = typeof size === 'number' && size >= 10 ? Math.floor(size) : DEFAULT_BUFFER_SIZE;
  }

  getDefaultQuery(): Partial<StreamQuery> {
    return { ...DEFAULT_QUERY, metrics: [...DEFAULT_QUERY.metrics] };
  }

  query(request: DataQueryRequest<StreamQuery>): Observable<DataQueryResponse> {
    const streams = request.targets
      .filter((t) => !t.hide)
      .map((t) => normalizeQuery(t))
      .map((q) => (q.mode === 'history' ? this.history(q) : this.stream(q, request.requestId)));
    return streams.length > 0 ? merge(...streams) : new Observable((s) => s.complete());
  }

  private stream(q: NormalizedQuery, requestId: string): Observable<DataQueryResponse> {
    return new Observable<DataQueryResponse>((subscriber) => {
      const key = `${requestId}-${q.refId}`;
      const samples: TelemetrySample[] = [];
      const injected: boolean[] = [];
      const frames = () => (samples.length > 0 ? [buildTimeSeriesFrame(q, samples, injected)] : []);
      const fail = (message: string) =>
        subscriber.next({ key, state: LoadingState.Error, data: frames(), errors: [{ message, refId: q.refId }] });

      const connection = new TelemetryConnection(this.url, {
        onOpen: (send) => send({ type: 'subscribe', fault: q.fault, intensity: q.intensity }),
        onMessage: (m: ServerMessage) => {
          if (m.type === 'sample') {
            samples.push(m.sample);
            injected.push(m.injected);
            if (samples.length > this.bufferSize) {
              const extra = samples.length - this.bufferSize;
              samples.splice(0, extra);
              injected.splice(0, extra);
            }
            subscriber.next({ key, state: LoadingState.Streaming, data: frames() });
          } else if (m.type === 'error') {
            fail(`Telemetry server error: ${m.message}`);
          }
        },
        onStatus: (status) => {
          if (status.state === 'retrying') {
            fail(retryMessage(this.url, status));
          }
        },
      });
      connection.start();
      return () => connection.close();
    });
  }

  private history(q: NormalizedQuery): Observable<DataQueryResponse> {
    return new Observable<DataQueryResponse>((subscriber) => {
      let active = true;
      const requestId = nextId();
      subscriber.next({ state: LoadingState.Loading, data: [] });
      requestOnce(
        this.url,
        { type: 'history', requestId, fault: q.fault, intensity: q.intensity },
        (m): m is Extract<ServerMessage, { type: 'history' }> => m.type === 'history' && m.requestId === requestId,
        HISTORY_TIMEOUT_MS
      )
        .then((m) => {
          if (!active) {
            return;
          }
          const data = [
            buildTimeSeriesFrame(q, m.samples, m.injected),
            buildSummaryFrame(q, m.samples, m.info.badRows, m.info.recording, m.info.temporaryRecording),
          ];
          subscriber.next({ state: LoadingState.Done, data });
          subscriber.complete();
        })
        .catch((err: unknown) => {
          if (!active) {
            return;
          }
          subscriber.next({ state: LoadingState.Error, data: [], errors: [{ message: errorMessage(err), refId: q.refId }] });
          subscriber.complete();
        });
      return () => {
        active = false;
      };
    });
  }

  async testDatasource(): Promise<TestDataSourceResponse> {
    const id = nextId();
    try {
      const pong = await requestOnce(
        this.url,
        { type: 'ping', id },
        (m): m is Extract<ServerMessage, { type: 'pong' }> => m.type === 'pong' && m.id === id,
        TEST_TIMEOUT_MS
      );
      const i = pong.info;
      const recording = i.recording
        ? `history recording ${i.recording} (${i.recordingRows} rows, ${i.badRows} bad rows skipped)`
        : 'no history recording';
      const warning = i.temporaryRecording ? ' WARNING: normal_test.csv is missing, a temporary placeholder is in use.' : '';
      return {
        status: 'success',
        message: `Connected to ${this.url}: ${i.mode} mode from ${i.source}, ${recording}.${warning}`,
      };
    } catch (err) {
      return { status: 'error', message: errorMessage(err) };
    }
  }
}
