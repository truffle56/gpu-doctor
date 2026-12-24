export interface DetectionMetrics {
  tp: number;
  fp: number;
  tn: number;
  fn: number;
  precision: number;
  recall: number;
  f1: number;
  fpr: number;
  detected: boolean;
  /** Seconds from fault onset to first true positive during the fault window, or null if missed. */
  ttdSec: number | null;
}

export interface MetricSpread {
  mean: number;
  std: number;
}

export interface MetricSummary {
  precision: MetricSpread;
  recall: MetricSpread;
  f1: MetricSpread;
  fpr: MetricSpread;
  /** Mean and std over runs where the fault was detected; null if never detected. */
  ttdSec: MetricSpread | null;
  detectedRuns: number;
  totalRuns: number;
}

export function computeDetectionMetrics(
  predictions: readonly boolean[],
  labels: readonly boolean[],
  timestamps: readonly number[]
): DetectionMetrics {
  const n = Math.min(predictions.length, labels.length, timestamps.length);
  let tp = 0;
  let fp = 0;
  let tn = 0;
  let fn = 0;
  let firstFaultIdx = -1;
  let firstTpIdx = -1;

  for (let i = 0; i < n; i++) {
    const pred = predictions[i];
    const truth = labels[i];
    if (truth && firstFaultIdx === -1) {
      firstFaultIdx = i;
    }
    if (pred && truth) {
      tp += 1;
      if (firstTpIdx === -1) {
        firstTpIdx = i;
      }
    } else if (pred && !truth) {
      fp += 1;
    } else if (!pred && truth) {
      fn += 1;
    } else {
      tn += 1;
    }
  }

  const precision = tp + fp > 0 ? tp / (tp + fp) : 0;
  const recall = tp + fn > 0 ? tp / (tp + fn) : 0;
  const f1 = precision + recall > 0 ? (2 * precision * recall) / (precision + recall) : 0;
  const fpr = fp + tn > 0 ? fp / (fp + tn) : 0;
  const detected = firstTpIdx !== -1 && firstFaultIdx !== -1;
  const ttdSec = detected ? Math.max(0, (timestamps[firstTpIdx] - timestamps[firstFaultIdx]) / 1000) : null;

  return { tp, fp, tn, fn, precision, recall, f1, fpr, detected, ttdSec };
}

export function meanStd(values: readonly number[]): MetricSpread {
  if (values.length === 0) {
    return { mean: 0, std: 0 };
  }
  const mean = values.reduce((a, b) => a + b, 0) / values.length;
  const variance = values.reduce((acc, v) => acc + (v - mean) * (v - mean), 0) / values.length;
  return { mean, std: Math.sqrt(variance) };
}

export function summarizeMetrics(runs: readonly DetectionMetrics[]): MetricSummary {
  const ttds = runs.map((r) => r.ttdSec).filter((v): v is number => v !== null);
  return {
    precision: meanStd(runs.map((r) => r.precision)),
    recall: meanStd(runs.map((r) => r.recall)),
    f1: meanStd(runs.map((r) => r.f1)),
    fpr: meanStd(runs.map((r) => r.fpr)),
    ttdSec: ttds.length > 0 ? meanStd(ttds) : null,
    detectedRuns: ttds.length,
    totalRuns: runs.length,
  };
}
