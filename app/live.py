"""Live inference engine: face detection -> face crop -> trained CNN -> CUSUM alarm.

It mirrors the research pipeline (03_experiments/code: common.FaceDetector, common.crop_face, train.make_model,
train.normalize, vericall_live.py):  largest face, square crop of 1.3 x the face size, 224 x 224, BGR->RGB,
ImageNet normalisation, one logit per frame.

The trained weights (``<run>.pt`` written by the Colab notebook to MyDrive/VeriCall/weights) are NOT bundled with the
results zip; the engine therefore reports ``available = False`` until they are copied to ``weights/``. Nothing here
fabricates a prediction: without weights every live endpoint answers with a clear 'weights missing' status.
"""
from __future__ import annotations

import hashlib
import threading
import time
from pathlib import Path
from typing import Optional

import numpy as np

from . import conditions, rules, second as second_mod

FACE_SIZE = 224
CROP_MARGIN = 1.3
MODEL_NAMES = ("efficientnet_b0", "mobilenet_v3_large", "mobilenet_v3_small", "resnet18", "resnet50")
YUNET_FILE = "face_detection_yunet_2023mar.onnx"


def _lazy_imports():
    import cv2  # noqa: F401
    import torch  # noqa: F401
    import torchvision  # noqa: F401


def crop_face(frame, box, size: int = FACE_SIZE, margin: float = CROP_MARGIN):
    import cv2
    h, w = frame.shape[:2]
    x, y, bw, bh = box
    cx, cy, side = x + bw / 2, y + bh / 2, margin * max(bw, bh)
    x0, y0 = int(round(cx - side / 2)), int(round(cy - side / 2))
    x1, y1 = x0 + int(round(side)), y0 + int(round(side))
    pad = max(0, -x0, -y0, x1 - w, y1 - h)
    if pad:
        frame = cv2.copyMakeBorder(frame, pad, pad, pad, pad, cv2.BORDER_REPLICATE)
        x0, y0, x1, y1 = x0 + pad, y0 + pad, x1 + pad, y1 + pad
    crop = frame[y0:y1, x0:x1]
    interp = cv2.INTER_AREA if crop.shape[0] > size else cv2.INTER_LINEAR
    return cv2.resize(crop, (size, size), interpolation=interp)


class FaceDetector:
    """YuNet when its ONNX file is present (what the paper used), otherwise OpenCV's Haar cascade."""

    def __init__(self, weights_dir: Path, det_max_side: int = 640, score_threshold: float = 0.6):
        import cv2
        self.cv2, self.det_max_side = cv2, det_max_side
        p = Path(weights_dir) / YUNET_FILE
        if p.exists() and hasattr(cv2, "FaceDetectorYN"):
            self.det = cv2.FaceDetectorYN.create(str(p), "", (320, 320), score_threshold, 0.3, 5000)
            self.kind = "yunet"
        else:
            self.det = cv2.CascadeClassifier(cv2.data.haarcascades + "haarcascade_frontalface_default.xml")
            self.kind = "haar"

    def detect_all(self, frame) -> list:
        """All faces as (x, y, w, h) in frame pixels, largest first."""
        cv2 = self.cv2
        h, w = frame.shape[:2]
        s = min(1.0, self.det_max_side / max(h, w))
        small = cv2.resize(frame, (int(w * s), int(h * s)), interpolation=cv2.INTER_AREA) if s < 1 else frame
        if self.kind == "yunet":
            self.det.setInputSize((small.shape[1], small.shape[0]))
            _, faces = self.det.detect(small)
            boxes = [] if faces is None else [r[:4] for r in faces]
        else:
            faces = self.det.detectMultiScale(cv2.cvtColor(small, cv2.COLOR_BGR2GRAY), 1.1, 5, minSize=(24, 24))
            boxes = [] if len(faces) == 0 else list(faces)
        out = [tuple(float(v) / s for v in b) for b in boxes]
        out.sort(key=lambda b: b[2] * b[3], reverse=True)
        return out

    def detect(self, frame):
        """The largest face (what the paper's pipeline analyses), or None."""
        boxes = self.detect_all(frame)
        return boxes[0] if boxes else None


def make_model(name: str):
    import torch.nn as nn
    import torchvision.models as tv
    if name == "efficientnet_b0":
        m = tv.efficientnet_b0(weights=None)
        m.classifier[1] = nn.Linear(m.classifier[1].in_features, 1)
    elif name in ("mobilenet_v3_large", "mobilenet_v3_small"):
        m = getattr(tv, name)(weights=None)
        m.classifier[3] = nn.Linear(m.classifier[3].in_features, 1)
    elif name in ("resnet18", "resnet50"):
        m = getattr(tv, name)(weights=None)
        m.fc = nn.Linear(m.fc.in_features, 1)
    else:
        raise ValueError(f"unsupported backbone {name!r}")
    return m


class LiveEngine:
    def __init__(self, weights_dir: Path, runs: dict, threads: int = 2):
        self.dir = Path(weights_dir)
        self.runs = runs            # runs.json - alarm parameters of the trained runs
        self.threads = threads
        self._models: dict = {}
        self._lock = threading.Lock()
        self._det: Optional[FaceDetector] = None
        self.extra_params: dict = {}   # runs not in runs.json (tests only)
        self.second = second_mod.GeneralDetector(self.dir, threads)   # optional third-party 'AI-generated' check
        self.error: Optional[str] = None
        try:
            _lazy_imports()
        except Exception as e:  # pragma: no cover - environment dependent
            self.error = f"{type(e).__name__}: {e}"

    # ------------------------------------------------------------------ discovery
    def params_for(self, run: str) -> Optional[dict]:
        if run in self.extra_params:
            return self.extra_params[run]
        r = self.runs.get(run)
        if r:
            return r["alarm_params"]
        side = self.dir / f"{run}.params.json"      # optional: frozen parameters of a model you trained yourself
        if side.exists():
            try:
                import json
                d = json.loads(side.read_text(encoding="utf-8"))
                if all(k in d for k in ("frame", "window2s", "cusum")) and {"k", "h"} <= set(d["cusum"]):
                    return d
            except (ValueError, OSError):
                pass
        return None

    def list_runs(self) -> list:
        out = []
        for p in sorted(self.dir.glob("*.pt")):
            run = p.stem
            backbone = run.split("__")[0]
            par = self.params_for(run)
            usable = backbone in MODEL_NAMES and par is not None
            out.append({"run": run, "backbone": backbone, "file": p.name, "size_mb": round(p.stat().st_size / 1e6, 1),
                        "usable": usable, "reason": None if usable else
                        ("no frozen alarm parameters for this run" if backbone in MODEL_NAMES else "unknown backbone"),
                        "trained": run in self.runs})
        return out

    def status(self) -> dict:
        runs = self.list_runs()
        usable = [r for r in runs if r["usable"]]
        yunet = (self.dir / YUNET_FILE).exists()
        if self.error:
            msg = f"PyTorch / OpenCV not importable ({self.error}). Run: pip install -r requirements.txt"
        elif not usable:
            msg = ("No trained weights found. Copy <run>.pt files from Google Drive (MyDrive/VeriCall/weights/) into "
                   f"{self.dir} - e.g. mobilenet_v3_large__vc__s0.pt")
        else:
            msg = "Ready"
        return {"available": bool(usable) and not self.error, "message": msg, "weights_dir": str(self.dir),
                "second": self.second.status(),
                "runs": runs, "detector": "yunet" if yunet else "haar (fallback)",
                "detector_note": None if yunet else f"Place {YUNET_FILE} in the weights folder to use the detector of the paper."}

    # ------------------------------------------------------------------ inference
    def _detector(self):
        if self._det is None:
            self._det = FaceDetector(self.dir)
        return self._det

    def _model(self, run: str):
        import torch
        with self._lock:
            if run not in self._models:
                backbone = run.split("__")[0]
                m = make_model(backbone).eval()
                sd = torch.load(self.dir / f"{run}.pt", map_location="cpu", weights_only=True)
                m.load_state_dict(sd)
                torch.set_num_threads(self.threads)
                self._models[run] = m
            return self._models[run]

    def score(self, run: str, bgr, second: bool = False) -> dict:
        """One analysed frame -> {face, box, z, p, ms, quality, issues, reliability[, ai]}. `z` is the raw logit the CUSUM
        consumes. With `second=True` the optional third-party detector also scores the whole frame (`ai`: {p, ms} or None)."""
        r = self._score(run, bgr)
        if second:
            r["ai"] = self.score_second(bgr)
        return r

    def score_second(self, bgr) -> Optional[dict]:
        if not second_mod.enabled() or not self.second.installed() or self.second.error:
            return None
        try:
            return self.second.score(bgr)
        except Exception:           # recorded in second.error -> shown by /api/live/status
            return None

    def _score(self, run: str, bgr) -> dict:
        import torch
        t0 = time.perf_counter()
        model = self._model(run)
        boxes = self._detector().detect_all(bgr)
        if not boxes:
            q = conditions.measure(bgr, [])
            found = conditions.issues(q, face=False)
            return {"face": False, "box": None, "z": None, "p": None, "ms": (time.perf_counter() - t0) * 1000,
                    "quality": q, "issues": found, "reliability": conditions.reliability(found, face=False)}
        box = boxes[0]
        crop = crop_face(bgr, box)
        q = conditions.measure(bgr, boxes, crop)
        found = conditions.issues(q, face=True)
        x = torch.from_numpy(crop[:, :, ::-1].copy()).permute(2, 0, 1)[None].float() / 255
        mean = torch.tensor([0.485, 0.456, 0.406]).view(1, 3, 1, 1)
        std = torch.tensor([0.229, 0.224, 0.225]).view(1, 3, 1, 1)
        with torch.inference_mode():
            z = float(model((x - mean) / std)[0, 0])
        return {"face": True, "box": [float(v) for v in box], "z": z, "p": rules.sigmoid(z),
                "ms": (time.perf_counter() - t0) * 1000, "quality": q, "issues": found,
                "reliability": conditions.reliability(found)}

    def new_decider(self, run: str, window_s: float = 12.0) -> rules.StreamDecider:
        par = self.params_for(run)
        if par is None:
            raise KeyError(f"no alarm parameters for {run}")
        return rules.StreamDecider(k=par["cusum"]["k"], h=par["cusum"]["h"], window_s=window_s)

    def analyse_video(self, run: str, path: str, fps: float = rules.SAMPLE_FPS, max_seconds: float = 60.0) -> dict:
        import cv2
        cap = cv2.VideoCapture(path)
        if not cap.isOpened():
            raise ValueError("could not open the video")
        src_fps = cap.get(cv2.CAP_PROP_FPS) or 25.0
        if not (1.0 <= src_fps <= 240.0):
            src_fps = 25.0
        step, dec = src_fps / fps, self.new_decider(run)
        rows, windows, per_frame, ai_ps, ai_skip, i, nxt = [], [], [], [], 0, 0, 0.0
        try:
            while True:
                ok = cap.grab()
                if not ok:
                    break
                if i >= nxt:
                    ok, frame = cap.retrieve()
                    t = i / src_fps
                    if not ok or t > max_seconds:
                        break
                    r = self.score(run, frame, second=len(rows) % second_mod.EVERY == 0)
                    row = {"t": round(t, 3), "face": r["face"], "z": None if r["z"] is None else round(r["z"], 3),
                           "p": None if r["p"] is None else round(r["p"], 4), "box": r["box"],
                           "issues": [x["code"] for x in r["issues"]]}
                    per_frame.append(r["issues"])
                    if r.get("ai"):
                        if r["ai"]["usable"]:
                            row["ai"] = round(r["ai"]["p"], 4)
                            ai_ps.append(r["ai"]["p"])
                        else:
                            ai_skip += 1
                    if r["face"]:
                        u = dec.update(t, r["z"])
                        row.update(cusum=round(u["s"], 3), alarm=u["alarm"])
                        if u["closed_window"]:
                            windows.append(u["closed_window"])
                    rows.append(row)
                    nxt += step
                i += 1
        finally:
            cap.release()
        scored = [r for r in rows if r["face"]]
        if dec.t0 is not None:
            windows.append({"start": dec.t0, "end": rows[-1]["t"] if rows else dec.t0, "alarm": dec.alarm_t is not None,
                            "alarm_t": dec.alarm_t, "frames": dec.n, "partial": True})
        found = conditions.summarise(per_frame)
        st2 = self.second.status()
        ai = {"available": st2["available"], "model": st2.get("model"), "message": st2["message"], **second_mod.verdict(ai_ps, ai_skip)}
        return {"run": run, "frames": len(rows), "scored": len(scored), "no_face": len(rows) - len(scored),
                "duration": rows[-1]["t"] if rows else 0.0, "windows": windows,
                "mean_p": float(np.mean([r["p"] for r in scored])) if scored else None, "rows": rows,
                "any_alarm": any(w["alarm"] for w in windows), "issues": found, "ai": ai,
                "reliability": conditions.reliability(found, face=bool(scored)),
                "params": self.params_for(run)}
