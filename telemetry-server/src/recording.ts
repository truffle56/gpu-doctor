import * as fs from 'node:fs';
import * as path from 'node:path';
import { parseTelemetryCsv, TelemetrySample } from './shared';

export const TEST_RECORDING = 'normal_test.csv';

export interface Recording {
  path: string;
  name: string;
  samples: TelemetrySample[];
  badRows: number;
}

export function resolveRecordingPath(file: string | null, dataDir: string): string {
  return file ? path.resolve(file) : path.resolve(dataDir, TEST_RECORDING);
}

export function loadRecording(file: string | null, dataDir: string): Recording {
  const resolved = resolveRecordingPath(file, dataDir);
  if (!fs.existsSync(resolved)) {
    throw new Error(`Recording not found: ${resolved}`);
  }
  const parsed = parseTelemetryCsv(fs.readFileSync(resolved, 'utf8'));
  if (parsed.samples.length === 0) {
    throw new Error(`Recording ${resolved} has no valid rows (${parsed.badRows} bad rows)`);
  }
  const samples = parsed.samples.slice().sort((a, b) => a.timestamp - b.timestamp);
  return {
    path: resolved,
    name: path.basename(resolved),
    samples,
    badRows: parsed.badRows,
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
