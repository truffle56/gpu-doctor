import { TelemetrySample } from '../types';
import { extractFeatures, normalizeMatrix, Normalizer, NUM_FEATURES } from './features';

export const DETECTOR_IDS = ['static_limits', 'rolling_zscore', 'mahalanobis', 'autoencoder'] as const;
export type DetectorId = (typeof DETECTOR_IDS)[number];

export const DETECTOR_LABELS: Readonly<Record<DetectorId, string>> = {
  static_limits: 'Static limits',
  rolling_zscore: 'Rolling z-score',
  mahalanobis: 'Mahalanobis distance',
  autoencoder: 'Autoencoder (6-8-3-8-6)',
};

export const CALIBRATION_PERCENTILE = 99;
export const ROLLING_Z_WINDOW = 60;
export const ROLLING_Z_MIN_HISTORY = 5;
export const ROLLING_Z_STD_FLOOR_RATIO = 0.25;
export const MAHALANOBIS_REG_EPS = 1e-3;

export interface StaticLimitsParams {
  min: number[];
  max: number[];
  threshold: number;
}

export interface RollingZScoreParams {
  windowSize: number;
  stdFloor: number[];
  fallbackMean: number[];
  fallbackStd: number[];
  threshold: number;
}

export interface MahalanobisParams {
  mean: number[];
  invCov: number[][];
  threshold: number;
}

export interface DenseLayerWeights {
  /** Shape [inDim][outDim] matching TensorFlow.js Dense kernel layout. */
  kernel: number[][];
  /** Shape [outDim]. */
  bias: number[];
  activation: 'relu' | 'linear';
}

export interface AutoencoderParams {
  architecture: readonly [6, 8, 3, 8, 6];
  layers: DenseLayerWeights[];
  threshold: number;
  seed: number;
  epochs: number;
  learningRate: number;
  lossHistory: number[];
}

export interface DetectorBundle {
  version: string;
  trainedOn: string;
  normalizer: Normalizer;
  staticLimits: StaticLimitsParams;
  rollingZScore: RollingZScoreParams;
  mahalanobis: MahalanobisParams;
  autoencoder: AutoencoderParams;
}

export interface DetectorOutput {
  scores: number[];
  threshold: number;
  predictions: boolean[];
  perFeatureErrors?: number[][];
}

/** Linear-interpolation percentile p in [0, 100]. Used identically for all 4 detectors. */
export function percentile(values: readonly number[], p: number): number {
  const finite = values.filter((v) => Number.isFinite(v)).sort((a, b) => a - b);
  if (finite.length === 0) {
    return 0;
  }
  const rank = (Math.min(100, Math.max(0, p)) / 100) * (finite.length - 1);
  const lo = Math.floor(rank);
  const hi = Math.ceil(rank);
  const frac = rank - lo;
  return finite[lo] + frac * (finite[hi] - finite[lo]);
}

// ---------- 1. Static limits per sensor ----------

export function fitStaticLimits(trainRawRows: readonly number[][]): Omit<StaticLimitsParams, 'threshold'> {
  const min = new Array<number>(NUM_FEATURES).fill(Infinity);
  const max = new Array<number>(NUM_FEATURES).fill(-Infinity);
  for (const row of trainRawRows) {
    for (let j = 0; j < NUM_FEATURES; j++) {
      if (row[j] < min[j]) min[j] = row[j];
      if (row[j] > max[j]) max[j] = row[j];
    }
  }
  for (let j = 0; j < NUM_FEATURES; j++) {
    if (!Number.isFinite(min[j])) {
      min[j] = 0;
      max[j] = 1;
    }
  }
  return { min, max };
}

/** Max normalized distance from each sensor's training midpoint/half-range (1.0 = at training edge). */
export function scoreStaticLimits(rawRows: readonly number[][], params: Omit<StaticLimitsParams, 'threshold'>): number[] {
  const mid = params.min.map((lo, j) => (lo + params.max[j]) / 2);
  const half = params.min.map((lo, j) => Math.max((params.max[j] - lo) / 2, 1e-6));
  return rawRows.map((row) => {
    let maxScore = 0;
    for (let j = 0; j < NUM_FEATURES; j++) {
      const s = Math.abs(row[j] - mid[j]) / half[j];
      if (s > maxScore) maxScore = s;
    }
    return maxScore;
  });
}

// ---------- 2. Rolling z-score per sensor ----------

export function fitRollingZScore(
  trainNorm: Normalizer,
  windowSize = ROLLING_Z_WINDOW
): Omit<RollingZScoreParams, 'threshold'> {
  return {
    windowSize,
    stdFloor: trainNorm.std.map((s) => Math.max(1e-6, s * ROLLING_Z_STD_FLOOR_RATIO)),
    fallbackMean: trainNorm.mean.slice(),
    fallbackStd: trainNorm.std.slice(),
  };
}

/** Strictly causal trailing rolling z-score across the 6 features (uses [t-window, t-1]). */
export function scoreRollingZScore(
  rawRows: readonly number[][],
  params: Omit<RollingZScoreParams, 'threshold'>
): number[] {
  const n = rawRows.length;
  const w = Math.max(2, Math.floor(params.windowSize));
  const scores = new Array<number>(n);

  for (let t = 0; t < n; t++) {
    const start = Math.max(0, t - w);
    const count = t - start;
    let maxZ = 0;
    for (let j = 0; j < NUM_FEATURES; j++) {
      let mean: number;
      let std: number;
      if (count < ROLLING_Z_MIN_HISTORY) {
        mean = params.fallbackMean[j];
        std = params.fallbackStd[j];
      } else {
        let sum = 0;
        for (let k = start; k < t; k++) {
          sum += rawRows[k][j];
        }
        mean = sum / count;
        let sq = 0;
        for (let k = start; k < t; k++) {
          const d = rawRows[k][j] - mean;
          sq += d * d;
        }
        std = Math.max(Math.sqrt(sq / count), params.stdFloor[j]);
      }
      const z = Math.abs(rawRows[t][j] - mean) / Math.max(1e-6, std);
      if (z > maxZ) maxZ = z;
    }
    scores[t] = maxZ;
  }
  return scores;
}

// ---------- 3. Mahalanobis distance ----------

/** Gauss-Jordan matrix inversion for small square matrices (6x6). */
export function invertMatrix(matrix: readonly number[][]): number[][] {
  const n = matrix.length;
  const aug: number[][] = matrix.map((row, i) => [
    ...row,
    ...Array.from({ length: n }, (_, j) => (i === j ? 1 : 0)),
  ]);

  for (let col = 0; col < n; col++) {
    let pivotRow = col;
    let maxAbs = Math.abs(aug[col][col]);
    for (let r = col + 1; r < n; r++) {
      const a = Math.abs(aug[r][col]);
      if (a > maxAbs) {
        maxAbs = a;
        pivotRow = r;
      }
    }
    if (maxAbs < 1e-12) {
      throw new Error('Matrix is singular and cannot be inverted');
    }
    if (pivotRow !== col) {
      const tmp = aug[col];
      aug[col] = aug[pivotRow];
      aug[pivotRow] = tmp;
    }
    const pivot = aug[col][col];
    for (let c = 0; c < 2 * n; c++) {
      aug[col][c] /= pivot;
    }
    for (let r = 0; r < n; r++) {
      if (r === col) continue;
      const factor = aug[r][col];
      if (factor === 0) continue;
      for (let c = 0; c < 2 * n; c++) {
        aug[r][c] -= factor * aug[col][c];
      }
    }
  }

  return aug.map((row) => row.slice(n));
}

export function fitMahalanobis(
  trainNormRows: readonly number[][],
  regEps = MAHALANOBIS_REG_EPS
): Omit<MahalanobisParams, 'threshold'> {
  const n = trainNormRows.length;
  const mean = new Array<number>(NUM_FEATURES).fill(0);
  if (n > 0) {
    for (const r of trainNormRows) {
      for (let j = 0; j < NUM_FEATURES; j++) mean[j] += r[j];
    }
    for (let j = 0; j < NUM_FEATURES; j++) mean[j] /= n;
  }

  const cov: number[][] = Array.from({ length: NUM_FEATURES }, () => new Array<number>(NUM_FEATURES).fill(0));
  const denom = Math.max(1, n - 1);
  for (const r of trainNormRows) {
    for (let i = 0; i < NUM_FEATURES; i++) {
      const di = r[i] - mean[i];
      for (let j = i; j < NUM_FEATURES; j++) {
        const val = (di * (r[j] - mean[j])) / denom;
        cov[i][j] += val;
        if (i !== j) cov[j][i] += val;
      }
    }
  }
  for (let i = 0; i < NUM_FEATURES; i++) {
    cov[i][i] += regEps;
  }

  return { mean, invCov: invertMatrix(cov) };
}

export function scoreMahalanobis(
  normRows: readonly number[][],
  params: Omit<MahalanobisParams, 'threshold'>
): number[] {
  const { mean, invCov } = params;
  return normRows.map((row) => {
    const d = new Array<number>(NUM_FEATURES);
    for (let i = 0; i < NUM_FEATURES; i++) {
      d[i] = row[i] - mean[i];
    }
    let quad = 0;
    for (let i = 0; i < NUM_FEATURES; i++) {
      let rowDot = 0;
      for (let j = 0; j < NUM_FEATURES; j++) {
        rowDot += invCov[i][j] * d[j];
      }
      quad += d[i] * rowDot;
    }
    return Math.sqrt(Math.max(0, quad));
  });
}

// ---------- 4. Autoencoder 6-8-3-8-6 (exact forward pass for TF.js Dense weights) ----------

export function forwardAutoencoder(input: readonly number[], layers: readonly DenseLayerWeights[]): number[] {
  let act: number[] = input.slice();
  for (const layer of layers) {
    const outDim = layer.bias.length;
    const next = new Array<number>(outDim);
    for (let j = 0; j < outDim; j++) {
      let sum = layer.bias[j];
      for (let i = 0; i < act.length; i++) {
        sum += act[i] * layer.kernel[i][j];
      }
      next[j] = layer.activation === 'relu' ? (sum > 0 ? sum : 0) : sum;
    }
    act = next;
  }
  return act;
}

export function scoreAutoencoder(
  normRows: readonly number[][],
  layers: readonly DenseLayerWeights[]
): { scores: number[]; perFeatureErrors: number[][] } {
  const scores = new Array<number>(normRows.length);
  const perFeatureErrors = new Array<number[]>(normRows.length);
  for (let t = 0; t < normRows.length; t++) {
    const x = normRows[t];
    const recon = forwardAutoencoder(x, layers);
    const errs = new Array<number>(NUM_FEATURES);
    let mse = 0;
    for (let j = 0; j < NUM_FEATURES; j++) {
      const diff = x[j] - recon[j];
      const sq = diff * diff;
      errs[j] = sq;
      mse += sq;
    }
    scores[t] = mse / NUM_FEATURES;
    perFeatureErrors[t] = errs;
  }
  return { scores, perFeatureErrors };
}

/** Runs all 4 detectors on identical TelemetrySample[] input (detectors never see fault labels). */
export function runAllDetectors(
  samples: readonly TelemetrySample[],
  bundle: DetectorBundle
): Record<DetectorId, DetectorOutput> {
  const { rows: rawRows } = extractFeatures(samples);
  const normRows = normalizeMatrix(rawRows, bundle.normalizer);

  const staticScores = scoreStaticLimits(rawRows, bundle.staticLimits);
  const rollingScores = scoreRollingZScore(rawRows, bundle.rollingZScore);
  const mahaScores = scoreMahalanobis(normRows, bundle.mahalanobis);
  const ae = scoreAutoencoder(normRows, bundle.autoencoder.layers);

  return {
    static_limits: {
      scores: staticScores,
      threshold: bundle.staticLimits.threshold,
      predictions: staticScores.map((s) => s > bundle.staticLimits.threshold),
    },
    rolling_zscore: {
      scores: rollingScores,
      threshold: bundle.rollingZScore.threshold,
      predictions: rollingScores.map((s) => s > bundle.rollingZScore.threshold),
    },
    mahalanobis: {
      scores: mahaScores,
      threshold: bundle.mahalanobis.threshold,
      predictions: mahaScores.map((s) => s > bundle.mahalanobis.threshold),
    },
    autoencoder: {
      scores: ae.scores,
      threshold: bundle.autoencoder.threshold,
      predictions: ae.scores.map((s) => s > bundle.autoencoder.threshold),
      perFeatureErrors: ae.perFeatureErrors,
    },
  };
}
