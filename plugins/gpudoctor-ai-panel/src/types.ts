import { DenseLayerWeights, Normalizer } from './shared';

export interface AiPanelOptions {
  retrainEpochs: number;
  learningRate: number;
  showLossCurve: boolean;
  showPerSensorErrors: boolean;
}

export interface ActiveAutoencoder {
  source: 'pretrained' | 'retrained';
  normalizer: Normalizer;
  layers: DenseLayerWeights[];
  calibratedThreshold: number;
  lossHistory: number[];
}
