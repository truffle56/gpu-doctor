# GPU Doctor Health Panel (`gpudoctor-health-panel`)

Displays an overall GPU health gauge, decoded NVIDIA `clocks_event_reasons.active` throttle bitmask flags, and clickable sensor cards with per-sensor summary statistics.

## Health Score Formula

`score = clamp(round(100 - tempPenalty - powerPenalty - throttlePenalty), 0, 100)`

- **Temperature penalty (0–45 pts)**: `0` at or below `tempWarningC` (default 78 °C), linear ramp to `45` at `tempCriticalC` (default 90 °C).
- **Power penalty (0–25 pts)**: `0` at or below `powerWarningW` (default 180 W), linear ramp to `25` at `powerWarningW + 50 W`.
- **Hardware throttle penalty (0–30 pts)**: `15` points per active hardware/thermal slowdown flag (`0x8` HW Slowdown, `0x20` SW Thermal, `0x40` HW Thermal, `0x80` HW Power Brake), capped at `30`. Normal flags such as `0x1` (GPU Idle) and `0x4` (SW Power Cap) are not penalized.
- **Note**: On this RTX 2070, `fan_pct` can exceed 100 (up to 111) and briefly drop to 0 while hot, and `0x4`/`0x4C` are common in normal gaming. None of these are treated as anomaly labels or fault detections.

Developed by Muhammet Salih Coşkun, Fall 2026
