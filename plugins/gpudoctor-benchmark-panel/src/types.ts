export type BenchmarkViewMode = 'all' | 'overall';

export interface BenchmarkPanelOptions {
  viewMode: BenchmarkViewMode;
  faultIntensity: number;
  onsetCount: number;
  seed: number;
}
