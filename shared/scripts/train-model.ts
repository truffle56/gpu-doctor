/**
 * Seeded training & calibration script for GPU Doctor (Section 6 of AGENTS.md).
 *
 * - Reads ONLY data/normal_train.csv (never reads or tunes on data/normal_test.csv).
 * - Splits normal_train.csv into 12 blocks and holds out blocks [1, 6, 10]
 *   (idle, gaming, cooldown) strictly outside training.
 * - Drops a 30-sample boundary guard at segment starts so 30 s slopes and rolling
 *   windows never cross split boundaries.
 * - Fits normalizer + all 4 detectors on training segments ONLY.
 * - Trains the 6-8-3-8-6 autoencoder with TensorFlow.js (CPU backend) using a fixed
 *   seeded initializer and deterministic minibatch order.
 * - Calibrates EVERY detector's threshold identically: 99th percentile on the held-out
 *   calibration blocks.
 * - Writes shared/src/ml/pretrained.ts.
 */
import * as fs from 'node:fs';
import * as path from 'node:path';
import * as tf from '@tensorflow/tfjs';
import { parseTelemetryCsv } from '../src/csv';
import {
  CALIBRATION_PERCENTILE,
  DenseLayerWeights,
  DetectorBundle,
  extractFeatures,
  fitMahalanobis,
  fitNormalizer,
  fitRollingZScore,
  fitStaticLimits,
  mulberry32,
  normalizeMatrix,
  percentile,
  scoreAutoencoder,
  scoreMahalanobis,
  scoreRollingZScore,
  scoreStaticLimits,
  splitTrainCalibration,
} from '../src/ml';

const SEED = 2026;
const EPOCHS = 80;
const BATCH_SIZE = 32;
const LEARNING_RATE = 0.008;

function seededGlorotMatrix(inDim: number, outDim: number, rng: () => number): number[][] {
  const limit = Math.sqrt(6 / (inDim + outDim));
  return Array.from({ length: inDim }, () =>
    Array.from({ length: outDim }, () => (rng() * 2 - 1) * limit)
  );
}

function deterministicShuffle(indices: number[], rng: () => number): number[] {
  const arr = indices.slice();
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    const tmp = arr[i];
    arr[i] = arr[j];
    arr[j] = tmp;
  }
  return arr;
}

async function trainAutoencoder(trainNormRows: readonly number[][]): Promise<{
  layers: DenseLayerWeights[];
  lossHistory: number[];
}> {
  await tf.setBackend('cpu');
  await tf.ready();

  const rng = mulberry32(SEED);
  const specs: Array<{ inDim: number; outDim: number; activation: 'relu' | 'linear' }> = [
    { inDim: 6, outDim: 8, activation: 'relu' },
    { inDim: 8, outDim: 3, activation: 'relu' },
    { inDim: 3, outDim: 8, activation: 'relu' },
    { inDim: 8, outDim: 6, activation: 'linear' },
  ];

  const model = tf.sequential();
  for (let i = 0; i < specs.length; i++) {
    const s = specs[i];
    model.add(
      tf.layers.dense({
        inputShape: i === 0 ? [s.inDim] : undefined,
        units: s.outDim,
        activation: s.activation,
      })
    );
    const kernel = seededGlorotMatrix(s.inDim, s.outDim, rng);
    const bias = new Array<number>(s.outDim).fill(0);
    model.layers[i].setWeights([tf.tensor2d(kernel), tf.tensor1d(bias)]);
  }

  model.compile({
    optimizer: tf.train.adam(LEARNING_RATE),
    loss: 'meanSquaredError',
  });

  const baseIndices = Array.from({ length: trainNormRows.length }, (_, i) => i);
  const lossHistory: number[] = [];

  for (let epoch = 0; epoch < EPOCHS; epoch++) {
    const order = deterministicShuffle(baseIndices, rng);
    const orderedRows = order.map((idx) => trainNormRows[idx]);
    const xs = tf.tensor2d(orderedRows);
    const history = await model.fit(xs, xs, {
      epochs: 1,
      batchSize: BATCH_SIZE,
      shuffle: false,
      verbose: 0,
    });
    const lossVal = Number(history.history.loss[0]);
    lossHistory.push(Math.round(lossVal * 1e6) / 1e6);
    xs.dispose();
  }

  const layers: DenseLayerWeights[] = [];
  for (let i = 0; i < specs.length; i++) {
    const [kTensor, bTensor] = model.layers[i].getWeights();
    const kArr = (await kTensor.array()) as number[][];
    const bArr = (await bTensor.array()) as number[];
    layers.push({
      kernel: kArr.map((row) => row.map((v) => Math.round(v * 1e6) / 1e6)),
      bias: bArr.map((v) => Math.round(v * 1e6) / 1e6),
      activation: specs[i].activation,
    });
  }

  model.dispose();
  return { layers, lossHistory };
}

async function main(): Promise<void> {
  const root = path.resolve(__dirname, '..', '..');
  const trainPath = path.join(root, 'data', 'normal_train.csv');
  const parsed = parseTelemetryCsv(fs.readFileSync(trainPath, 'utf8'));
  const samples = parsed.samples.slice().sort((a, b) => a.timestamp - b.timestamp);

  console.log(`[train] loaded ${samples.length} valid rows (${parsed.badRows} bad rows skipped) from data/normal_train.csv`);

  const split = splitTrainCalibration(samples);
  const guard = split.boundaryGuard;

  const trainRawRows: number[][] = [];
  split.trainSegments.forEach((seg) => {
    const { rows } = extractFeatures(seg);
    trainRawRows.push(...rows.slice(Math.min(guard, Math.max(0, rows.length - 1))));
  });

  const calRawSegments: number[][][] = split.calSegments.map((seg) => extractFeatures(seg).rows);

  console.log(`[train] training segments: ${split.trainSegments.length} (${trainRawRows.length} guarded rows)`);
  console.log(
    `[train] held-out calibration blocks: ${split.blocks
      .filter((b) => b.role === 'calibration')
      .map((b) => `block ${b.blockIndex} [temp=${b.meanTempC}C util=${b.meanUtilPct}% pwr=${b.meanPowerW}W n=${b.count}]`)
      .join(', ')}`
  );

  // Fit normalizer strictly on training rows
  const normalizer = fitNormalizer(trainRawRows);
  const trainNormRows = normalizeMatrix(trainRawRows, normalizer);

  // Fit all 4 detectors strictly on training rows
  const staticBase = fitStaticLimits(trainRawRows);
  const rollingBase = fitRollingZScore(normalizer);
  const mahaBase = fitMahalanobis(trainNormRows);
  console.log(`[train] training TensorFlow.js CPU autoencoder 6-8-3-8-6 (seed=${SEED}, epochs=${EPOCHS})...`);
  const { layers, lossHistory } = await trainAutoencoder(trainNormRows);
  console.log(`[train] autoencoder loss: epoch 1 = ${lossHistory[0].toFixed(5)} -> epoch ${EPOCHS} = ${lossHistory[lossHistory.length - 1].toFixed(5)}`);

  // Calibrate EVERY detector's threshold identically: 99th percentile on held-out calibration blocks
  const calStaticScores: number[] = [];
  const calRollingScores: number[] = [];
  const calMahaScores: number[] = [];
  const calAeScores: number[] = [];

  for (const rawSeg of calRawSegments) {
    const normSeg = normalizeMatrix(rawSeg, normalizer);
    const keepStart = Math.min(guard, Math.max(0, rawSeg.length - 1));
    calStaticScores.push(...scoreStaticLimits(rawSeg, staticBase).slice(keepStart));
    calRollingScores.push(...scoreRollingZScore(rawSeg, rollingBase).slice(keepStart));
    calMahaScores.push(...scoreMahalanobis(normSeg, mahaBase).slice(keepStart));
    calAeScores.push(...scoreAutoencoder(normSeg, layers).scores.slice(keepStart));
  }

  const bundle: DetectorBundle = {
    version: '1.0.0',
    trainedOn: 'data/normal_train.csv',
    normalizer,
    staticLimits: {
      ...staticBase,
      threshold: percentile(calStaticScores, CALIBRATION_PERCENTILE),
    },
    rollingZScore: {
      ...rollingBase,
      threshold: percentile(calRollingScores, CALIBRATION_PERCENTILE),
    },
    mahalanobis: {
      ...mahaBase,
      threshold: percentile(calMahaScores, CALIBRATION_PERCENTILE),
    },
    autoencoder: {
      architecture: [6, 8, 3, 8, 6],
      layers,
      threshold: percentile(calAeScores, CALIBRATION_PERCENTILE),
      seed: SEED,
      epochs: EPOCHS,
      learningRate: LEARNING_RATE,
      lossHistory,
    },
  };

  console.log(`[train] calibrated 99th-percentile thresholds (n=${calAeScores.length} calibration samples):`);
  console.log(`  static_limits  : ${bundle.staticLimits.threshold.toFixed(4)}`);
  console.log(`  rolling_zscore : ${bundle.rollingZScore.threshold.toFixed(4)}`);
  console.log(`  mahalanobis    : ${bundle.mahalanobis.threshold.toFixed(4)}`);
  console.log(`  autoencoder    : ${bundle.autoencoder.threshold.toFixed(6)}`);

  const outPath = path.join(root, 'shared', 'src', 'ml', 'pretrained.ts');
  const fileContent = `// Generated by shared/scripts/train-model.ts (seed=${SEED}). Do not hand-edit.
import { DetectorBundle } from './detectors';

export const PRETRAINED_BUNDLE: DetectorBundle = ${JSON.stringify(bundle, null, 2)};
`;
  fs.writeFileSync(outPath, fileContent, 'utf8');
  console.log(`[train] wrote ${outPath}`);
}

main().catch((err: unknown) => {
  console.error(err);
  process.exit(1);
});
