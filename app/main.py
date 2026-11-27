"""VeriCall Studio - FastAPI application (API + single-page frontend)."""
from __future__ import annotations

import asyncio
import json
import os
import tempfile
import time
from pathlib import Path
from typing import Optional

import numpy as np
from fastapi import FastAPI, File, Form, HTTPException, Query, UploadFile, WebSocket, WebSocketDisconnect
from fastapi.responses import FileResponse, JSONResponse
from fastapi.staticfiles import StaticFiles

from . import rules, second as second_mod
from .live import LiveEngine
from .store import DataStore

ROOT = Path(__file__).resolve().parent.parent
STATIC = Path(__file__).resolve().parent / "static"
MAX_UPLOAD_MB = 100
VIDEO_EXT = {".mp4", ".avi", ".mov", ".mkv", ".webm", ".m4v"}
IMAGE_EXT = {".jpg", ".jpeg", ".png", ".bmp", ".webp"}


def _clean(o):
    """NaN/inf are not valid JSON - turn them into null before they reach the browser."""
    if isinstance(o, float):
        return o if np.isfinite(o) else None
    if isinstance(o, dict):
        return {k: _clean(v) for k, v in o.items()}
    if isinstance(o, (list, tuple)):
        return [_clean(v) for v in o]
    return o


class CleanJSON(JSONResponse):
    def render(self, content) -> bytes:
        return json.dumps(_clean(content), ensure_ascii=False, separators=(",", ":"), allow_nan=False).encode("utf-8")


def create_app(weights_dir: Optional[Path] = None, data_dir: Optional[Path] = None) -> FastAPI:
    app = FastAPI(title="VeriCall Studio", version="1.0.0", default_response_class=CleanJSON,
                  description="Real-time deepfake detection for video conferencing - trained-results explorer and live detector.")
    store = DataStore(data_dir) if data_dir else DataStore()
    wdir = Path(weights_dir or os.environ.get("VERICALL_WEIGHTS") or ROOT / "weights")
    wdir.mkdir(parents=True, exist_ok=True)
    engine = LiveEngine(wdir, store.runs)
    app.state.store, app.state.engine = store, engine

    @app.middleware("http")
    async def no_cache(request, call_next):
        resp = await call_next(request)
        if not request.url.path.startswith("/api"):
            resp.headers["Cache-Control"] = "no-cache"
        return resp

    def nf(e: Exception):
        return HTTPException(status_code=404, detail=str(e).strip("'\""))

    # ------------------------------------------------------------------ read-only results
    @app.get("/api/health")
    def health():
        st = engine.status()
        return {"status": "ok", "live_available": st["available"], "replay_videos": store.meta["n_replay_videos"],
                "code_version": store.meta.get("code_version")}

    @app.get("/api/meta")
    def meta():
        return store.meta

    @app.get("/api/robustness")
    def robustness():
        return store.robustness

    @app.get("/api/runs")
    def runs():
        return store.runs

    @app.get("/api/latency")
    def latency():
        return store.latency

    # ------------------------------------------------------------------ replay of stored per-frame logits
    @app.get("/api/replay/videos")
    def replay_videos(cfg: str, cond: str = "orig", label: Optional[int] = Query(None, ge=0, le=1),
                      limit: int = Query(500, ge=1, le=1000), offset: int = Query(0, ge=0)):
        try:
            return store.video_list(cfg, cond, label, limit, offset)
        except KeyError as e:
            raise nf(e)

    @app.get("/api/replay/trace")
    def replay_trace(cfg: str, vid: str, cond: str = "orig"):
        try:
            return store.video_trace(cfg, cond, vid)
        except KeyError as e:
            raise nf(e)

    @app.get("/api/replay/evaluate")
    def replay_evaluate(cfg: str, cond: str = "orig", policy: str = "cusum"):
        if policy not in rules.POLICIES:
            raise HTTPException(422, f"policy must be one of {list(rules.POLICIES)}")
        try:
            return store.evaluate(cfg, cond, policy)
        except KeyError as e:
            raise nf(e)

    # ------------------------------------------------------------------ live inference (needs the trained weights)
    @app.get("/api/live/status")
    def live_status():
        return engine.status()

    def _need_engine(run: str):
        st = engine.status()
        if not st["available"]:
            raise HTTPException(503, st["message"])
        ok = {r["run"] for r in st["runs"] if r["usable"]}
        if run not in ok:
            raise HTTPException(404, f"run {run!r} not available; usable: {sorted(ok)}")

    @app.post("/api/live/video")
    async def live_video(file: UploadFile = File(...), run: str = Form(...)):
        _need_engine(run)
        ext = Path(file.filename or "").suffix.lower()
        if ext not in VIDEO_EXT:
            raise HTTPException(415, f"unsupported file type {ext!r}; use one of {sorted(VIDEO_EXT)}")
        fd, tmp = tempfile.mkstemp(suffix=ext)
        size = 0
        try:
            with os.fdopen(fd, "wb") as f:
                while chunk := await file.read(1 << 20):
                    size += len(chunk)
                    if size > MAX_UPLOAD_MB << 20:
                        raise HTTPException(413, f"file larger than {MAX_UPLOAD_MB} MB")
                    f.write(chunk)
            try:
                return await asyncio.to_thread(engine.analyse_video, run, tmp)
            except ValueError as e:
                raise HTTPException(422, str(e))
        finally:
            try:
                os.remove(tmp)
            except OSError:
                pass

    @app.post("/api/live/image")
    async def live_image(file: UploadFile = File(...), run: str = Form(...)):
        _need_engine(run)
        import cv2
        data = await file.read()
        if len(data) > 20 << 20:
            raise HTTPException(413, "image larger than 20 MB")
        img = cv2.imdecode(np.frombuffer(data, np.uint8), cv2.IMREAD_COLOR)
        if img is None:
            raise HTTPException(422, "could not decode the image")
        r = await asyncio.to_thread(engine.score, run, img, True)
        return {**r, "run": run, "ai_flag_at": second_mod.FLAG_AT, "ai_min_sharp": second_mod.MIN_SHARP, "note": "Single frame: the paper's decisions use a CUSUM over several frames."}

    @app.websocket("/ws/live")
    async def ws_live(ws: WebSocket, run: str = ""):
        await ws.accept()
        st = engine.status()
        usable = {r["run"] for r in st["runs"] if r["usable"]}
        if not st["available"] or run not in usable:
            await ws.send_json({"type": "error", "message": st["message"] if not st["available"] else f"unknown run {run!r}"})
            await ws.close(code=1008)
            return
        import cv2
        dec = engine.new_decider(run)
        t_start = time.monotonic()
        n_frames, ai_hist = 0, []        # second detector: every EVERY-th frame, verdict over the last 8 checks
        await ws.send_json({"type": "ready", "run": run, "params": engine.params_for(run), "detector": st["detector"],
                            "second": st["second"]})
        try:
            while True:
                msg = await ws.receive()
                if msg.get("type") == "websocket.disconnect":
                    break
                if msg.get("text") is not None:
                    try:
                        cmd = json.loads(msg["text"])
                    except ValueError:
                        continue
                    if cmd.get("type") == "reset":
                        dec = engine.new_decider(run)
                        t_start = time.monotonic()
                        n_frames, ai_hist = 0, []
                        await ws.send_json({"type": "reset"})
                    continue
                data = msg.get("bytes")
                if not data or len(data) > 8 << 20:
                    await ws.send_json({"type": "error", "message": "empty or oversized frame"})
                    continue
                img = cv2.imdecode(np.frombuffer(data, np.uint8), cv2.IMREAD_COLOR)
                if img is None:
                    await ws.send_json({"type": "error", "message": "frame could not be decoded"})
                    continue
                t = time.monotonic() - t_start
                r = await asyncio.to_thread(engine.score, run, img, n_frames % second_mod.EVERY == 0)
                n_frames += 1
                if r.get("ai"):
                    ai_hist = (ai_hist + [r["ai"]])[-8:]
                ai_ps = [a["p"] for a in ai_hist if a["usable"]]
                out = {"type": "frame", "t": round(t, 2), "face": r["face"], "box": r["box"], "ms": round(r["ms"], 1),
                       "frame_w": img.shape[1], "frame_h": img.shape[0], "quality": r["quality"], "issues": r["issues"],
                       "reliability": r["reliability"],
                       "ai": {**second_mod.verdict(ai_ps, len(ai_hist) - len(ai_ps)), "sharp": ai_hist[-1]["sharp"],
                              "fresh": bool(r.get("ai"))} if ai_hist else None}
                if r["face"]:
                    u = dec.update(t, r["z"])
                    out.update(z=round(r["z"], 3), p=round(r["p"], 4), cusum=round(u["s"], 3), alarm=u["alarm"],
                               alarm_t=u["alarm_t"], window_t=round(u["window_t"], 1), closed_window=u["closed_window"])
                await ws.send_json(out)
        except WebSocketDisconnect:
            pass

    # ------------------------------------------------------------------ frontend
    @app.get("/", include_in_schema=False)
    def index():
        return FileResponse(STATIC / "index.html")

    app.mount("/static", StaticFiles(directory=STATIC), name="static")
    return app


app = create_app()
