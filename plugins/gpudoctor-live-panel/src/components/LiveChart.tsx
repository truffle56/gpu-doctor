import React, { useMemo, useRef, useState } from 'react';
import { css } from '@emotion/css';
import { useTheme2 } from '@grafana/ui';
import { formatTime, formatValue } from '../data';
import { ChartSeries, YAxisMode } from '../types';

export interface LiveChartProps {
  width: number;
  height: number;
  timestamps: readonly number[];
  series: readonly ChartSeries[];
  injected: readonly boolean[];
  yAxisMode: YAxisMode;
  showThresholds: boolean;
  tempWarningC: number;
  tempCriticalC: number;
  lineWidth: number;
  zoomRange: [number, number] | null;
  onZoomChange: (range: [number, number] | null) => void;
}

const PAD = { top: 12, right: 16, bottom: 26, left: 48 };

function clamp(v: number, lo: number, hi: number): number {
  return Math.min(hi, Math.max(lo, v));
}

export const LiveChart: React.FC<LiveChartProps> = ({
  width,
  height,
  timestamps,
  series,
  injected,
  yAxisMode,
  showThresholds,
  tempWarningC,
  tempCriticalC,
  lineWidth,
  zoomRange,
  onZoomChange,
}) => {
  const theme = useTheme2();
  const svgRef = useRef<SVGSVGElement | null>(null);
  const [hoverIdx, setHoverIdx] = useState<number | null>(null);
  const [dragStartX, setDragStartX] = useState<number | null>(null);
  const [dragCurrentX, setDragCurrentX] = useState<number | null>(null);

  const plotW = Math.max(40, width - PAD.left - PAD.right);
  const plotH = Math.max(40, height - PAD.top - PAD.bottom);

  const visibleIndices = useMemo(() => {
    if (!zoomRange) {
      return timestamps.map((_, i) => i);
    }
    const [lo, hi] = zoomRange;
    const idxs: number[] = [];
    for (let i = 0; i < timestamps.length; i++) {
      if (timestamps[i] >= lo && timestamps[i] <= hi) {
        idxs.push(i);
      }
    }
    return idxs.length >= 2 ? idxs : timestamps.map((_, i) => i);
  }, [timestamps, zoomRange]);

  const tMin = timestamps[visibleIndices[0]] ?? 0;
  const tMax = timestamps[visibleIndices[visibleIndices.length - 1]] ?? tMin + 1;
  const tSpan = Math.max(1, tMax - tMin);

  const { yMin, yMax, seriesExtents } = useMemo(() => {
    const extents = new Map<string, [number, number]>();
    let globalMin = Infinity;
    let globalMax = -Infinity;

    for (const s of series) {
      let sMin = Infinity;
      let sMax = -Infinity;
      for (const idx of visibleIndices) {
        const v = s.values[idx];
        if (v !== null && Number.isFinite(v)) {
          if (v < sMin) sMin = v;
          if (v > sMax) sMax = v;
        }
      }
      if (sMin === Infinity) {
        extents.set(s.id, [0, 1]);
      } else {
        extents.set(s.id, [sMin, sMax === sMin ? sMin + 1 : sMax]);
        if (sMin < globalMin) globalMin = sMin;
        if (sMax > globalMax) globalMax = sMax;
      }
    }

    if (yAxisMode === 'normalized') {
      return { yMin: 0, yMax: 100, seriesExtents: extents };
    }
    if (showThresholds) {
      globalMin = Math.min(globalMin, tempWarningC);
      globalMax = Math.max(globalMax, tempCriticalC);
    }
    if (!Number.isFinite(globalMin) || !Number.isFinite(globalMax)) {
      return { yMin: 0, yMax: 100, seriesExtents: extents };
    }
    const pad = Math.max(2, (globalMax - globalMin) * 0.08);
    return { yMin: Math.floor(globalMin - pad), yMax: Math.ceil(globalMax + pad), seriesExtents: extents };
  }, [series, visibleIndices, yAxisMode, showThresholds, tempWarningC, tempCriticalC]);

  const ySpan = Math.max(1e-6, yMax - yMin);
  const xForTime = (t: number): number => PAD.left + ((t - tMin) / tSpan) * plotW;
  const yForValue = (s: ChartSeries, v: number): number => {
    if (yAxisMode === 'normalized') {
      const [lo, hi] = seriesExtents.get(s.id) ?? [0, 1];
      const pct = ((v - lo) / (hi - lo)) * 100;
      return PAD.top + plotH - (pct / 100) * plotH;
    }
    return PAD.top + plotH - ((v - yMin) / ySpan) * plotH;
  };
  const yForRaw = (v: number): number => PAD.top + plotH - ((v - yMin) / ySpan) * plotH;

  const clientToPlotX = (clientX: number): number => {
    const rect = svgRef.current?.getBoundingClientRect();
    if (!rect) return PAD.left;
    return clamp(clientX - rect.left, PAD.left, PAD.left + plotW);
  };

  const nearestIndex = (plotX: number): number | null => {
    if (visibleIndices.length === 0) return null;
    const targetTime = tMin + ((plotX - PAD.left) / plotW) * tSpan;
    let best = visibleIndices[0];
    let bestDist = Math.abs(timestamps[best] - targetTime);
    for (const idx of visibleIndices) {
      const dist = Math.abs(timestamps[idx] - targetTime);
      if (dist < bestDist) {
        best = idx;
        bestDist = dist;
      }
    }
    return best;
  };

  const handleMouseMove = (e: React.MouseEvent<SVGSVGElement>): void => {
    const x = clientToPlotX(e.clientX);
    if (dragStartX !== null) {
      setDragCurrentX(x);
    }
    setHoverIdx(nearestIndex(x));
  };

  const handleMouseDown = (e: React.MouseEvent<SVGSVGElement>): void => {
    e.preventDefault();
    const x = clientToPlotX(e.clientX);
    setDragStartX(x);
    setDragCurrentX(x);
  };

  const handleMouseUp = (): void => {
    if (dragStartX !== null && dragCurrentX !== null && Math.abs(dragCurrentX - dragStartX) >= 8) {
      const x1 = Math.min(dragStartX, dragCurrentX);
      const x2 = Math.max(dragStartX, dragCurrentX);
      const t1 = tMin + ((x1 - PAD.left) / plotW) * tSpan;
      const t2 = tMin + ((x2 - PAD.left) / plotW) * tSpan;
      if (t2 > t1) {
        onZoomChange([t1, t2]);
      }
    }
    setDragStartX(null);
    setDragCurrentX(null);
  };

  const faultBands = useMemo(() => {
    const bands: Array<[number, number]> = [];
    let start: number | null = null;
    for (const idx of visibleIndices) {
      if (injected[idx] && start === null) {
        start = timestamps[idx];
      } else if (!injected[idx] && start !== null) {
        bands.push([start, timestamps[idx]]);
        start = null;
      }
    }
    if (start !== null && visibleIndices.length > 0) {
      bands.push([start, timestamps[visibleIndices[visibleIndices.length - 1]]]);
    }
    return bands;
  }, [visibleIndices, injected, timestamps]);

  const yTicks = [0, 0.25, 0.5, 0.75, 1].map((f) => yMin + f * (yMax - yMin));
  const xTickCount = Math.min(5, Math.max(2, Math.floor(plotW / 110)));
  const xTicks = Array.from({ length: xTickCount }, (_, i) => tMin + (i / (xTickCount - 1)) * tSpan);

  const hoverX = hoverIdx !== null ? xForTime(timestamps[hoverIdx]) : null;
  const tooltipLeft = hoverX !== null ? (hoverX > width * 0.62 ? hoverX - 188 : hoverX + 12) : 0;

  const wrapperClass = css`
    position: relative;
    width: ${width}px;
    height: ${height}px;
    user-select: none;
  `;

  const tooltipClass = css`
    position: absolute;
    top: ${PAD.top + 4}px;
    left: ${clamp(tooltipLeft, 6, Math.max(6, width - 190))}px;
    width: 178px;
    padding: 6px 8px;
    border-radius: 4px;
    background: ${theme.colors.background.secondary};
    border: 1px solid ${theme.colors.border.medium};
    box-shadow: ${theme.shadows.z2};
    font-size: 11px;
    pointer-events: none;
    z-index: 10;
  `;

  return (
    <div className={wrapperClass} data-testid="live-chart-container">
      <svg
        ref={svgRef}
        width={width}
        height={height}
        style={{ cursor: 'crosshair', display: 'block' }}
        onMouseMove={handleMouseMove}
        onMouseDown={handleMouseDown}
        onMouseUp={handleMouseUp}
        onMouseLeave={() => {
          setHoverIdx(null);
          setDragStartX(null);
          setDragCurrentX(null);
        }}
        onDoubleClick={() => onZoomChange(null)}
        data-testid="live-chart-svg"
      >
        {/* Grid lines & Y labels */}
        {yTicks.map((val, i) => {
          const y = yForRaw(val);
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
              <text
                x={PAD.left - 6}
                y={y + 3}
                textAnchor="end"
                fontSize={10}
                fill={theme.colors.text.secondary}
              >
                {yAxisMode === 'normalized' ? `${Math.round(val)}%` : Math.round(val)}
              </text>
            </g>
          );
        })}

        {/* X axis labels */}
        {xTicks.map((t, i) => (
          <text
            key={i}
            x={xForTime(t)}
            y={PAD.top + plotH + 16}
            textAnchor={i === 0 ? 'start' : i === xTicks.length - 1 ? 'end' : 'middle'}
            fontSize={10}
            fill={theme.colors.text.secondary}
          >
            {formatTime(t)}
          </text>
        ))}

        {/* Synthetic fault shading */}
        {faultBands.map(([t1, t2], i) => {
          const x1 = xForTime(t1);
          const x2 = Math.max(x1 + 2, xForTime(t2));
          return (
            <rect
              key={i}
              x={x1}
              y={PAD.top}
              width={x2 - x1}
              height={plotH}
              fill="rgba(239, 68, 68, 0.12)"
            />
          );
        })}

        {/* Threshold lines (raw mode) */}
        {showThresholds && yAxisMode === 'raw' && (
          <g data-testid="threshold-lines">
            {[
              { val: tempWarningC, color: '#F59E0B', label: `Warn ${tempWarningC}°C` },
              { val: tempCriticalC, color: '#EF4444', label: `Crit ${tempCriticalC}°C` },
            ].map((th) => {
              const y = yForRaw(th.val);
              if (y < PAD.top || y > PAD.top + plotH) {
                return null;
              }
              return (
                <g key={th.label}>
                  <line
                    x1={PAD.left}
                    x2={PAD.left + plotW}
                    y1={y}
                    y2={y}
                    stroke={th.color}
                    strokeWidth={1.25}
                    strokeDasharray="5 4"
                  />
                  <text x={PAD.left + plotW - 4} y={y - 3} textAnchor="end" fontSize={10} fill={th.color}>
                    {th.label}
                  </text>
                </g>
              );
            })}
          </g>
        )}

        {/* Series polylines */}
        {series.map((s) => {
          const segments: string[] = [];
          let current: string[] = [];
          for (const idx of visibleIndices) {
            const v = s.values[idx];
            if (v === null) {
              if (current.length > 0) {
                segments.push(current.join(' '));
                current = [];
              }
            } else {
              current.push(`${xForTime(timestamps[idx]).toFixed(1)},${yForValue(s, v).toFixed(1)}`);
            }
          }
          if (current.length > 0) {
            segments.push(current.join(' '));
          }
          return (
            <g key={s.id} data-testid={`series-${s.id}`}>
              {segments.map((pts, i) => (
                <polyline
                  key={i}
                  fill="none"
                  stroke={s.color}
                  strokeWidth={Math.max(1, lineWidth)}
                  strokeLinejoin="round"
                  strokeLinecap="round"
                  points={pts}
                />
              ))}
            </g>
          );
        })}

        {/* Drag zoom selection */}
        {dragStartX !== null && dragCurrentX !== null && Math.abs(dragCurrentX - dragStartX) > 2 && (
          <rect
            x={Math.min(dragStartX, dragCurrentX)}
            y={PAD.top}
            width={Math.abs(dragCurrentX - dragStartX)}
            height={plotH}
            fill="rgba(56, 189, 248, 0.18)"
            stroke="#38BDF8"
            strokeWidth={1}
          />
        )}

        {/* Hover crosshair & dots */}
        {hoverIdx !== null && hoverX !== null && (
          <g>
            <line
              x1={hoverX}
              x2={hoverX}
              y1={PAD.top}
              y2={PAD.top + plotH}
              stroke={theme.colors.text.secondary}
              strokeDasharray="3 3"
            />
            {series.map((s) => {
              const v = s.values[hoverIdx];
              if (v === null) return null;
              return (
                <circle
                  key={s.id}
                  cx={hoverX}
                  cy={yForValue(s, v)}
                  r={3.5}
                  fill={s.color}
                  stroke={theme.colors.background.primary}
                  strokeWidth={1.5}
                />
              );
            })}
          </g>
        )}
      </svg>

      {/* Hover tooltip */}
      {hoverIdx !== null && (
        <div className={tooltipClass} data-testid="live-chart-tooltip">
          <div style={{ fontWeight: 600, marginBottom: 4 }}>{formatTime(timestamps[hoverIdx])}</div>
          {series.map((s) => (
            <div key={s.id} style={{ display: 'flex', justifyContent: 'space-between', gap: 6, marginBottom: 2 }}>
              <span style={{ display: 'flex', alignItems: 'center', gap: 5, overflow: 'hidden', textOverflow: 'ellipsis' }}>
                <span style={{ width: 8, height: 8, borderRadius: '50%', background: s.color, flexShrink: 0 }} />
                <span>{s.label}</span>
              </span>
              <strong>{formatValue(s.values[hoverIdx], s.unit)}</strong>
            </div>
          ))}
          {injected[hoverIdx] && (
            <div style={{ marginTop: 4, color: '#EF4444', fontWeight: 600 }}>Synthetic fault active</div>
          )}
        </div>
      )}
    </div>
  );
};
