import { TelemetrySample } from '../shared';

export type SampleListener = (sample: TelemetrySample) => void;

export interface SampleSource {
  readonly mode: 'replay' | 'live';
  readonly name: string;
  start(listener: SampleListener): void;
  stop(): void;
  /** Rows the source could not parse while running. */
  badRows(): number;
}
