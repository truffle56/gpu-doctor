import React from 'react';
import { css } from '@emotion/css';
import { PanelProps } from '@grafana/data';
import { useTheme2 } from '@grafana/ui';
import { LivePanelOptions } from '../types';

export const STUDENT_NAME_LINE = 'Developed by [YOUR FULL NAME], Fall 2026';

export const LivePanel: React.FC<PanelProps<LivePanelOptions>> = ({ options, width, height }) => {
  const theme = useTheme2();

  const containerClass = css`
    width: ${width}px;
    height: ${height}px;
    display: flex;
    flex-direction: column;
    align-items: center;
    justify-content: center;
    gap: ${theme.spacing(1)};
    padding: ${theme.spacing(2)};
    background: ${theme.colors.background.primary};
    color: ${theme.colors.text.primary};
    text-align: center;
    box-sizing: border-box;
    overflow: hidden;
  `;

  const headingClass = css`
    margin: 0;
    font-size: ${theme.typography.h4.fontSize};
    font-weight: ${theme.typography.h4.fontWeight};
    color: ${theme.colors.text.primary};
  `;

  const nameLineClass = css`
    margin: 0;
    font-size: ${theme.typography.body.fontSize};
    color: ${theme.colors.text.secondary};
  `;

  return (
    <div className={containerClass} data-testid="gpudoctor-live-panel">
      <h2 className={headingClass}>{options.subtitle || 'GPU Doctor — Live Telemetry'}</h2>
      <p className={nameLineClass}>{STUDENT_NAME_LINE}</p>
    </div>
  );
};
