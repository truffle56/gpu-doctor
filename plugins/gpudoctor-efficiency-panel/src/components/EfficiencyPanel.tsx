import React, { useMemo, useState } from 'react';
import { css } from '@emotion/css';
import { PanelProps } from '@grafana/data';
import { useTheme2 } from '@grafana/ui';
import { extractEfficiencyStats, tempColor } from '../efficiency';
import { NAME_LINE } from '../shared';
import { EfficiencyOptions } from '../types';

const PAD = { top: 12, right: 14, bottom: 28, left: 46 };

export const EfficiencyPanel: React.FC<PanelProps<EfficiencyOptions>> = ({ data, options, width, height }) => {
  const theme = useTheme2();
  const [hoveredIdx, setHoveredIdx] = useState<number | null>(null);

  const stats = useMemo(() => extractEfficiencyStats(data.series), [data.series]);
  const errorMessage =
    data.error?.message ?? data.errors?.map((e) => e.message).filter(Boolean).join('; ') ?? null;

  const containerClass = css`
    width: ${width}px;
    height: ${height}px;
    display: flex;
    flex-direction: column;
    gap: 6px;
    padding: 10px 12px;
    background: ${theme.colors.background.primary};
    color: ${theme.colors.text.primary};
    box-sizing: border-box;
    overflow: hidden;
  `;

  const centerClass = css`
    flex: 1;
    display: flex;
    flex-direction: column;
    align-items: center;
    justify-content: center;
    color: ${theme.colors.text.secondary};
    font-size: 13px;
    text-align: center;
  `;

  const svgW = Math.max(160, width - 24);
  const svgH = Math.max(90, height - 102);
  const plotW = Math.max(40, svgW - PAD.left - PAD.right);
  const plotH = Math.max(40, svgH - PAD.top - PAD.bottom);

  const maxPower = Math.max(180, ...stats.points.map((p) => p.power)) * 1.05;
  const xFor = (util: number): number => PAD.left + (Math.min(100, Math.max(0, util)) / 100) * plotW;
  const yFor = (power: number): number => PAD.top + plotH - (Math.min(maxPower, Math.max(0, power)) / maxPower) * plotH;

  const hovered = hoveredIdx !== null ? stats.points[hoveredIdx] ?? null : null;
  const radius = Math.max(2, Math.min(6, options.pointRadius ?? 3.5));

  return (
    <div className={containerClass} data-testid="gpudoctor-efficiency-panel">
      <div style={{ display: 'flex', flexWrap: 'wrap', justifyContent: 'space-between', gap: 6, fontSize: 12 }}>
        <strong>Power vs. Utilisation Efficiency</strong>
        <span style={{ fontSize: 11, color: theme.colors.text.secondary }} data-testid="efficiency-summary">
          {stats.fit
            ? `${stats.fit.slope.toFixed(2)} W/% · idle ${stats.fit.intercept.toFixed(1)} W · R²=${stats.fit.r2.toFixed(2)}`
            : `${stats.points.length} points`}
        </span>
      </div>

      {errorMessage ? (
        <div className={centerClass} role="alert" data-testid="efficiency-error">
          <strong style={{ color: '#EF4444', marginBottom: 4 }}>Telemetry error</strong>
          <span>{errorMessage}</span>
        </div>
      ) : stats.points.length === 0 ? (
        <div className={centerClass} data-testid="efficiency-empty">
          <span>Waiting for Power (W) and Utilisation (%) samples…</span>
        </div>
      ) : (
        <div style={{ position: 'relative', flex: 1 }}>
          <svg width={svgW} height={svgH} style={{ display: 'block' }} data-testid="efficiency-scatter">
            {/* Y gridlines */}
            {[0, 0.25, 0.5, 0.75, 1].map((f, i) => {
              const val = f * maxPower;
              const y = yFor(val);
              return (
                <g key={i}>
                  <line
                    x1={PAD.left}
                    x2={PAD.left + plotW}
                    y1={y}
                    y2={y}
                    stroke={theme.colors.border.weak}
                    strokeDasharray="2 3"
                  />
                  <text x={PAD.left - 6} y={y + 3} textAnchor="end" fontSize={10} fill={theme.colors.text.secondary}>
                    {Math.round(val)}W
                  </text>
                </g>
              );
            })}

            {/* X ticks */}
            {[0, 25, 50, 75, 100].map((u) => (
              <text
                key={u}
                x={xFor(u)}
                y={PAD.top + plotH + 16}
                textAnchor="middle"
                fontSize={10}
                fill={theme.colors.text.secondary}
              >
                {u}%
              </text>
            ))}

            {/* OLS trend line */}
            {options.showTrendLine !== false && stats.fit && (
              <line
                x1={xFor(0)}
                y1={yFor(stats.fit.intercept)}
                x2={xFor(100)}
                y2={yFor(stats.fit.intercept + stats.fit.slope * 100)}
                stroke="#F59E0B"
                strokeWidth={1.75}
                strokeDasharray="5 4"
                data-testid="efficiency-trendline"
              />
            )}

            {/* Scatter dots */}
            {stats.points.map((p, idx) => {
              const fill =
                options.colorBy === 'fault'
                  ? p.injected
                    ? '#EF4444'
                    : '#38BDF8'
                  : tempColor(p.temp);
              return (
                <circle
                  key={idx}
                  cx={xFor(p.util)}
                  cy={yFor(p.power)}
                  r={hoveredIdx === idx ? radius + 2 : radius}
                  fill={fill}
                  fillOpacity={0.78}
                  stroke={p.injected ? '#EF4444' : 'none'}
                  strokeWidth={p.injected ? 1.5 : 0}
                  onMouseEnter={() => setHoveredIdx(idx)}
                  onMouseLeave={() => setHoveredIdx(null)}
                />
              );
            })}
          </svg>

          {hovered && (
            <div
              data-testid="efficiency-tooltip"
              style={{
                position: 'absolute',
                top: 8,
                right: 12,
                padding: '5px 8px',
                borderRadius: 4,
                fontSize: 11,
                background: theme.colors.background.secondary,
                border: `1px solid ${theme.colors.border.medium}`,
                pointerEvents: 'none',
              }}
            >
              <div>
                Util: <strong>{hovered.util.toFixed(1)}%</strong> · Power: <strong>{hovered.power.toFixed(1)} W</strong>
              </div>
              {hovered.temp !== null && <div>Temp: {hovered.temp.toFixed(1)} °C</div>}
              {hovered.injected && <div style={{ color: '#EF4444' }}>Synthetic fault active</div>}
            </div>
          )}
        </div>
      )}

      <div
        style={{
          marginTop: 'auto',
          paddingTop: 2,
          flexShrink: 0,
          fontSize: 11,
          color: theme.colors.text.secondary,
          display: 'flex',
          flexWrap: 'wrap',
          justifyContent: 'space-between',
          gap: 6,
        }}
      >
        <span>{NAME_LINE}</span>
        {stats.avgWattsPerPct !== null && (
          <span>
            Active avg: {stats.avgWattsPerPct.toFixed(2)} W/%
            {stats.avgIdlePowerW !== null ? ` · Idle avg: ${stats.avgIdlePowerW.toFixed(1)} W` : ''}
          </span>
        )}
      </div>
    </div>
  );
};
