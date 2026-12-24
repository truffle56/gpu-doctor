import React from 'react';
import { css } from '@emotion/css';
import { GrafanaTheme2 } from '@grafana/data';
import { useStyles2 } from '@grafana/ui';
import { NAME_LINE } from '../shared';

const getStyles = (theme: GrafanaTheme2) => ({
  line: css`
    margin: ${theme.spacing(1, 0)};
    color: ${theme.colors.text.secondary};
    font-size: ${theme.typography.bodySmall.fontSize};
  `,
});

export function NameLine(): React.JSX.Element {
  const styles = useStyles2(getStyles);
  return (
    <p className={styles.line} data-testid="gpudoctor-name-line">
      {NAME_LINE}
    </p>
  );
}
