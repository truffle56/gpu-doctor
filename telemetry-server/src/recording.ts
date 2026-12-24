import * as fs from 'node:fs';
import * as path from 'node:path';
import { parseTelemetryCsv, TelemetrySample } from './shared';

export const TEST_RECORDING = 'normal_test.csv';
/** Placeholder used only while normal_test.csv has not been recorded yet. Not for evaluation. */
export const TEMP_RECORDING = 'TEMP_normal_test_placeholder.csv';

export interface Recording {
  path: string;
  name: string;
  samples: TelemetrySample[];
  badRows: number;
  temporary: boolean;
}

export function resolveRecordingPath(file: string | null, dataDir: string): { path: string; temporary: boolean } {
  if (file) {
    return { path: path.resolve(file), temporary: path.basename(file).startsWith('TEMP_') };
  }
  const test = path.resolve(dataDir, TEST_RECORDING);
  if (fs.existsSync(test)) {
    return { path: test, temporary: false };
  }
  return { path: path.resolve(dataDir, TEMP_RECORDING), temporary: true };
}

export function loadRecording(file: string | null, dataDir: string): Recording {
  const resolved = resolveRecordingPath(file, dataDir);
  if (!fs.existsSync(resolved.path)) {
    throw new Error(`Recording not found: ${resolved.path}`);
  }
  const parsed = parseTelemetryCsv(fs.readFileSync(resolved.path, 'utf8'));
  if (parsed.samples.length === 0) {
    throw new Error(`Recording ${resolved.path} has no valid rows (${parsed.badRows} bad rows)`);
  }
  const samples = parsed.samples.slice().sort((a, b) => a.timestamp - b.timestamp);
  return {
    path: resolved.path,
    name: path.basename(resolved.path),
    samples,
    badRows: parsed.badRows,
    temporary: resolved.temporary,
  };
}

/** Shifts timestamps so the recording ends "now", keeping the original spacing. */
export function rewriteToNow(samples: readonly TelemetrySample[], now: number): TelemetrySample[] {
  if (samples.length === 0) {
    return [];
  }
  const offset = now - samples[samples.length - 1].timestamp;
  return samples.map((s) => ({ ...s, timestamp: s.timestamp + offset }));
}
