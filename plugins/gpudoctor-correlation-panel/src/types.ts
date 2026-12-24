export interface CorrelationOptions {
  includeSlope: boolean;
  showValues: boolean;
  highlightThreshold: number;
}

export interface CorrelationMatrix {
  labels: string[];
  shortLabels: string[];
  matrix: number[][];
  sampleCount: number;
  strongestPairs: Array<{ a: string; b: string; r: number }>;
}
