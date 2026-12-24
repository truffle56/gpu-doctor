import type { DataQuery, DataSourceJsonData } from '@grafana/schema';
import type { DownsampleAgg, FaultType, OperationType, SeriesKey } from './shared';

export type QueryMode = 'stream' | 'history';

export interface StreamQuery extends DataQuery {
  mode?: QueryMode;
  metrics?: SeriesKey[];
  operation?: OperationType;
  downsampleAgg?: DownsampleAgg;
  /** Samples per moving-average window, downsample bucket, or rate lag. */
  windowSize?: number;
  fault?: FaultType;
  /** 0..1 */
  intensity?: number;
}

export interface NormalizedQuery {
  refId: string;
  mode: QueryMode;
  metrics: SeriesKey[];
  operation: OperationType;
  downsampleAgg: DownsampleAgg;
  windowSize: number;
  fault: FaultType;
  intensity: number;
}

export interface StreamOptions extends DataSourceJsonData {
  /** WebSocket URL of the telemetry server, as reachable from the browser. */
  url?: string;
  /** Number of raw samples kept per stream query. */
  bufferSize?: number;
}

export const DEFAULT_URL = 'ws://localhost:8787';
export const DEFAULT_BUFFER_SIZE = 600;
