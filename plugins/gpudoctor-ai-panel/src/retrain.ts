import * as tf from '@tensorflow/tfjs';
import {
  CALIBRATION_PERCENTILE,
  DenseLayerWeights,
  extractFeatures,
  fitNormalizer,
  mulberry32,
  normalizeMatrix,
  percentile,
  scoreAutoencoder,
  TelemetrySample,
} from './shared';
import { ActiveAutoencoder } from './types';

function glorot(inDim: number, outDim: number, rng: () => number): number[][] {
  const limit = Math.sqrt(6 / (inDim + outDim));
  return Array.from({ length: inDim }, () =>
    Array.from({ length: outDim }, () => (rng() * 2 - 1) * limit)
  );
}

/**
 * Trains a fresh 6-8-3-8-6 autoencoder in the browser using TensorFlow.js (CPU backend).
 * Fits normalizer and weights on 80% of the buffered samples and calibrates the 99th-percentile
 * threshold on the remaining 20% held-out slice.
 */
export async function retrainAutoencoderInBrowser(
  samples: readonly TelemetrySample[],
  opts: { epochs: number; learningRate: number; seed?: number },
  onEpoch?: (epoch: number, loss: number) => void
): Promise<ActiveAutoencoder> {
  if (samples.length < 25) {
    throw new Error('Need at least 25 telemetry samples before live retraining.');
  }

  await tf.setBackend('cpu');
  await tf.ready();

  const { rows } = extractFeatures(samples);
  const splitIdx = Math.max(15, Math.floor(rows.length * 0.8));
  const trainRaw = rows.slice(0, splitIdx);
  const calRaw = rows.slice(splitIdx);

  const normalizer = fitNormalizer(trainRaw);
  const trainNorm = normalizeMatrix(trainRaw, normalizer);
  const calNorm = normalizeMatrix(calRaw.length > 0 ? calRaw : trainRaw, normalizer);

  const rng = mulberry32(opts.seed ?? 2026);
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
    model.layers[i].setWeights([tf.tensor2d(glorot(s.inDim, s.outDim, rng)), tf.tensor1d(new Array<number>(s.outDim).fill(0))]);
  }

  model.compile({
    optimizer: tf.train.adam(opts.learningRate),
    loss: 'meanSquaredError',
  });

  const xs = tf.tensor2d(trainNorm);
  const lossHistory: number[] = [];
  const totalEpochs = Math.max(5, Math.min(200, Math.floor(opts.epochs)));

  try {
    await model.fit(xs, xs, {
      epochs: totalEpochs,
      batchSize: Math.min(32, trainNorm.length),
      shuffle: true,
      verbose: 0,
      callbacks: {
        onEpochEnd: async (epoch, logs) => {
          const loss = Number(logs?.loss ?? 0);
          lossHistory.push(loss);
          onEpoch?.(epoch + 1, loss);
          await tf.nextFrame();
        },
      },
    });

    const layers: DenseLayerWeights[] = [];
    for (let i = 0; i < specs.length; i++) {
      const [kTensor, bTensor] = model.layers[i].getWeights();
      const kernel = (await kTensor.array()) as number[][];
      const bias = (await bTensor.array()) as number[];
      layers.push({ kernel, bias, activation: specs[i].activation });
    }

    const calScores = scoreAutoencoder(calNorm, layers).scores;
    const calibratedThreshold = percentile(calScores, CALIBRATION_PERCENTILE);

    return {
      source: 'retrained',
      normalizer,
      layers,
      calibratedThreshold,
      lossHistory,
    };
  } finally {
    xs.dispose();
    model.dispose();
  }
}
