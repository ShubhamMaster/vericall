# Project brief (no synopsis supplied)

**Given by the user (2026-11-22):** project title "Real time deep fake detection in video conferencing"; make an IEEE-style,
plagiarism-free paper publishable in IJERT or similar with small changes; LaTeX + PDF; a Colab notebook for model training.

**Project name chosen:** **VeriCall** (verify the call), in the style of Credifyer / MarkSure.

**Problem.** Live face-swap / reenactment tools can drive a virtual webcam during a call. Benchmark detectors are trained
and scored offline on dataset-quality clips and give one verdict per clip; a call needs a decision within seconds, on a
degraded (downscaled, low-bitrate, low-latency-encoded) picture, with few false accusations, on a laptop CPU.

**Objectives.**
1. A passive receiver-side detector (face crop + compact CNN) running at a fixed analysis rate on commodity CPUs.
2. A streaming alarm (CUSUM) with a false-alarm budget fixed in advance on genuine validation videos.
3. An evaluation protocol that passes test videos through real-time H.264 / VP8 encodes at conferencing settings.
4. Measure whether a call-channel training augmentation improves robustness (paired, seed-controlled).
5. Measure time-to-decision and per-frame cost; release code and a live demo that watches a meeting window.

**Scope limits.** Video only (no audio deepfakes), single dominant face, simulated rather than captured calls unless the
authors record their own.
