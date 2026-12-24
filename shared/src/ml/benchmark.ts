import { FaultType, injectFault } from '../faults';
import { TelemetrySample } from '../types';
import { DETECTOR_IDS, DETECTOR_LABELS, DetectorBundle, DetectorId, runAllDetectors } from './detectors';
import { computeDetectionMetrics, DetectionMetrics, MetricSummary, summarizeMetrics } from './metrics';

export const BENCHMARK_FAULTS: readonly Exclude<FaultType, 'none'>[] = [
  'power_spike',
  'thermal_creep',
  'fan_stall',
  'power_temp_high_util_low',
];

export const DEFAULT_BENCHMARK_SEED = 2026;
export const DEFAULT_BENCHMARK_ONSETS = 10;
export const DEFAULT_BENCHMARK_INTENSITY = 1.0;
export const DEFAULT_BENCHMARK_DURATION_SAMPLES = 180;
export const DEFAULT_BENCHMARK_WARMUP_SAMPLES = 60;

export interface BenchmarkConfig {
  seed: number;
  onsetCount: number;
  intensity: number;
  durationSamples: number;
  warmupSamples: number;
}

export interface BenchmarkRow {
  fault: Exclude<FaultType, 'none'> | 'overall';
  detector: DetectorId;
  summary: MetricSummary;
}

export interface BenchmarkReport {
  config: BenchmarkConfig;
  testRows: number;
  onsetIndices: Record<Exclude<FaultType, 'none'>, number[]>;
  rows: BenchmarkRow[];
  note: string;
}

/** Deterministic Mulberry32 PRNG. */
export function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Picks `count` deterministic onset indices across [minOnset, maxOnset], stratified so runs span the whole session. */
export function sampleSeededOnsets(
  totalSamples: number,
  count: number,
  warmupSamples: number,
  durationSamples: number,
  rng: () => number
): number[] {
  const minOnset = Math.min(warmupSamples, Math.max(0, totalSamples - 10));
  const maxOnset = Math.max(minOnset + 1, totalSamples - Math.min(durationSamples, Math.floor(totalSamples * 0.4)));
  const span = Math.max(1, maxOnset - minOnset);
  const out: number[] = [];
  for (let k = 0; k < count; k++) {
    const lo = minOnset + Math.floor((k * span) / count);
    const hi = minOnset + Math.max(lo - minOnset + 1, Math.floor(((k + 1) * span) / count));
    const idx = lo + Math.floor(rng() * Math.max(1, hi - lo));
    out.push(Math.min(maxOnset, Math.max(minOnset, idx)));
  }
  return out;
}

export function runBenchmark(
  testSamples: readonly TelemetrySample[],
  bundle: DetectorBundle,
  partialConfig: Partial<BenchmarkConfig> = {}
): BenchmarkReport {
  const config: BenchmarkConfig = {
    seed: partialConfig.seed ?? DEFAULT_BENCHMARK_SEED,
    onsetCount: partialConfig.onsetCount ?? DEFAULT_BENCHMARK_ONSETS,
    intensity: partialConfig.intensity ?? DEFAULT_BENCHMARK_INTENSITY,
    durationSamples: partialConfig.durationSamples ?? DEFAULT_BENCHMARK_DURATION_SAMPLES,
    warmupSamples: partialConfig.warmupSamples ?? DEFAULT_BENCHMARK_WARMUP_SAMPLES,
  };

  const rng = mulberry32(config.seed);
  const timestamps = testSamples.map((s) => s.timestamp);
  const onsetIndices = {} as Record<Exclude<FaultType, 'none'>, number[]>;
  const rows: BenchmarkRow[] = [];
  const overallRuns: Record<DetectorId, DetectionMetrics[]> = {
    static_limits: [],
    rolling_zscore: [],
    mahalanobis: [],
    autoencoder: [],
  };

  for (const fault of BENCHMARK_FAULTS) {
    const onsets = sampleSeededOnsets(
      testSamples.length,
      config.onsetCount,
      config.warmupSamples,
      config.durationSamples,
      rng
    );
    onsetIndices[fault] = onsets;

    const perDetector: Record<DetectorId, DetectionMetrics[]> = {
      static_limits: [],
      rolling_zscore: [],
      mahalanobis: [],
      autoencoder: [],
    };

    for (const onsetIndex of onsets) {
      const injected = injectFault(testSamples, {
        type: fault,
        intensity: config.intensity,
        onsetIndex,
        durationSamples: config.durationSamples,
      });
      // Detectors receive ONLY injected.samples — never injected.labels.
      const outputs = runAllDetectors(injected.samples, bundle);
      for (const det of DETECTOR_IDS) {
        const m = computeDetectionMetrics(outputs[det].predictions, injected.labels, timestamps);
        perDetector[det].push(m);
        overallRuns[det].push(m);
      }
    }

    for (const det of DETECTOR_IDS) {
      rows.push({ fault, detector: det, summary: summarizeMetrics(perDetector[det]) });
    }
  }

  for (const det of DETECTOR_IDS) {
    rows.push({ fault: 'overall', detector: det, summary: summarizeMetrics(overallRuns[det]) });
  }

  return {
    config,
    testRows: testSamples.length,
    onsetIndices,
    rows,
    note: 'Synthetic faults injected into a single NVIDIA RTX 2070 test session (data/normal_test.csv). All 4 detectors run on identical input with 99th-percentile thresholds calibrated on held-out blocks of normal_train.csv.',
  };
}

export function benchmarkToCsv(report: BenchmarkReport): string {
  const header = [
    'fault',
    'detector',
    'precision_mean',
    'precision_std',
    'recall_mean',
    'recall_std',
    'f1_mean',
    'f1_std',
    'fpr_mean',
    'fpr_std',
    'ttd_sec_mean',
    'ttd_sec_std',
    'detected_runs',
    'total_runs',
  ].join(',');

  const fmt = (n: number): string => n.toFixed(4);
  const lines = report.rows.map((r) => {
    const s = r.summary;
    return [
      r.fault,
      DETECTOR_LABELS[r.detector],
      fmt(s.precision.mean),
      fmt(s.precision.std),
      fmt(s.recall.mean),
      fmt(s.recall.std),
      fmt(s.f1.mean),
      fmt(s.f1.std),
      fmt(s.fpr.mean),
      fmt(s.fpr.std),
      s.ttdSec ? s.ttdSec.mean.toFixed(2) : 'N/A',
      s.ttdSec ? s.ttdSec.std.toFixed(2) : 'N/A',
      String(s.detectedRuns),
      String(s.totalRuns),
    ].join(',');
  });

  return [header, ...lines].join('\n') + '\n';
}
