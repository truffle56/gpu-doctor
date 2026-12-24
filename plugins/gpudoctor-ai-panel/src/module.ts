import { PanelPlugin } from '@grafana/data';
import { AiPanel } from './components/AiPanel';
import { AiPanelOptions } from './types';

export const plugin = new PanelPlugin<AiPanelOptions>(AiPanel).setPanelOptions((builder) => {
  return builder
    .addNumberInput({
      path: 'retrainEpochs',
      name: 'Live retrain epochs',
      description: 'Number of TensorFlow.js CPU epochs when clicking Retrain live',
      defaultValue: 40,
      settings: { min: 10, max: 150, step: 5 },
    })
    .addNumberInput({
      path: 'learningRate',
      name: 'Learning rate',
      description: 'Adam learning rate for live browser retraining',
      defaultValue: 0.01,
      settings: { min: 0.001, max: 0.1, step: 0.001 },
    })
    .addBooleanSwitch({
      path: 'showPerSensorErrors',
      name: 'Show per-sensor error bars',
      defaultValue: true,
    })
    .addBooleanSwitch({
      path: 'showLossCurve',
      name: 'Show training loss curve',
      defaultValue: true,
    });
});
