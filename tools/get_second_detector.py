"""Download the optional second detector ("AI-generated image" check) into weights/general_detector/.

    python tools/get_second_detector.py

Model: Ateeqq/ai-vs-human-image-detector (Hugging Face, Apache-2.0, SigLIP image classifier, labels ai / hum).
It is a THIRD-PARTY model - not trained in the VeriCall research project and not evaluated in the paper. Only three files are
fetched: config.json, preprocessor_config.json and model.safetensors (about 372 MB). The weights are in the safetensors
format, which cannot contain executable code. Needs: pip install "transformers>=4.51,<5" huggingface_hub
"""
from __future__ import annotations

import os
import sys
from pathlib import Path

REPO = "Ateeqq/ai-vs-human-image-detector"
REVISION = "main"
FILES = ("config.json", "preprocessor_config.json", "model.safetensors")
DEST = Path(__file__).resolve().parent.parent / "weights" / "general_detector"


def main() -> int:
    os.environ.setdefault("HF_HUB_DISABLE_TELEMETRY", "1")
    try:
        from huggingface_hub import hf_hub_download
    except ImportError:
        print("huggingface_hub is missing. Run: pip install huggingface_hub")
        return 1
    DEST.mkdir(parents=True, exist_ok=True)
    for name in FILES:
        print(f"fetching {name} ...", flush=True)
        hf_hub_download(REPO, name, revision=REVISION, local_dir=str(DEST))
    (DEST / "SOURCE.txt").write_text(
        f"repo: {REPO}\nrevision: {REVISION}\nlicense: Apache-2.0\n"
        "Third-party model; not part of the VeriCall paper. The model card reports 99.2 % accuracy on its own test set and "
        "notes that some users reported overfitting.\n", encoding="utf-8")
    size = sum(p.stat().st_size for p in DEST.glob("*") if p.is_file()) / 1e6
    print(f"OK  {DEST}  ({size:.0f} MB)")
    return 0


if __name__ == "__main__":
    sys.exit(main())
