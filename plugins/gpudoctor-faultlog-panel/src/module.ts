import { PanelPlugin } from '@grafana/data';
import { FaultLogPanel } from './components/FaultLogPanel';
import { FaultLogOptions } from './types';

export const plugin = new PanelPlugin<FaultLogOptions>(FaultLogPanel).setPanelOptions((builder) => {
  return builder
    .addSelect({
      path: 'detectorFilter',
      name: 'Detector filter',
      defaultValue: 'all',
      settings: {
        options: [
          { value: 'all', label: 'All detectors' },
          { value: 'mahalanobis', label: 'Mahalanobis distance' },
          { value: 'autoencoder', label: 'Autoencoder (6-8-3-8-6)' },
          { value: 'rolling_zscore', label: 'Rolling z-score' },
          { value: 'static_limits', label: 'Static limits' },
        ],
      },
    })
    .addNumberInput({
      path: 'minEpisodeSamples',
      name: 'Min episode length (samples)',
      description: 'Ignore single-sample blips shorter than this count',
      defaultValue: 1,
      settings: { min: 1, max: 30, step: 1 },
    })
    .addNumberInput({
      path: 'maxRows',
      name: 'Max log rows',
      defaultValue: 25,
      settings: { min: 5, max: 100, step: 5 },
    });
});
