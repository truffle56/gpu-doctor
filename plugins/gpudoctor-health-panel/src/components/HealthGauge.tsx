import React from 'react';
import { useTheme2 } from '@grafana/ui';
import { HealthAssessment } from '../types';

export interface HealthGaugeProps {
  assessment: HealthAssessment;
  compact: boolean;
}

export const HealthGauge: React.FC<HealthGaugeProps> = ({ assessment, compact }) => {
  const theme = useTheme2();
  const radius = compact ? 38 : 52;
  const stroke = compact ? 8 : 10;
  const svgW = (radius + stroke) * 2;
  const svgH = radius + stroke + 18;
  const cx = svgW / 2;
  const cy = radius + stroke;
  const arcLen = Math.PI * radius;
  const dashOffset = arcLen * (1 - assessment.score / 100);

  return (
    <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center' }} data-testid="health-gauge">
      <svg width={svgW} height={svgH} viewBox={`0 0 ${svgW} ${svgH}`} aria-label={`Health score ${assessment.score}`}>
        <path
          d={`M ${cx - radius} ${cy} A ${radius} ${radius} 0 0 1 ${cx + radius} ${cy}`}
          fill="none"
          stroke={theme.colors.border.medium}
          strokeWidth={stroke}
          strokeLinecap="round"
        />
        <path
          d={`M ${cx - radius} ${cy} A ${radius} ${radius} 0 0 1 ${cx + radius} ${cy}`}
          fill="none"
          stroke={assessment.color}
          strokeWidth={stroke}
          strokeLinecap="round"
          strokeDasharray={arcLen}
          strokeDashoffset={dashOffset}
        />
        <text
          x={cx}
          y={cy - (compact ? 6 : 10)}
          textAnchor="middle"
          fontSize={compact ? 18 : 24}
          fontWeight={700}
          fill={theme.colors.text.primary}
        >
          {assessment.score}
        </text>
        <text x={cx} y={cy + 12} textAnchor="middle" fontSize={11} fontWeight={600} fill={assessment.color}>
          {assessment.status}
        </text>
      </svg>
    </div>
  );
};
