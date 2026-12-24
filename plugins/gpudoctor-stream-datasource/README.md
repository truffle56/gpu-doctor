# GPU Doctor Stream (`gpudoctor-stream-datasource`)

Frontend-only Grafana data source that connects from the browser to the GPU Doctor
telemetry server over WebSocket (default `ws://localhost:8787`).

- **stream** mode: live samples (replay or nvidia-smi), with automatic reconnect and backoff.
- **history** mode: the whole test recording plus a summary table.
- Operations: none, moving average, downsample (avg/min/max), rate of change.
- Synthetic fault injection (type and intensity) is applied by the server per connection.

Developed by Muhammet Salih Coşkun, Fall 2026
