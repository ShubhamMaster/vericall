"""Live path tests. They use the weights of the *smoke* run of the research project (ResNet-18 trained on synthetic
clips) only to exercise the code path - they say nothing about detection quality."""
import json
import shutil
from pathlib import Path

import numpy as np
import pytest

pytest.importorskip("torch")
cv2 = pytest.importorskip("cv2")
data = pytest.importorskip("skimage.data")
from fastapi.testclient import TestClient

from app.main import create_app

SMOKE = Path(r"E:\Reaserch_Paper_work\VeriCall_Realtime_Deepfake_Detection\03_experiments\_smoke\weights\resnet18__std__s0.pt")
RUN = "resnet18__std__s0"
PAR = {"frame": {"tau": 1.0}, "window2s": {"tau": 1.0}, "cusum": {"k": 0.0, "h": 2.0}}
pytestmark = pytest.mark.skipif(not SMOKE.exists(), reason="smoke weights not on this machine")


@pytest.fixture(scope="module")
def client(tmp_path_factory):
    w = tmp_path_factory.mktemp("weights")
    shutil.copy(SMOKE, w / f"{RUN}.pt")
    app = create_app(weights_dir=w)
    app.state.engine.extra_params[RUN] = PAR
    return TestClient(app)


@pytest.fixture(scope="module")
def face_bgr():
    return cv2.cvtColor(data.astronaut(), cv2.COLOR_RGB2BGR)


def jpg(img):
    ok, buf = cv2.imencode(".jpg", img)
    assert ok
    return buf.tobytes()


def test_status_lists_usable_run(client):
    st = client.get("/api/live/status").json()
    assert st["available"] is True and any(r["run"] == RUN and r["usable"] for r in st["runs"])
    assert client.get("/api/health").json()["live_available"] is True


def test_image_with_face_and_without(client, face_bgr):
    r = client.post("/api/live/image", data={"run": RUN}, files={"file": ("a.jpg", jpg(face_bgr), "image/jpeg")})
    assert r.status_code == 200, r.text
    j = r.json()
    assert j["face"] is True and np.isfinite(j["z"]) and 0 <= j["p"] <= 1 and len(j["box"]) == 4
    blank = np.full((240, 320, 3), 127, np.uint8)
    j = client.post("/api/live/image", data={"run": RUN}, files={"file": ("b.jpg", jpg(blank), "image/jpeg")}).json()
    assert j["face"] is False and j["z"] is None


def test_bad_inputs(client):
    f = lambda name, b: client.post("/api/live/image", data={"run": RUN}, files={"file": (name, b, "image/png")})
    assert f("x.png", b"not an image").status_code == 422
    assert client.post("/api/live/image", data={"run": "nope__std__s0"}, files={"file": ("x.png", b"x", "image/png")}).status_code == 404
    assert client.post("/api/live/video", data={"run": RUN}, files={"file": ("x.exe", b"x", "application/octet-stream")}).status_code == 415
    assert client.post("/api/live/video", data={"run": RUN}, files={"file": ("x.mp4", b"garbage", "video/mp4")}).status_code == 422


def test_websocket_frames_and_reset(client, face_bgr):
    with client.websocket_connect(f"/ws/live?run={RUN}") as ws:
        assert ws.receive_json()["type"] == "ready"
        for _ in range(3):
            ws.send_bytes(jpg(face_bgr))
            m = ws.receive_json()
            assert m["type"] == "frame" and m["face"] is True and "cusum" in m and m["frame_w"] == face_bgr.shape[1]
        ws.send_bytes(jpg(np.full((200, 200, 3), 90, np.uint8)))
        assert ws.receive_json()["face"] is False
        ws.send_bytes(b"not a jpeg")
        assert ws.receive_json()["type"] == "error"
        ws.send_text(json.dumps({"type": "reset"}))
        assert ws.receive_json()["type"] == "reset"
        ws.send_text("{broken json")                       # must not kill the session
        ws.send_bytes(jpg(face_bgr))
        assert ws.receive_json()["type"] == "frame"


def test_video_analysis(client, face_bgr, tmp_path):
    path = tmp_path / "clip.avi"
    h, w = face_bgr.shape[:2]
    vw = cv2.VideoWriter(str(path), cv2.VideoWriter_fourcc(*"MJPG"), 8.0, (w, h))
    assert vw.isOpened()
    for _ in range(24):                                  # 3 s at 8 fps -> ~12 analysed frames at 4 fps
        vw.write(face_bgr)
    vw.release()
    r = client.post("/api/live/video", data={"run": RUN}, files={"file": ("clip.avi", path.read_bytes(), "video/x-msvideo")})
    assert r.status_code == 200, r.text
    j = r.json()
    assert j["frames"] >= 10 and j["scored"] == j["frames"] and j["windows"] and isinstance(j["any_alarm"], bool)


def test_conditions_reach_the_client(client, face_bgr):
    """The pop-up alerts are driven by `issues` / `quality` / `reliability` on every answer."""
    j = client.post("/api/live/image", data={"run": RUN}, files={"file": ("a.jpg", jpg(face_bgr), "image/jpeg")}).json()
    assert {"quality", "issues", "reliability"} <= set(j) and j["quality"]["frame_w"] == face_bgr.shape[1]
    dark = (face_bgr * 0.12).astype(np.uint8)                       # the same face, filmed in the dark
    j = client.post("/api/live/image", data={"run": RUN}, files={"file": ("d.jpg", jpg(dark), "image/jpeg")}).json()
    assert "dark" in {i["code"] for i in j["issues"]} or "no_face" in {i["code"] for i in j["issues"]}
    assert j["reliability"] in ("poor", "unknown")
    blank = np.full((240, 320, 3), 20, np.uint8)
    j = client.post("/api/live/image", data={"run": RUN}, files={"file": ("b.jpg", jpg(blank), "image/jpeg")}).json()
    assert {"no_face", "dark"} <= {i["code"] for i in j["issues"]} and j["reliability"] == "unknown"
    with client.websocket_connect(f"/ws/live?run={RUN}") as ws:
        assert ws.receive_json()["type"] == "ready"
        ws.send_bytes(jpg(blank))
        m = ws.receive_json()
        assert m["face"] is False and "no_face" in {i["code"] for i in m["issues"]} and m["quality"]["brightness"] < 60


def test_video_reports_conditions(client, face_bgr, tmp_path):
    path = tmp_path / "dark.avi"
    dark = (face_bgr * 0.12).astype(np.uint8)
    h, w = dark.shape[:2]
    vw = cv2.VideoWriter(str(path), cv2.VideoWriter_fourcc(*"MJPG"), 8.0, (w, h))
    for _ in range(24):
        vw.write(dark)
    vw.release()
    j = client.post("/api/live/video", data={"run": RUN}, files={"file": ("dark.avi", path.read_bytes(), "video/x-msvideo")}).json()
    assert j["issues"] and all({"code", "level", "title", "detail", "action", "share"} <= set(i) for i in j["issues"])
    assert j["reliability"] in ("poor", "unknown") and all("issues" in r for r in j["rows"])
