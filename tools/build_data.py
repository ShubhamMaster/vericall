"""Build the app's data files from the trained VeriCall research project.

Reads ONLY primary result files written by the Colab run (code version 2026-11-23a):
  results/e1_train/<run>/{report.json,history.json,scores/*.json}   per-run metrics + per-frame logits
  results/e3_streaming/report.json                                  frozen alarm parameters + alarm statistics
  results/e4_latency/{colab,local_cpu}.json                         latency measurements
  07_figures_tables/results_summary.json                            paper's bootstrap CIs (copied, not recomputed)

and writes compact JSON into app/data/. Nothing is invented: every number in the UI traces back to one of these files.

    python tools/build_data.py [--src <path to VeriCall_Realtime_Deepfake_Detection>]
"""
from __future__ import annotations

import argparse
import hashlib
import json
import shutil
import statistics as st
import sys
from pathlib import Path

from scipy import stats

HERE = Path(__file__).resolve().parent.parent
OUT = HERE / "app" / "data"
DEFAULT_SRC = Path(r"E:\Reaserch_Paper_work\VeriCall_Realtime_Deepfake_Detection")

BACKBONES = {"effb0": "efficientnet_b0", "mbv3": "mobilenet_v3_large"}
BACKBONE_LABEL = {"effb0": "EfficientNet-B0", "mbv3": "MobileNetV3-Large"}
AUGS = {"std": "std", "vc": "vc"}
AUG_LABEL = {"std": "Standard augmentation", "vc": "Call-channel augmentation"}
SEEDS = [0, 1, 2]
CONDS = [  # key, set name in the result files, label, short label
    ("orig", "celebdf__orig", "Original quality (offline)", "Original"),
    ("h264_360p_1000k", "celebdf_robust__h264_360p_1000k", "H.264 · 360p · 1 Mb/s", "H.264 360p 1M"),
    ("h264_360p_400k", "celebdf_robust__h264_360p_400k", "H.264 · 360p · 400 kb/s", "H.264 360p 400k"),
    ("vp8_360p_400k", "celebdf_robust__vp8_360p_400k", "VP8 · 360p · 400 kb/s", "VP8 360p 400k"),
    ("h264_360p_400k_15fps", "celebdf_robust__h264_360p_400k_15fps", "H.264 · 360p · 400 kb/s · 15 fps", "H.264 15 fps"),
    ("h264_180p_150k", "celebdf_robust__h264_180p_150k", "H.264 · 180p · 150 kb/s", "H.264 180p 150k"),
    ("lowlight_h264_360p_400k", "celebdf_robust__lowlight_h264_360p_400k", "Dark + noise · H.264 360p 400 kb/s", "Dark + noise"),
]
POLICIES = ["frame", "window2s", "cusum"]
T_LIST = ["0.25", "0.5", "1", "2", "3", "4", "6", "8", "10", "12"]


def rj(p: Path):
    with open(p, encoding="utf-8") as f:
        return json.load(f)


def wj(p: Path, obj, indent=None):
    p.parent.mkdir(parents=True, exist_ok=True)
    with open(p, "w", encoding="utf-8") as f:
        json.dump(obj, f, ensure_ascii=False, separators=(",", ":") if indent is None else None, indent=indent)


def msd(xs):
    xs = [float(x) for x in xs]
    return {"mean": st.fmean(xs), "std": (st.stdev(xs) if len(xs) > 1 else 0.0), "values": xs}


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--src", default=str(DEFAULT_SRC))
    a = ap.parse_args()
    src = Path(a.src)
    res = src / "03_experiments" / "results"
    if not (res / "e1_train").is_dir():
        sys.exit(f"Trained results not found under {res}")

    e3 = rj(res / "e3_streaming" / "report.json")
    summary = rj(src / "07_figures_tables" / "results_summary.json")
    prov = rj(res / "provenance.json")
    cfg = rj(res / "config.json")
    cfgs = [f"{b}-{g}" for b in BACKBONES for g in AUGS]

    # ------------------------------------------------------------------ per-run report
    runs = {}
    for b, bname in BACKBONES.items():
        for g in AUGS:
            for s in SEEDS:
                run = f"{bname}__{g}__s{s}"
                d = res / "e1_train" / run
                rep, hist = rj(d / "report.json"), rj(d / "history.json")
                if rep.get("smoke"):
                    sys.exit(f"{run} is a smoke run - refusing to use it")
                runs[run] = {
                    "run": run, "cfg": f"{b}-{g}", "backbone": bname, "aug": g, "seed": s,
                    "n_params": rep["n_params"], "train_minutes": rep["train_minutes"], "gpu": rep["gpu"],
                    "epochs": rep["args"]["epochs"], "lr": rep["args"]["lr"], "batch": rep["args"]["bs"],
                    "n_train_videos": rep["n_train_videos"], "n_val_videos": rep["n_val_videos"],
                    "best_epoch": rep["best"]["epoch"], "best_val_auc": rep["best"]["auc"],
                    "history": [{"epoch": h["epoch"], "train_loss": h["train_loss"], "val_auc": h["val_auc"],
                                 "val_acc": h["val_acc"]} for h in hist],
                    "val": {k: rep["results"]["val"][k] for k in ("auc", "ap", "eer", "acc", "f1", "ece")},
                    "test_orig": {k: rep["results"]["celebdf__orig"]["video_t05"][k]
                                  for k in ("auc", "ap", "eer", "acc", "bal_acc", "f1", "precision", "recall_fake", "fpr", "ece")},
                    "alarm_params": e3["runs"][run]["params"],
                    "auc": {ck: rep["results"][sn]["video"]["auc"] for ck, sn, _, _ in CONDS},
                }
    # ------------------------------------------------------------------ robustness / decisions
    robust = {}
    for c in cfgs:
        robust[c] = {}
        for ck, sn, _, _ in CONDS:
            rs = [runs[f"{BACKBONES[c.split('-')[0]]}__{c.split('-')[1]}__s{s}"] for s in SEEDS]
            pol = {}
            for p in POLICIES:
                rows = [e3["runs"][r["run"]]["sets"][sn]["policies"][p] for r in rs]
                pol[p] = {
                    "det_rate": msd([x["det_rate"] for x in rows]),
                    "far": msd([x["far"] for x in rows]),
                    "median_t": msd([x["median_t"] if x["median_t"] is not None else float("nan") for x in rows]),
                    "mean_t": msd([x["mean_t"] if x["mean_t"] is not None else float("nan") for x in rows]),
                    "n_fake": rows[0]["n_fake"], "n_real": rows[0]["n_real"],
                }
            auc_t = {t: msd([e3["runs"][r["run"]]["sets"][sn]["auc_vs_t"][t] for r in rs]) for t in T_LIST}
            robust[c][ck] = {"auc": msd([r["auc"][ck] for r in rs]), "policies": pol, "auc_vs_t": auc_t}
    gains = {}
    for b in BACKBONES:
        for ck, *_ in CONDS:
            sv = robust[f"{b}-std"][ck]["auc"]["values"]
            vv = robust[f"{b}-vc"][ck]["auc"]["values"]
            t = stats.ttest_ind(vv, sv, equal_var=False)
            boot = summary["bootstrap_vc_minus_std"].get(f"{b}|{ck}", {})
            gains[f"{b}|{ck}"] = {
                "mean_diff": st.fmean(vv) - st.fmean(sv), "welch_p": float(t.pvalue),
                "video_diff_seed0": boot.get("diff"), "video_ci_seed0": boot.get("ci"), "n_videos": boot.get("n"),
            }
    wj(OUT / "robustness.json", {
        "alpha": e3["alpha"], "conditions": [{"key": k, "label": l, "short": s} for k, _, l, s in CONDS],
        "configs": {c: {"backbone": BACKBONE_LABEL[c.split("-")[0]], "aug": c.split("-")[1], "aug_label": AUG_LABEL[c.split("-")[1]]} for c in cfgs},
        "robust": robust, "gains": gains, "t_list": [float(t) for t in T_LIST],
    })
    wj(OUT / "runs.json", runs)

    # ------------------------------------------------------------------ latency
    lat = {}
    for tag in ("colab", "local_cpu"):
        e = rj(res / "e4_latency" / f"{tag}.json")
        lat[tag] = {"host": e["host"], "processor": e.get("processor"), "cpu_count": e.get("cpu_count"),
                    "gpu": e.get("gpu"), "torch": e["torch"], "models": e["models"], "pipeline": e.get("pipeline")}
    wj(OUT / "latency.json", lat)

    # ------------------------------------------------------------------ replay (seed 0 of every configuration)
    total = 0
    for c in cfgs:
        run = f"{BACKBONES[c.split('-')[0]]}__{c.split('-')[1]}__s0"
        for ck, sn, _, _ in CONDS:
            rows = rj(res / "e1_train" / run / "scores" / f"{sn}.json")
            vids = []
            for r in rows:
                n = len(r["z"])
                if not (n == len(r["t"]) and n > 0):
                    sys.exit(f"bad score row {r['vid']} in {run}/{sn}")
                vids.append({"id": r["vid"].split("/")[-1], "label": int(r["label"]), "method": r["method"],
                             "t": [round(x, 3) for x in r["t"]], "z": [round(x, 2) for x in r["z"]],
                             "det": [int(x) for x in r["det"]]})
            wj(OUT / "replay" / f"{c}__{ck}.json", {"cfg": c, "run": run, "cond": ck, "params": runs[run]["alarm_params"], "videos": vids})
            total += len(vids)
    # ------------------------------------------------------------------ meta
    ds = summary["datasets"]["datasets"]["celebdf"]
    faces = summary["faces"]["celebdf__orig"]
    wj(OUT / "meta.json", {
        "title": "VeriCall: Toward Real-Time Deepfake Detection in Video Conferencing under Simulated Call-Channel Degradations",
        "dataset": {"name": "Celeb-DF v2", "n": ds["n"], "counts": ds["counts"], "robust_subset": ds["robust_subset"],
                    "note": ds["split"]},
        "faces": {"detector": faces["detector"], "detect_rate": faces["mean_detect_rate"], "n_videos": faces["n_videos"]},
        "training": {"epochs": cfg["epochs"], "seeds": cfg["seeds"], "backbones": cfg["backbones"], "augs": cfg["augs"]},
        "code_version": summary["datasets"].get("code_version"), "yunet_sha256": prov.get("yunet_sha256"),
        "alpha": e3["alpha"], "window_s": e3["window_s"], "sample_fps": 4,
        "n_replay_videos": total,
    })
    # figures from the paper
    for f in ("fig_robust.png", "fig_time_channels.png", "fig_time.png"):
        p = src / "07_figures_tables" / f
        if p.exists():
            shutil.copy2(p, HERE / "app" / "static" / "assets" / f)
    h = hashlib.sha256()
    for p in sorted(OUT.rglob("*.json")):
        h.update(p.read_bytes())
    print("OK  runs:", len(runs), " replay videos:", total, " data sha256:", h.hexdigest()[:16])


if __name__ == "__main__":
    main()
