import React, { useMemo, useState } from 'react';
import { css } from '@emotion/css';
import { PanelProps } from '@grafana/data';
import { useTheme2 } from '@grafana/ui';
import { computeCorrelationMatrix, correlationColor, framesToSamples } from '../correlation';
import { NAME_LINE } from '../shared';
import { CorrelationOptions } from '../types';

export const CorrelationPanel: React.FC<PanelProps<CorrelationOptions>> = ({ data, options, width, height }) => {
  const theme = useTheme2();
  const [selected, setSelected] = useState<[number, number] | null>(null);

  const samples = useMemo(() => framesToSamples(data.series), [data.series]);
  const corr = useMemo(
    () => computeCorrelationMatrix(samples, options.includeSlope ?? true),
    [samples, options.includeSlope]
  );

  const errorMessage =
    data.error?.message ?? data.errors?.map((e) => e.message).filter(Boolean).join('; ') ?? null;

  const containerClass = css`
    width: ${width}px;
    height: ${height}px;
    display: flex;
    flex-direction: column;
    gap: 8px;
    padding: 10px 12px;
    background: ${theme.colors.background.primary};
    color: ${theme.colors.text.primary};
    box-sizing: border-box;
    overflow: auto;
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

  const hiThr = options.highlightThreshold ?? 0.7;
  const dim = corr.shortLabels.length;
  const cellSize = Math.max(28, Math.min(52, Math.floor((Math.min(width - 90, height - 130)) / Math.max(1, dim))));

  return (
    <div className={containerClass} data-testid="gpudoctor-correlation-panel">
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', fontSize: 12 }}>
        <strong>Sensor Correlation Heatmap (Pearson r)</strong>
        <span style={{ color: theme.colors.text.secondary }}>{corr.sampleCount} samples</span>
      </div>

      {errorMessage ? (
        <div className={centerClass} role="alert" data-testid="correlation-error">
          <strong style={{ color: '#EF4444', marginBottom: 4 }}>Telemetry error</strong>
          <span>{errorMessage}</span>
        </div>
      ) : corr.matrix.length === 0 ? (
        <div className={centerClass} data-testid="correlation-empty">
          <span>Waiting for at least 3 telemetry samples…</span>
        </div>
      ) : (
        <>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 14, alignItems: 'flex-start' }}>
            <div style={{ overflow: 'auto' }}>
              <table
                data-testid="correlation-heatmap"
                style={{ borderCollapse: 'separate', borderSpacing: 2, fontSize: 10 }}
              >
                <thead>
                  <tr>
                    <th />
                    {corr.shortLabels.map((lbl) => (
                      <th key={lbl} style={{ textAlign: 'center', color: theme.colors.text.secondary, fontWeight: 600 }}>
                        {lbl}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {corr.matrix.map((row, i) => (
                    <tr key={corr.shortLabels[i]}>
                      <th style={{ textAlign: 'right', paddingRight: 6, color: theme.colors.text.secondary, fontWeight: 600 }}>
                        {corr.shortLabels[i]}
                      </th>
                      {row.map((r, j) => {
                        const isStrong = i !== j && Math.abs(r) >= hiThr;
                        const isSel = selected?.[0] === i && selected?.[1] === j;
                        return (
                          <td key={j} style={{ padding: 0 }}>
                            <button
                              type="button"
                              onClick={() => setSelected([i, j])}
                              data-testid={`corr-cell-${i}-${j}`}
                              title={`${corr.labels[i]} vs ${corr.labels[j]}: r = ${r.toFixed(3)}`}
                              style={{
                                width: cellSize,
                                height: cellSize,
                                background: correlationColor(r),
                                color: theme.colors.text.primary,
                                border: isSel
                                  ? '2px solid #F59E0B'
                                  : isStrong
                                    ? `1px solid ${theme.colors.text.primary}`
                                    : `1px solid ${theme.colors.border.weak}`,
                                borderRadius: 3,
                                fontSize: cellSize < 34 ? 9 : 10,
                                fontWeight: isStrong ? 700 : 400,
                                cursor: 'pointer',
                                padding: 0,
                              }}
                            >
                              {options.showValues !== false ? r.toFixed(2) : ''}
                            </button>
                          </td>
                        );
                      })}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            <div style={{ flex: 1, minWidth: 160, display: 'flex', flexDirection: 'column', gap: 6, fontSize: 11 }}>
              <div style={{ fontWeight: 600, color: theme.colors.text.secondary }}>Strongest sensor pairs</div>
              {corr.strongestPairs.map((p) => (
                <div
                  key={`${p.a}-${p.b}`}
                  style={{
                    display: 'flex',
                    justifyContent: 'space-between',
                    padding: '4px 8px',
                    borderRadius: 4,
                    background: theme.colors.background.secondary,
                    border: `1px solid ${theme.colors.border.weak}`,
                  }}
                >
                  <span>
                    {p.a} ↔ {p.b}
                  </span>
                  <strong>{p.r >= 0 ? `+${p.r.toFixed(2)}` : p.r.toFixed(2)}</strong>
                </div>
              ))}
              {selected && (
                <div
                  data-testid="corr-selection"
                  style={{
                    padding: '6px 8px',
                    borderRadius: 4,
                    background: theme.colors.background.secondary,
                    border: '1px solid #F59E0B',
                  }}
                >
                  <strong>
                    {corr.labels[selected[0]]} vs {corr.labels[selected[1]]}
                  </strong>
                  <div>r = {corr.matrix[selected[0]][selected[1]].toFixed(3)}</div>
                </div>
              )}
            </div>
          </div>
        </>
      )}

      <div style={{ marginTop: 'auto', paddingTop: 2, fontSize: 11, color: theme.colors.text.secondary }}>
        {NAME_LINE}
      </div>
    </div>
  );
};
