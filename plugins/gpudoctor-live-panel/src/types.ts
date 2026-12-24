export type YAxisMode = 'raw' | 'normalized';

export interface LivePanelOptions {
  subtitle: string;
  yAxisMode: YAxisMode;
  showThresholds: boolean;
  tempWarningC: number;
  tempCriticalC: number;
  showLegend: boolean;
  lineWidth: number;
}

export interface ChartSeries {
  id: string;
  label: string;
  unit: string;
  color: string;
  values: Array<number | null>;
}

export interface ExtractedChartData {
  timestamps: number[];
  series: ChartSeries[];
  injected: boolean[];
}
