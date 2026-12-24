import { clampIntensity, FaultType, isFaultType } from './faults';
import { SERIES_KEYS, TelemetrySample } from './types';

export const DEFAULT_SERVER_PORT = 8787;

export interface ServerInfo {
  mode: 'replay' | 'live';
  /** Where streamed samples come from: recording file name or "nvidia-smi". */
  source: string;
  /** Recording used for replay and history (null if none could be loaded). */
  recording: string | null;
  recordingRows: number;
  badRows: number;
  /** True when normal_test.csv was missing and a temporary placeholder is used. */
  temporaryRecording: boolean;
  intervalMs: number;
}

export type ClientMessage =
  | { type: 'ping'; id: string }
  | { type: 'subscribe'; fault: FaultType; intensity: number }
  | { type: 'setFault'; fault: FaultType; intensity: number }
  | { type: 'history'; requestId: string; fault: FaultType; intensity: number };

export type ServerMessage =
  | { type: 'pong'; id: string; info: ServerInfo }
  | { type: 'sample'; sample: TelemetrySample; injected: boolean }
  | { type: 'faultAck'; fault: FaultType; intensity: number; onset: number | null }
  | { type: 'history'; requestId: string; samples: TelemetrySample[]; injected: boolean[]; info: ServerInfo }
  | { type: 'error'; message: string; requestId?: string };

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function parseJson(raw: string): unknown {
  try {
    return JSON.parse(raw);
  } catch {
    return undefined;
  }
}

function isNullableNumber(value: unknown): value is number | null {
  return value === null || (typeof value === 'number' && Number.isFinite(value));
}

export function isTelemetrySample(value: unknown): value is TelemetrySample {
  if (!isRecord(value) || typeof value.timestamp !== 'number') {
    return false;
  }
  return SERIES_KEYS.every((k) => isNullableNumber(value[k]));
}

function isServerInfo(value: unknown): value is ServerInfo {
  return (
    isRecord(value) &&
    (value.mode === 'replay' || value.mode === 'live') &&
    typeof value.source === 'string' &&
    (value.recording === null || typeof value.recording === 'string') &&
    typeof value.recordingRows === 'number' &&
    typeof value.badRows === 'number' &&
    typeof value.temporaryRecording === 'boolean' &&
    typeof value.intervalMs === 'number'
  );
}

function faultFields(v: Record<string, unknown>): { fault: FaultType; intensity: number } | null {
  if (!isFaultType(v.fault) || typeof v.intensity !== 'number') {
    return null;
  }
  return { fault: v.fault, intensity: clampIntensity(v.intensity) };
}

export function parseClientMessage(raw: string): ClientMessage | null {
  const v = parseJson(raw);
  if (!isRecord(v)) {
    return null;
  }
  switch (v.type) {
    case 'ping':
      return typeof v.id === 'string' ? { type: 'ping', id: v.id } : null;
    case 'subscribe':
    case 'setFault': {
      const f = faultFields(v);
      return f ? { type: v.type, ...f } : null;
    }
    case 'history': {
      const f = faultFields(v);
      return f && typeof v.requestId === 'string' ? { type: 'history', requestId: v.requestId, ...f } : null;
    }
    default:
      return null;
  }
}

export function parseServerMessage(raw: string): ServerMessage | null {
  const v = parseJson(raw);
  if (!isRecord(v)) {
    return null;
  }
  switch (v.type) {
    case 'pong':
      return typeof v.id === 'string' && isServerInfo(v.info) ? { type: 'pong', id: v.id, info: v.info } : null;
    case 'sample':
      return isTelemetrySample(v.sample) && typeof v.injected === 'boolean'
        ? { type: 'sample', sample: v.sample, injected: v.injected }
        : null;
    case 'faultAck':
      return isFaultType(v.fault) && typeof v.intensity === 'number' && isNullableNumber(v.onset)
        ? { type: 'faultAck', fault: v.fault, intensity: v.intensity, onset: v.onset }
        : null;
    case 'history': {
      const { samples, injected } = v;
      const ok =
        typeof v.requestId === 'string' &&
        isServerInfo(v.info) &&
        Array.isArray(samples) &&
        Array.isArray(injected) &&
        samples.length === injected.length &&
        samples.every(isTelemetrySample) &&
        injected.every((b) => typeof b === 'boolean');
      return ok
        ? {
            type: 'history',
            requestId: v.requestId as string,
            samples: samples as TelemetrySample[],
            injected: injected as boolean[],
            info: v.info as ServerInfo,
          }
        : null;
    }
    case 'error':
      if (typeof v.message !== 'string') {
        return null;
      }
      return typeof v.requestId === 'string'
        ? { type: 'error', message: v.message, requestId: v.requestId }
        : { type: 'error', message: v.message };
    default:
      return null;
  }
}
