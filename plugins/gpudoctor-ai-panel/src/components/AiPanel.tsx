import React, { useMemo, useState } from 'react';
import { css } from '@emotion/css';
import { PanelProps } from '@grafana/data';
import { useTheme2 } from '@grafana/ui';
import { framesToSamples } from '../frames';
import { retrainAutoencoderInBrowser } from '../retrain';
import {
  extractFeatures,
  FEATURE_KEYS,
  FEATURE_LABELS,
  NAME_LINE,
  normalizeMatrix,
  PRETRAINED_BUNDLE,
  scoreAutoencoder,
} from '../shared';
import { ActiveAutoencoder, AiPanelOptions } from '../types';

const PRETRAINED_MODEL: ActiveAutoencoder = {
  source: 'pretrained',
  normalizer: PRETRAINED_BUNDLE.normalizer,
  layers: PRETRAINED_BUNDLE.autoencoder.layers,
  calibratedThreshold: PRETRAINED_BUNDLE.autoencoder.threshold,
  lossHistory: PRETRAINED_BUNDLE.autoencoder.lossHistory,
};

const ScoreTimeline: React.FC<{
  width: number;
  height: number;
  scores: readonly number[];
  threshold: number;
  borderColor: string;
  textColor: string;
}> = ({ width, height, scores, threshold, borderColor, textColor }) => {
  const padL = 36;
  const padR = 8;
  const padT = 8;
  const padB = 14;
  const plotW = Math.max(40, width - padL - padR);
  const plotH = Math.max(30, height - padT - padB);
  const yMax = Math.max(threshold * 1.4, ...scores, 0.05);
  const xFor = (i: number) => padL + (scores.length > 1 ? (i / (scores.length - 1)) * plotW : plotW / 2);
  const yFor = (v: number) => padT + plotH - (Math.min(v, yMax) / yMax) * plotH;
  const pts = scores.map((v, i) => `${xFor(i).toFixed(1)},${yFor(v).toFixed(1)}`).join(' ');
  const thY = yFor(threshold);

  return (
    <svg width={width} height={height} style={{ display: 'block', flexShrink: 0 }} data-testid="ai-score-chart">
      <line x1={padL} x2={padL + plotW} y1={padT} y2={padT} stroke={borderColor} strokeDasharray="2 3" />
      <line x1={padL} x2={padL + plotW} y1={padT + plotH} y2={padT + plotH} stroke={borderColor} />
      <text x={padL - 4} y={padT + 8} textAnchor="end" fontSize={9} fill={textColor}>
        {yMax.toFixed(2)}
      </text>
      <text x={padL - 4} y={padT + plotH} textAnchor="end" fontSize={9} fill={textColor}>
        0
      </text>
      <line x1={padL} x2={padL + plotW} y1={thY} y2={thY} stroke="#F59E0B" strokeWidth={1.3} strokeDasharray="4 3" />
      <text x={padL + plotW - 2} y={Math.max(padT + 9, thY - 3)} textAnchor="end" fontSize={9} fill="#F59E0B">
        thr {threshold.toFixed(3)}
      </text>
      {scores.length > 1 && (
        <polyline fill="none" stroke="#A78BFA" strokeWidth={1.8} strokeLinejoin="round" points={pts} />
      )}
      {scores.map((s, i) =>
        s > threshold ? <circle key={i} cx={xFor(i)} cy={yFor(s)} r={2.2} fill="#EF4444" /> : null
      )}
    </svg>
  );
};

const LossCurve: React.FC<{
  width: number;
  height: number;
  lossHistory: readonly number[];
  borderColor: string;
  textColor: string;
}> = ({ width, height, lossHistory, borderColor, textColor }) => {
  if (lossHistory.length < 2) {
    return null;
  }
  const padL = 36;
  const padR = 8;
  const padT = 8;
  const padB = 14;
  const plotW = Math.max(40, width - padL - padR);
  const plotH = Math.max(24, height - padT - padB);
  const maxL = Math.max(...lossHistory, 1e-4);
  const pts = lossHistory
    .map(
      (l, i) =>
        `${(padL + (i / (lossHistory.length - 1)) * plotW).toFixed(1)},${(padT + plotH - (l / maxL) * plotH).toFixed(1)}`
    )
    .join(' ');
  const last = lossHistory[lossHistory.length - 1];

  return (
    <svg width={width} height={height} style={{ display: 'block', flexShrink: 0 }} data-testid="ai-loss-curve">
      <line x1={padL} x2={padL + plotW} y1={padT + plotH} y2={padT + plotH} stroke={borderColor} />
      <text x={padL - 4} y={padT + 8} textAnchor="end" fontSize={9} fill={textColor}>
        {maxL.toFixed(2)}
      </text>
      <text x={padL + plotW - 2} y={padT + 10} textAnchor="end" fontSize={9} fill="#22C55E">
        epoch {lossHistory.length}: {last.toFixed(4)}
      </text>
      <polyline fill="none" stroke="#22C55E" strokeWidth={1.6} points={pts} />
    </svg>
  );
};

export const AiPanel: React.FC<PanelProps<AiPanelOptions>> = ({ data, options, width, height }) => {
  const theme = useTheme2();
  const [activeModel, setActiveModel] = useState<ActiveAutoencoder>(PRETRAINED_MODEL);
  const [thresholdOverride, setThresholdOverride] = useState<number | null>(null);
  const [retraining, setRetraining] = useState(false);
  const [liveLoss, setLiveLoss] = useState<number[] | null>(null);
  const [retrainError, setRetrainError] = useState<string | null>(null);

  const samples = useMemo(() => framesToSamples(data.series), [data.series]);
  const evaluation = useMemo(() => {
    if (samples.length === 0) {
      return null;
    }
    const { rows } = extractFeatures(samples);
    const norm = normalizeMatrix(rows, activeModel.normalizer);
    return scoreAutoencoder(norm, activeModel.layers);
  }, [samples, activeModel]);

  const threshold = thresholdOverride ?? activeModel.calibratedThreshold;
  const latestScore = evaluation && evaluation.scores.length > 0 ? evaluation.scores[evaluation.scores.length - 1] : null;
  const latestErrors =
    evaluation && evaluation.perFeatureErrors.length > 0
      ? evaluation.perFeatureErrors[evaluation.perFeatureErrors.length - 1]
      : null;
  const isAnomaly = latestScore !== null && latestScore > threshold;
  const anomalyCount = evaluation ? evaluation.scores.filter((s) => s > threshold).length : 0;

  const sliderMax = Math.max(
    activeModel.calibratedThreshold * 3,
    evaluation ? Math.max(...evaluation.scores) * 1.15 : 1,
    0.2
  );

  const handleRetrain = async (): Promise<void> => {
    setRetrainError(null);
    setRetraining(true);
    setLiveLoss([]);
    try {
      const trained = await retrainAutoencoderInBrowser(
        samples,
        {
          epochs: options.retrainEpochs ?? 40,
          learningRate: options.learningRate ?? 0.01,
        },
        (_epoch, loss) => {
          setLiveLoss((prev) => [...(prev ?? []), loss]);
        }
      );
      setActiveModel(trained);
      setThresholdOverride(null);
      setLiveLoss(null);
    } catch (err) {
      setRetrainError(err instanceof Error ? err.message : String(err));
      setLiveLoss(null);
    } finally {
      setRetraining(false);
    }
  };

  const handleResetModel = (): void => {
    setActiveModel(PRETRAINED_MODEL);
    setThresholdOverride(null);
    setRetrainError(null);
  };

  const errorMessage =
    data.error?.message ?? data.errors?.map((e) => e.message).filter(Boolean).join('; ') ?? null;

  const chartW = Math.max(140, width - 40);
  const lossPoints = liveLoss ?? activeModel.lossHistory;

  const containerClass = css`
    width: ${width}px;
    height: ${height}px;
    display: flex;
    flex-direction: column;
    gap: 6px;
    padding: 8px 12px;
    background: ${theme.colors.background.primary};
    color: ${theme.colors.text.primary};
    box-sizing: border-box;
    overflow-y: auto;
    overflow-x: hidden;
  `;

  const btnClass = css`
    padding: 4px 10px;
    font-size: 11px;
    font-weight: 600;
    border-radius: 4px;
    cursor: pointer;
    border: 1px solid ${theme.colors.border.medium};
    background: ${theme.colors.background.secondary};
    color: ${theme.colors.text.primary};
    &:disabled {
      opacity: 0.5;
      cursor: not-allowed;
    }
  `;

  const centerBoxClass = css`
    flex: 1;
    display: flex;
    flex-direction: column;
    align-items: center;
    justify-content: center;
    text-align: center;
    color: ${theme.colors.text.secondary};
    font-size: 13px;
  `;

  return (
    <div className={containerClass} data-testid="gpudoctor-ai-panel">
      <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
          <strong style={{ fontSize: 13 }}>Autoencoder 6-8-3-8-6 (TF.js CPU)</strong>
          <span
            data-testid="ai-status-badge"
            style={{
              fontSize: 11,
              fontWeight: 700,
              padding: '2px 8px',
              borderRadius: 10,
              background: isAnomaly ? 'rgba(239,68,68,0.18)' : 'rgba(34,197,94,0.16)',
              color: isAnomaly ? '#EF4444' : '#22C55E',
              border: `1px solid ${isAnomaly ? '#EF4444' : '#22C55E'}`,
            }}
          >
            {latestScore === null ? 'Idle' : isAnomaly ? 'Anomaly' : 'Normal'}
          </span>
          <span style={{ fontSize: 11, color: theme.colors.text.secondary }}>
            ({activeModel.source === 'pretrained' ? 'pre-trained' : 'retrained in browser'})
          </span>
        </div>
        <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
          <button
            type="button"
            className={btnClass}
            onClick={handleRetrain}
            disabled={retraining || samples.length < 25}
            data-testid="ai-retrain-btn"
          >
            {retraining ? `Retraining (${liveLoss?.length ?? 0}/${options.retrainEpochs ?? 40})…` : 'Retrain live'}
          </button>
          {activeModel.source === 'retrained' && (
            <button type="button" className={btnClass} onClick={handleResetModel} data-testid="ai-reset-model-btn">
              Reset pre-trained
            </button>
          )}
        </div>
      </div>

      {retrainError && (
        <div style={{ fontSize: 11, color: '#EF4444' }} role="alert">
          Retrain failed: {retrainError}
        </div>
      )}

      {errorMessage ? (
        <div className={centerBoxClass} role="alert" data-testid="ai-panel-error">
          <strong style={{ color: '#EF4444', marginBottom: 4 }}>Telemetry error</strong>
          <span>{errorMessage}</span>
        </div>
      ) : !evaluation ? (
        <div className={centerBoxClass} data-testid="ai-panel-empty">
          <span>Waiting for GPU telemetry data…</span>
        </div>
      ) : (
        <>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 14, fontSize: 12, alignItems: 'center' }}>
            <div>
              MSE score: <strong data-testid="ai-current-score">{latestScore?.toFixed(4)}</strong>
            </div>
            <div>
              Flagged: <strong data-testid="ai-flagged-count">{anomalyCount}</strong> / {evaluation.scores.length}
            </div>
            <label style={{ display: 'flex', alignItems: 'center', gap: 6, flex: 1, minWidth: 180 }}>
              <span>Threshold:</span>
              <input
                type="range"
                min={0.001}
                max={Number(sliderMax.toFixed(4))}
                step={0.005}
                value={threshold}
                onChange={(e) => setThresholdOverride(Number(e.currentTarget.value))}
                data-testid="ai-threshold-slider"
                style={{ flex: 1 }}
              />
              <code data-testid="ai-threshold-value">{threshold.toFixed(3)}</code>
              {thresholdOverride !== null && (
                <button type="button" className={btnClass} onClick={() => setThresholdOverride(null)}>
                  p99
                </button>
              )}
            </label>
          </div>

          <ScoreTimeline
            width={chartW}
            height={Math.min(110, Math.max(70, Math.floor(height * 0.28)))}
            scores={evaluation.scores}
            threshold={threshold}
            borderColor={theme.colors.border.weak}
            textColor={theme.colors.text.secondary}
          />

          {options.showPerSensorErrors !== false && latestErrors && (
            <div data-testid="ai-sensor-errors" style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
              <div style={{ fontSize: 11, fontWeight: 600, color: theme.colors.text.secondary }}>
                Per-feature squared reconstruction error (latest sample)
              </div>
              {FEATURE_KEYS.map((key, idx) => {
                const errVal = latestErrors[idx];
                const maxErr = Math.max(...latestErrors, 1e-4);
                const pct = Math.min(100, (errVal / maxErr) * 100);
                return (
                  <div key={key} style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 11 }}>
                    <span style={{ width: 132, flexShrink: 0, color: theme.colors.text.secondary }}>
                      {FEATURE_LABELS[key]}
                    </span>
                    <div
                      style={{
                        flex: 1,
                        height: 8,
                        borderRadius: 4,
                        background: theme.colors.background.secondary,
                        overflow: 'hidden',
                      }}
                    >
                      <div
                        style={{
                          width: `${pct.toFixed(1)}%`,
                          height: '100%',
                          background: errVal > threshold ? '#EF4444' : '#38BDF8',
                        }}
                      />
                    </div>
                    <code style={{ width: 52, textAlign: 'right' }}>{errVal.toFixed(3)}</code>
                  </div>
                );
              })}
            </div>
          )}

          {options.showLossCurve !== false && lossPoints.length >= 2 && (
            <div>
              <div style={{ fontSize: 11, fontWeight: 600, color: theme.colors.text.secondary, marginBottom: 2 }}>
                Training loss curve ({activeModel.source === 'pretrained' ? 'pre-trained seed=2026' : 'browser retrain'})
              </div>
              <LossCurve
                width={chartW}
                height={58}
                lossHistory={lossPoints}
                borderColor={theme.colors.border.weak}
                textColor={theme.colors.text.secondary}
              />
            </div>
          )}
        </>
      )}

      <div style={{ marginTop: 'auto', paddingTop: 2, fontSize: 11, color: theme.colors.text.secondary }}>
        {NAME_LINE}
      </div>
    </div>
  );
};
