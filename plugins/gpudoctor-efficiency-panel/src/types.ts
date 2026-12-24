export type ColorByMode = 'temperature' | 'fault';

export interface EfficiencyOptions {
  showTrendLine: boolean;
  colorBy: ColorByMode;
  pointRadius: number;
}

export interface EfficiencyPoint {
  util: number;
  power: number;
  temp: number | null;
  injected: boolean;
}

export interface LinearFit {
  slope: number;
  intercept: number;
  r2: number;
}

export interface EfficiencyStats {
  points: EfficiencyPoint[];
  fit: LinearFit | null;
  avgIdlePowerW: number | null;
  avgWattsPerPct: number | null;
}
