"""Read-only access to the data files built from the trained VeriCall results (tools/build_data.py)."""
from __future__ import annotations

import json
import threading
from pathlib import Path
from typing import Optional

import numpy as np

from . import rules

DATA = Path(__file__).resolve().parent / "data"


class DataStore:
    def __init__(self, data_dir: Path = DATA):
        self.dir = Path(data_dir)
        self._lock = threading.Lock()
        self._replay: dict = {}
        self.meta = self._load("meta.json")
        self.runs = self._load("runs.json")
        self.robustness = self._load("robustness.json")
        self.latency = self._load("latency.json")
        self.cfg_keys = list(self.robustness["configs"].keys())
        self.cond_keys = [c["key"] for c in self.robustness["conditions"]]

    def _load(self, name: str):
        p = self.dir / name
        if not p.exists():
            raise FileNotFoundError(f"{p} missing - run `python tools/build_data.py` first")
        with open(p, encoding="utf-8") as f:
            return json.load(f)

    # ------------------------------------------------------------------ replay sets
    def replay_set(self, cfg: str, cond: str) -> dict:
        if cfg not in self.cfg_keys:
            raise KeyError(f"unknown configuration {cfg!r}")
        if cond not in self.cond_keys:
            raise KeyError(f"unknown channel {cond!r}")
        key = (cfg, cond)
        with self._lock:
            if key not in self._replay:
                d = self._load(f"replay/{cfg}__{cond}.json")
                d["index"] = {v["id"]: i for i, v in enumerate(d["videos"])}
                self._replay[key] = d
            return self._replay[key]

    def video_list(self, cfg: str, cond: str, label: Optional[int] = None, limit: int = 500, offset: int = 0) -> dict:
        d = self.replay_set(cfg, cond)
        vids = [v for v in d["videos"] if label is None or v["label"] == label]
        page = vids[offset: offset + limit]
        return {"total": len(vids), "offset": offset,
                "videos": [{"id": v["id"], "label": v["label"], "method": v["method"], "frames": len(v["z"]),
                            "duration": v["t"][-1]} for v in page]}

    def video_trace(self, cfg: str, cond: str, vid: str) -> dict:
        d = self.replay_set(cfg, cond)
        i = d["index"].get(vid)
        if i is None:
            raise KeyError(f"unknown video {vid!r}")
        v, par = d["videos"][i], d["params"]
        z = np.asarray(v["z"], dtype=float)
        s = rules.cusum_path(z, par["cusum"]["k"])
        w = rules.window_means(z)
        alarms = {p: rules.first_alarm(v["z"], v["t"], p, par) for p in rules.POLICIES}
        return {"id": v["id"], "label": v["label"], "method": v["method"], "run": d["run"], "cfg": cfg, "cond": cond,
                "t": v["t"], "z": v["z"], "p": [round(rules.sigmoid(x), 4) for x in z],
                "cusum": [round(float(x), 3) for x in s], "win_mean": [round(float(x), 3) for x in w],
                "face": v["det"], "params": par, "alarm_t": alarms, "duration": v["t"][-1]}

    def evaluate(self, cfg: str, cond: str, policy: str) -> dict:
        d = self.replay_set(cfg, cond)
        r = rules.evaluate(d["videos"], policy, d["params"])
        r.update({"cfg": cfg, "cond": cond, "run": d["run"], "params": d["params"]})
        return r
