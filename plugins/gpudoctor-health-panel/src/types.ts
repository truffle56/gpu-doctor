export type DisplayMode = 'full' | 'compact';

export interface HealthPanelOptions {
  displayMode: DisplayMode;
  tempWarningC: number;
  tempCriticalC: number;
  powerWarningW: number;
  showFormula: boolean;
}

export interface ThrottleFlag {
  bit: number;
  hex: string;
  label: string;
  severity: 'info' | 'warning';
}

export interface SensorStats {
  id: string;
  label: string;
  unit: string;
  current: number | null;
  min: number | null;
  mean: number | null;
  max: number | null;
  count: number;
  recent: number[];
}

export interface HealthBreakdown {
  tempPenalty: number;
  powerPenalty: number;
  throttlePenalty: number;
}

export interface HealthAssessment {
  score: number;
  status: 'Healthy' | 'Watch' | 'Critical';
  color: string;
  breakdown: HealthBreakdown;
}

export interface HealthSnapshot {
  sensors: SensorStats[];
  throttleMask: number | null;
  hasData: boolean;
}
