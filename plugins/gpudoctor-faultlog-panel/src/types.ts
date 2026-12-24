import { DetectorId } from './shared';

export type DetectorFilter = 'all' | DetectorId;

export interface FaultLogOptions {
  detectorFilter: DetectorFilter;
  minEpisodeSamples: number;
  maxRows: number;
}

export interface FaultEvent {
  id: string;
  kind: 'injected' | 'detected';
  source: string;
  color: string;
  startTime: number;
  endTime: number;
  durationSec: number;
  sampleCount: number;
  peakScore: number | null;
}

export interface Swimlane {
  key: string;
  label: string;
  color: string;
  events: FaultEvent[];
}
