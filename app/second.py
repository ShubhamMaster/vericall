"""Optional second opinion: a general "AI-generated image" classifier.

The VeriCall networks were trained on Celeb-DF face swaps only, so they cannot judge fully AI-generated or animated video.
This module runs a THIRD-PARTY open model (default: Ateeqq/ai-vs-human-image-detector, Apache-2.0, a SigLIP image
classifier with the labels ``ai`` / ``hum``) on the whole frame as a separate check. It is

* not part of the research project and not evaluated in the paper,
* not calibrated on video-call frames (the 0.5 / ``FLAG_AT`` decision levels are plain defaults),
* optional: without ``weights/general_detector/`` the app works exactly as before,
* **SWITCHED OFF BY DEFAULT**, because it failed a local false-alarm check (2026-11-23): 8 real photos scored 0.00-0.24
  as originals (one medical image 0.87), but after ordinary MPEG-4 video compression 3 of the 8 scored 0.97-1.00 "AI", and
  after JPEG quality 75, 4 of 8 scored 0.76-1.00. Slight blur had the same effect. No AI-generated test video was available,
  so its hit rate is unmeasured. Set the environment variable ``VERICALL_SECOND=1`` to try it anyway (experimental).

Install with ``python tools/get_second_detector.py``. Only safetensors weights are loaded (no pickled code).
"""
from __future__ import annotations

import os
import threading
import time
from pathlib import Path
from typing import Optional

DIRNAME = "general_detector"
FILES = ("config.json", "preprocessor_config.json", "model.safetensors")
FLAG_AT = 0.6          # mean p(AI) over the checked frames at which the app raises its "AI-generated" alert
MIN_FRAMES = 3         # ... and the least number of checked frames for a video / stream verdict
MIN_SHARP = 300.0     # frames softer than this are NOT judged: in a local check the model called slightly blurred real
                       # photos "AI" (4 photos: every false alarm had sharpness <= 272, every sharp original stayed below 0.3)
EVERY = 4              # run on every 4th analysed frame (1 per second at 4 fps) - the model is ~10x heavier than MobileNetV3


OFF_MESSAGE = ("Second detector is installed but switched off: in a local check it called 3 of 8 real photos 'AI' after "
               "normal video compression, so its alerts cannot be trusted. Set VERICALL_SECOND=1 to try it anyway (experimental).")


def enabled() -> bool:
    return os.environ.get("VERICALL_SECOND", "").strip().lower() in ("1", "true", "on", "yes")


class GeneralDetector:
    def __init__(self, weights_dir: Path, threads: int = 2):
        self.dir = Path(weights_dir) / DIRNAME
        self.threads = threads
        self._model = None
        self._proc = None
        self._ai_index = 0
        self._lock = threading.Lock()
        self.error: Optional[str] = None

    # ------------------------------------------------------------------ discovery
    def installed(self) -> bool:
        return all((self.dir / f).exists() for f in FILES)

    def source(self) -> str:
        p = self.dir / "SOURCE.txt"
        try:
            for line in p.read_text(encoding="utf-8").splitlines():
                if line.startswith("repo:"):
                    return line.split(":", 1)[1].strip()
        except OSError:
            pass
        return "local model"

    def status(self) -> dict:
        if not self.installed():
            return {"available": False, "model": None, "flag_at": FLAG_AT,
                    "message": "Second detector not installed. Run: python tools/get_second_detector.py"}
        if not enabled():
            return {"available": False, "installed": True, "model": self.source(), "flag_at": FLAG_AT, "message": OFF_MESSAGE}
        if self.error:
            return {"available": False, "model": self.source(), "flag_at": FLAG_AT,
                    "message": f"Second detector could not be loaded ({self.error}). Run: pip install -r requirements.txt"}
        return {"available": True, "model": self.source(), "flag_at": FLAG_AT, "every": EVERY, "min_frames": MIN_FRAMES,
                "min_sharp": MIN_SHARP, "message": "Ready",
                "note": "EXPERIMENTAL third-party model, not from the paper. It failed a local false-alarm check on compressed "
                        "real photos; soft frames are skipped because it mistakes blur for AI."}

    # ------------------------------------------------------------------ inference
    def _load(self):
        with self._lock:
            if self._model is None:
                try:
                    from transformers import AutoImageProcessor, AutoModelForImageClassification
                    self._proc = AutoImageProcessor.from_pretrained(str(self.dir), local_files_only=True, use_fast=False)
                    m = AutoModelForImageClassification.from_pretrained(str(self.dir), local_files_only=True,
                                                                        use_safetensors=True).eval()
                    labels = {str(v).lower(): int(k) for k, v in m.config.id2label.items()}
                    ai = [i for name, i in labels.items() if name in ("ai", "fake", "artificial", "ai-generated", "generated")]
                    if not ai:
                        raise ValueError(f"no 'ai' label in {sorted(labels)}")
                    self._ai_index, self._model = ai[0], m
                except Exception as e:
                    self.error = f"{type(e).__name__}: {e}"
                    raise
            return self._model

    def score(self, bgr) -> dict:
        """Whole frame -> {p: probability that the frame is AI-generated, sharp, usable, ms}.
        `usable` is False for soft frames; those must not be counted (see MIN_SHARP)."""
        import torch
        from PIL import Image
        t0 = time.perf_counter()
        model = self._load()
        sharp = frame_sharpness(bgr)
        inputs = self._proc(images=Image.fromarray(bgr[:, :, ::-1].copy()), return_tensors="pt")
        with self._lock, torch.inference_mode():
            p = torch.softmax(model(**inputs).logits[0], dim=-1)[self._ai_index]
        return {"p": float(p), "sharp": round(sharp, 1), "usable": sharp >= MIN_SHARP, "ms": (time.perf_counter() - t0) * 1000}


def frame_sharpness(bgr) -> float:
    """Variance of the Laplacian of the frame scaled to 320 px on its longer side."""
    import cv2
    h, w = bgr.shape[:2]
    s = 320.0 / max(h, w)
    small = cv2.resize(bgr, (max(1, int(w * s)), max(1, int(h * s))), interpolation=cv2.INTER_AREA if s < 1 else cv2.INTER_LINEAR)
    return float(cv2.Laplacian(cv2.cvtColor(small, cv2.COLOR_BGR2GRAY), cv2.CV_64F).var())


def verdict(ps: list, skipped: int = 0) -> dict:
    """Stream / video verdict from the probabilities of the usable (sharp) checked frames.
    state: flag (likely AI-generated) | clear | soft (nothing sharp enough to judge) | wait (too few frames so far)."""
    n = len(ps)
    mean = sum(ps) / n if n else None
    flag = bool(n >= MIN_FRAMES and mean >= FLAG_AT)
    state = "flag" if flag else "clear" if n >= MIN_FRAMES else "soft" if skipped > n else "wait"
    return {"frames": n, "skipped": skipped, "mean_p": mean, "max_p": max(ps) if n else None, "flag": flag, "state": state,
            "flag_at": FLAG_AT, "min_sharp": MIN_SHARP}
