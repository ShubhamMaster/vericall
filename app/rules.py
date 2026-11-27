"""Alarm rules of VeriCall (paper section "Streaming decision").

The same three rules the research code evaluated (03_experiments/code/streaming.py), re-implemented without any
heavy dependency so the app and its tests can run anywhere:

* ``frame``     - alarm at the first frame whose logit z >= tau
* ``window2s``  - alarm when the mean logit over the last 2 s >= tau (shorter window at the start of a clip)
* ``cusum``     - Page's CUSUM, S_i = max(0, S_{i-1} + z_i - k), alarm when S_i >= h

Parameters (tau, k, h) are tuned once on genuine validation videos (5 % false-alarm target) and then frozen.
"""
from __future__ import annotations

from dataclasses import dataclass, field
from typing import Optional, Sequence

import numpy as np

WIN_S = 2.0
SAMPLE_FPS = 4.0
POLICIES = ("frame", "window2s", "cusum")


def sigmoid(z: float) -> float:
    z = max(-60.0, min(60.0, float(z)))
    return 1.0 / (1.0 + float(np.exp(-z)))


def window_means(z: Sequence[float], win: Optional[int] = None) -> np.ndarray:
    """Running mean of the last `win` logits (fewer at the start)."""
    z = np.asarray(z, dtype=float)
    w = win or max(1, int(round(WIN_S * SAMPLE_FPS)))
    if len(z) == 0:
        return z
    c = np.convolve(z, np.ones(w) / w, mode="full")[: len(z)]
    cnt = np.minimum(np.arange(1, len(z) + 1), w)
    return c * w / cnt


def cusum_path(z: Sequence[float], k: float) -> np.ndarray:
    s, out = 0.0, []
    for v in z:
        s = max(0.0, s + float(v) - k)
        out.append(s)
    return np.asarray(out, dtype=float)


def first_alarm(z: Sequence[float], t: Sequence[float], policy: str, par: dict) -> Optional[float]:
    """Time (s) of the first alarm, or None. `par` holds the frozen parameters of the run."""
    z, t = np.asarray(z, dtype=float), np.asarray(t, dtype=float)
    if len(z) == 0:
        return None
    if policy == "frame":
        idx = np.nonzero(z >= par["frame"]["tau"])[0]
    elif policy == "window2s":
        idx = np.nonzero(window_means(z) >= par["window2s"]["tau"])[0]
    elif policy == "cusum":
        idx = np.nonzero(cusum_path(z, par["cusum"]["k"]) >= par["cusum"]["h"])[0]
    else:
        raise ValueError(f"unknown policy {policy!r}")
    return float(t[idx[0]]) if len(idx) else None


def evaluate(videos: list, policy: str, par: dict) -> dict:
    det_t, fa, n_f, n_r = [], [], 0, 0
    for v in videos:
        ta = first_alarm(v["z"], v["t"], policy, par)
        if v["label"] == 1:
            n_f += 1
            if ta is not None:
                det_t.append(ta)
        else:
            n_r += 1
            fa.append(ta is not None)
    return {
        "policy": policy, "n_fake": n_f, "n_real": n_r,
        "det_rate": len(det_t) / n_f if n_f else None,
        "far": float(np.mean(fa)) if fa else None,
        "median_t": float(np.median(det_t)) if det_t else None,
        "mean_t": float(np.mean(det_t)) if det_t else None,
        "p90_t": float(np.percentile(det_t, 90)) if det_t else None,
        "tp": len(det_t), "fn": n_f - len(det_t), "fp": int(np.sum(fa)) if fa else 0, "tn": n_r - (int(np.sum(fa)) if fa else 0),
    }


@dataclass
class StreamDecider:
    """Incremental decider for live use: feed one logit per analysed frame.

    The research protocol analyses clips of at most `window_s` seconds, so a live stream is cut into consecutive
    windows of that length; the accumulators restart at each window and the verdict of every window is reported.
    """
    k: float
    h: float
    window_s: float = 12.0
    s: float = 0.0
    t0: Optional[float] = None
    alarm_t: Optional[float] = None
    n: int = 0
    history: list = field(default_factory=list)

    def reset(self):
        self.s, self.t0, self.alarm_t, self.n = 0.0, None, None, 0
        self.history = []

    def update(self, t: float, z: float) -> dict:
        closed = None
        if self.t0 is None:
            self.t0 = t
        elif t - self.t0 >= self.window_s:
            closed = {"start": self.t0, "end": t, "alarm": self.alarm_t is not None, "alarm_t": self.alarm_t, "frames": self.n}
            self.s, self.t0, self.alarm_t, self.n = 0.0, t, None, 0
        self.n += 1
        self.s = max(0.0, self.s + float(z) - self.k)
        if self.alarm_t is None and self.s >= self.h:
            self.alarm_t = t
        return {"s": self.s, "alarm": self.alarm_t is not None, "alarm_t": self.alarm_t,
                "window_t": t - self.t0, "closed_window": closed}
