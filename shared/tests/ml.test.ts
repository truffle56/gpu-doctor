import * as tf from '@tensorflow/tfjs';
import {
  benchmarkToCsv,
  computeDetectionMetrics,
  computeRegimeFpr,
  DenseLayerWeights,
  DetectorBundle,
  extractFeatures,
  fitMahalanobis,
  fitNormalizer,
  fitRollingZScore,
  fitStaticLimits,
  forwardAutoencoder,
  invertMatrix,
  mulberry32,
  normalizeMatrix,
  percentile,
  runAllDetectors,
  runBenchmark,
  scoreAutoencoder,
  scoreMahalanobis,
  scoreRollingZScore,
  scoreStaticLimits,
  splitTrainCalibration,
  summarizeMetrics,
  verifyNoLeakage,
} from '../src/ml';
import { TelemetrySample } from '../src/types';

function makeSyntheticSession(
  n: number,
  startMs: number,
  seed: number
): TelemetrySample[] {
  const rng = mulberry32(seed);
  const out: TelemetrySample[] = [];
  for (let i = 0; i < n; i++) {
    const frac = i / n;
    const isGaming = frac >= 0.3 && frac < 0.78;
    const isCooldown = frac >= 0.78;
    const noise = () => (rng() - 0.5) * 2;
    const temp = isGaming ? 72 + noise() * 2 : isCooldown ? 58 - (frac - 0.78) * 15 + noise() : 55 + noise();
    const util = isGaming ? 85 + noise() * 8 : 12 + noise() * 5;
    const power = isGaming ? 150 + noise() * 10 : 25 + noise() * 4;
    const fan = isGaming ? 105 + noise() * 5 : isCooldown && frac < 0.85 ? 40 : 0;
    const clock = isGaming ? 1860 + noise() * 30 : 300 + noise() * 20;
    out.push({
      timestamp: startMs + i * 1000,
      temp_c: temp,
      util_pct: Math.max(0, util),
      power_w: Math.max(5, power),
      fan_pct: Math.max(0, fan),
      clock_mhz: Math.max(200, clock),
      throttle_reasons: isGaming ? 0x4c : 0x1,
    });
  }
  return out;
}

function makeIdentityAutoencoder(): DenseLayerWeights[] {
  // Simple deterministic 6-8-3-8-6 layers for unit testing forward/scoring mechanics
  const rng = mulberry32(7);
  const makeLayer = (inDim: number, outDim: number, activation: 'relu' | 'linear'): DenseLayerWeights => ({
    kernel: Array.from({ length: inDim }, () => Array.from({ length: outDim }, () => (rng() - 0.5) * 0.4)),
    bias: Array.from({ length: outDim }, () => (rng() - 0.5) * 0.1),
    activation,
  });
  return [
    makeLayer(6, 8, 'relu'),
    makeLayer(8, 3, 'relu'),
    makeLayer(3, 8, 'relu'),
    makeLayer(8, 6, 'linear'),
  ];
}

describe('extractFeatures & normalizer', () => {
  it('computes 30 s temperature slope and preserves fan_pct > 100 and 0 while hot', () => {
    const samples: TelemetrySample[] = Array.from({ length: 40 }, (_, i) => ({
      timestamp: i * 1000,
      temp_c: 50 + i * 0.5, // +0.5 °C/s
      util_pct: 80,
      power_w: 150,
      fan_pct: i === 20 ? 111 : i === 25 ? 0 : 100,
      clock_mhz: 1850,
      throttle_reasons: 0x4c,
    }));
    const { rows } = extractFeatures(samples);
    expect(rows).toHaveLength(40);
    expect(rows[0][5]).toBe(0);
    expect(rows[35][5]).toBeCloseTo(0.5, 5);
    expect(rows[20][3]).toBe(111);
    expect(rows[25][3]).toBe(0);
    expect(rows[25][0]).toBeCloseTo(62.5, 5);
  });

  it('normalizes training features to zero mean and unit variance', () => {
    const samples = makeSyntheticSession(200, 0, 1);
    const { rows } = extractFeatures(samples);
    const norm = fitNormalizer(rows);
    const z = normalizeMatrix(rows, norm);
    for (let j = 0; j < 6; j++) {
      const col = z.map((r) => r[j]);
      const mean = col.reduce((a, b) => a + b, 0) / col.length;
      const variance = col.reduce((a, b) => a + (b - mean) ** 2, 0) / col.length;
      expect(mean).toBeCloseTo(0, 6);
      expect(variance).toBeCloseTo(1, 5);
    }
  });
});

describe('splitTrainCalibration & verifyNoLeakage', () => {
  it('holds out disjoint calibration blocks across idle, gaming, and cooldown with zero leakage', () => {
    const train = makeSyntheticSession(600, 1_000_000, 10);
    const test = makeSyntheticSession(400, 2_000_000, 20);
    const split = splitTrainCalibration(train);
    const report = verifyNoLeakage(train, test, split);

    expect(report.trainCalDisjoint).toBe(true);
    expect(report.trainTestDisjoint).toBe(true);
    expect(report.calTestDisjoint).toBe(true);
    expect(report.calBlocksCoverIdleGamingCooldown).toBe(true);
    expect(report.allChecksPassed).toBe(true);
    expect(report.trainCount + report.calCount).toBe(600);
  });

  it('flags timestamp overlap between train and test', () => {
    const train = makeSyntheticSession(240, 1_000_000, 10);
    const overlappingTest = makeSyntheticSession(120, 1_100_000, 20);
    const split = splitTrainCalibration(train);
    const report = verifyNoLeakage(train, overlappingTest, split);

    expect(report.trainTestDisjoint).toBe(false);
    expect(report.allChecksPassed).toBe(false);
  });
});

describe('detectors', () => {
  it('percentile interpolates linearly', () => {
    expect(percentile([10, 20, 30, 40, 50], 0)).toBe(10);
    expect(percentile([10, 20, 30, 40, 50], 50)).toBe(30);
    expect(percentile([10, 20, 30, 40, 50], 99)).toBeCloseTo(49.6, 5);
  });

  it('static limits scores in-range <= 1 and flags out-of-range spikes > 1', () => {
    const samples = makeSyntheticSession(200, 0, 3);
    const { rows } = extractFeatures(samples);
    const model = fitStaticLimits(rows);
    const normalScores = scoreStaticLimits(rows, model);
    expect(Math.max(...normalScores)).toBeLessThanOrEqual(1 + 1e-9);

    const spike = rows[100].slice();
    spike[2] += 120; // huge power spike
    expect(scoreStaticLimits([spike], model)[0]).toBeGreaterThan(2);
  });

  it('rolling z-score is strictly causal and detects sudden jumps', () => {
    const samples = makeSyntheticSession(150, 0, 4);
    const { rows } = extractFeatures(samples);
    const norm = fitNormalizer(rows);
    const params = fitRollingZScore(norm, 60);

    const cleanScores = scoreRollingZScore(rows, params);
    const spiked = rows.map((r) => r.slice());
    spiked[110][2] += 100; // power spike during steady gaming window [50..109]
    const spikedScores = scoreRollingZScore(spiked, params);
    expect(spikedScores[109]).toBe(cleanScores[109]); // strictly causal
    expect(spikedScores[110]).toBeGreaterThan(cleanScores[110] + 4);
    expect(spikedScores[110]).toBeGreaterThan(5);
  });

  it('Mahalanobis distance inverts covariance accurately and detects multivariate violations', () => {
    // Strongly correlated training data: power rises linearly with util
    const rng = mulberry32(42);
    const trainRows = Array.from({ length: 200 }, () => {
      const u = rng() * 100;
      const p = 20 + 1.4 * u + (rng() - 0.5) * 4;
      const t = 50 + 0.25 * u + (rng() - 0.5) * 2;
      return [t, u, p, u > 50 ? 100 : 0, 300 + u * 15, (rng() - 0.5) * 0.1];
    });
    const norm = fitNormalizer(trainRows);
    const zTrain = normalizeMatrix(trainRows, norm);
    const maha = fitMahalanobis(zTrain);

    // Verify matrix inversion identity on a 2x2
    const inv2 = invertMatrix([
      [4, 7],
      [2, 6],
    ]);
    expect(inv2[0][0]).toBeCloseTo(0.6, 6);
    expect(inv2[0][1]).toBeCloseTo(-0.7, 6);

    // Normal gaming point vs phantom power (high power, low util — within each sensor's marginal range!)
    const normalPoint = normalizeMatrix([[72, 85, 139, 100, 1575, 0]], norm);
    const phantomPoint = normalizeMatrix([[72, 2, 139, 100, 1575, 0]], norm);
    const [dNormal] = scoreMahalanobis(normalPoint, maha);
    const [dPhantom] = scoreMahalanobis(phantomPoint, maha);
    expect(dPhantom).toBeGreaterThan(dNormal * 5);
  });

  it('autoencoder pure-TS forward pass matches TensorFlow.js CPU backend exactly', async () => {
    await tf.setBackend('cpu');
    await tf.ready();

    const layers = makeIdentityAutoencoder();
    const model = tf.sequential();
    for (let i = 0; i < layers.length; i++) {
      const l = layers[i];
      model.add(
        tf.layers.dense({
          inputShape: i === 0 ? [l.kernel.length] : undefined,
          units: l.bias.length,
          activation: l.activation,
        })
      );
      model.layers[i].setWeights([tf.tensor2d(l.kernel), tf.tensor1d(l.bias)]);
    }

    const x = [0.5, -1.2, 0.8, 1.1, -0.3, 0.2];
    const tsOut = forwardAutoencoder(x, layers);
    const tfPred = model.predict(tf.tensor2d([x])) as tf.Tensor;
    const tfOut = Array.from(await tfPred.data());
    tfPred.dispose();
    model.dispose();

    for (let j = 0; j < 6; j++) {
      expect(tsOut[j]).toBeCloseTo(tfOut[j], 5);
    }

    const { scores, perFeatureErrors } = scoreAutoencoder([x], layers);
    const avgErr = perFeatureErrors[0].reduce((a, b) => a + b, 0) / 6;
    expect(scores[0]).toBeCloseTo(avgErr, 8);
  });
});

describe('metrics & benchmark', () => {
  it('computes precision, recall, F1, FPR, and TTD accurately', () => {
    const ts = [0, 1000, 2000, 3000, 4000, 5000];
    const labels = [false, false, true, true, true, false];
    const preds = [false, true, false, true, true, false]; // 1 FP, 2 TP, 1 FN, 2 TN; TTD = 1 s
    const m = computeDetectionMetrics(preds, labels, ts);

    expect(m.tp).toBe(2);
    expect(m.fp).toBe(1);
    expect(m.fn).toBe(1);
    expect(m.tn).toBe(2);
    expect(m.precision).toBeCloseTo(2 / 3, 6);
    expect(m.recall).toBeCloseTo(2 / 3, 6);
    expect(m.f1).toBeCloseTo(2 / 3, 6);
    expect(m.fpr).toBeCloseTo(1 / 3, 6);
    expect(m.detected).toBe(true);
    expect(m.ttdSec).toBe(1);

    const missed = computeDetectionMetrics([false, false, false, false, false, false], labels, ts);
    expect(missed.detected).toBe(false);
    expect(missed.ttdSec).toBeNull();

    const summary = summarizeMetrics([m, missed]);
    expect(summary.detectedRuns).toBe(1);
    expect(summary.totalRuns).toBe(2);
    expect(summary.ttdSec?.mean).toBe(1);
  });

  it('runs all 4 detectors deterministically and exports CSV', () => {
    const train = makeSyntheticSession(300, 0, 11);
    const test = makeSyntheticSession(300, 1_000_000, 22);
    const { rows } = extractFeatures(train);
    const norm = fitNormalizer(rows);
    const z = normalizeMatrix(rows, norm);
    const layers = makeIdentityAutoencoder();

    const bundle: DetectorBundle = {
      version: 'test',
      trainedOn: 'synthetic',
      normalizer: norm,
      staticLimits: { ...fitStaticLimits(rows), threshold: 1.0 },
      rollingZScore: { ...fitRollingZScore(norm), threshold: 3.0 },
      mahalanobis: { ...fitMahalanobis(z), threshold: 4.0 },
      autoencoder: {
        architecture: [6, 8, 3, 8, 6],
        layers,
        threshold: 1.0,
        seed: 2026,
        epochs: 1,
        learningRate: 0.01,
        lossHistory: [1.0],
      },
    };

    const outs = runAllDetectors(test.slice(0, 20), bundle);
    expect(Object.keys(outs)).toEqual(['static_limits', 'rolling_zscore', 'mahalanobis', 'autoencoder']);
    expect(outs.autoencoder.perFeatureErrors).toHaveLength(20);

    const r1 = runBenchmark(test, bundle, { seed: 2026, onsetCount: 3, durationSamples: 40, warmupSamples: 30 });
    const r2 = runBenchmark(test, bundle, { seed: 2026, onsetCount: 3, durationSamples: 40, warmupSamples: 30 });
    expect(r1).toEqual(r2);
    expect(r1.rows).toHaveLength(5 * 4); // 4 faults + overall, x 4 detectors

    const csv = benchmarkToCsv(r1);
    expect(csv.trim().split('\n')).toHaveLength(1 + 20);

    const regime = computeRegimeFpr(train, test, bundle, 50);
    expect(regime.utilCutoffPct).toBe(50);
    expect(regime.testLoad.lowLoadRows + regime.testLoad.highLoadRows).toBe(test.length);
    expect(regime.detectors).toHaveLength(4);
    for (const d of regime.detectors) {
      expect(d.highLoadTotal + d.lowLoadTotal).toBe(test.length);
      expect(d.highLoadFp + d.lowLoadFp).toBe(d.overallFp);
    }
  });
});
