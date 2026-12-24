import type { DataFrame } from '@grafana/data';
import {
  DETECTOR_IDS,
  DETECTOR_LABELS,
  DetectorId,
  PRETRAINED_BUNDLE,
  runAllDetectors,
  TelemetrySample,
} from './shared';
import { DetectorFilter, FaultEvent, Swimlane } from './types';

const DETECTOR_COLORS: Readonly<Record<DetectorId, string>> = {
  static_limits: '#94A3B8',
  rolling_zscore: '#38BDF8',
  mahalanobis: '#22C55E',
  autoencoder: '#A78BFA',
};

function readNum(values: { length: number; [index: number]: unknown } | undefined, i: number): number | null {
  if (!values || i >= values.length) return null;
  const v = values[i];
  return typeof v === 'number' && Number.isFinite(v) ? v : null;
}

export function extractSamplesAndInjected(frames: readonly DataFrame[]): {
  samples: TelemetrySample[];
  injected: boolean[];
} {
  for (const frame of frames) {
    const timeField = frame.fields.find((f) => f.type === 'time');
    if (!timeField || timeField.values.length === 0) continue;
    const byName = new Map(frame.fields.map((f) => [f.name, f.values]));
    const n = timeField.values.length;
    const samples: TelemetrySample[] = [];
    const injected: boolean[] = [];
    for (let i = 0; i < n; i++) {
      const ts = readNum(timeField.values, i);
      if (ts === null) continue;
      samples.push({
        timestamp: ts,
        temp_c: readNum(byName.get('temp_c'), i),
        util_pct: readNum(byName.get('util_pct'), i),
        power_w: readNum(byName.get('power_w'), i),
        fan_pct: readNum(byName.get('fan_pct'), i),
        clock_mhz: readNum(byName.get('clock_mhz'), i),
        throttle_reasons: readNum(byName.get('throttle_reasons'), i),
      });
      const inj = readNum(byName.get('fault_injected'), i);
      injected.push(inj !== null && inj > 0);
    }
    if (samples.length > 0) {
      return { samples, injected };
    }
  }
  return { samples: [], injected: [] };
}

function collapseRuns(
  timestamps: readonly number[],
  flags: readonly boolean[],
  scores: readonly number[] | null,
  meta: { key: string; kind: 'injected' | 'detected'; source: string; color: string },
  minSamples: number
): FaultEvent[] {
  const events: FaultEvent[] = [];
  let start = -1;
  let peak = -Infinity;

  const flush = (endIdx: number): void => {
    const count = endIdx - start + 1;
    if (count >= minSamples) {
      const t0 = timestamps[start];
      const t1 = timestamps[endIdx];
      events.push({
        id: `${meta.key}-${start}`,
        kind: meta.kind,
        source: meta.source,
        color: meta.color,
        startTime: t0,
        endTime: t1,
        durationSec: Math.max(0, (t1 - t0) / 1000),
        sampleCount: count,
        peakScore: scores ? peak : null,
      });
    }
    start = -1;
    peak = -Infinity;
  };

  for (let i = 0; i < flags.length; i++) {
    if (flags[i]) {
      if (start === -1) start = i;
      if (scores && scores[i] > peak) peak = scores[i];
    } else if (start !== -1) {
      flush(i - 1);
    }
  }
  if (start !== -1) {
    flush(flags.length - 1);
  }
  return events;
}

export function buildFaultTimeline(
  samples: readonly TelemetrySample[],
  injected: readonly boolean[],
  filter: DetectorFilter,
  minEpisodeSamples: number
): { lanes: Swimlane[]; events: FaultEvent[]; tMin: number; tMax: number } {
  if (samples.length === 0) {
    return { lanes: [], events: [], tMin: 0, tMax: 0 };
  }
  const timestamps = samples.map((s) => s.timestamp);
  const minSamples = Math.max(1, Math.floor(minEpisodeSamples));
  const lanes: Swimlane[] = [];
  const allEvents: FaultEvent[] = [];

  const injectedEvents = collapseRuns(
    timestamps,
    injected,
    null,
    { key: 'injected', kind: 'injected', source: 'Injected fault (synthetic)', color: '#EF4444' },
    1
  );
  if (injectedEvents.length > 0) {
    lanes.push({ key: 'injected', label: 'Injected', color: '#EF4444', events: injectedEvents });
    allEvents.push(...injectedEvents);
  }

  const outputs = runAllDetectors(samples, PRETRAINED_BUNDLE);
  const activeDetectors: readonly DetectorId[] = filter === 'all' ? DETECTOR_IDS : [filter];
  for (const det of activeDetectors) {
    const evs = collapseRuns(
      timestamps,
      outputs[det].predictions,
      outputs[det].scores,
      { key: det, kind: 'detected', source: DETECTOR_LABELS[det], color: DETECTOR_COLORS[det] },
      minSamples
    );
    lanes.push({ key: det, label: DETECTOR_LABELS[det], color: DETECTOR_COLORS[det], events: evs });
    allEvents.push(...evs);
  }

  allEvents.sort((a, b) => b.startTime - a.startTime);
  return {
    lanes,
    events: allEvents,
    tMin: timestamps[0],
    tMax: timestamps[timestamps.length - 1],
  };
}

export function formatClock(ts: number): string {
  const d = new Date(ts);
  return Number.isNaN(d.getTime())
    ? ''
    : d.toLocaleTimeString([], { hour12: false, hour: '2-digit', minute: '2-digit', second: '2-digit' });
}
