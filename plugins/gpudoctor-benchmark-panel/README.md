# GPU Doctor Benchmark Panel (`gpudoctor-benchmark-panel`)

Compares all four GPU Doctor anomaly detectors (Static limits, Rolling z-score, Mahalanobis distance, and TensorFlow.js 6-8-3-8-6 autoencoder) on identical input with 99th-percentile thresholds calibrated on held-out blocks of `data/normal_train.csv`.
Includes a **Run benchmark** button (executes live in the browser against the queried history DataFrame) and **Export CSV**.

All benchmark faults are synthetic and recordings come from a single NVIDIA RTX 2070 GPU.

Developed by Muhammet Salih Coşkun, Fall 2026
