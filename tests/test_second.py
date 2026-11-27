"""Second detector (third-party 'AI-generated image' check) and the flat-colour animation check."""
import shutil
from pathlib import Path

import numpy as np
import pytest

cv2 = pytest.importorskip("cv2")
from app import conditions as C
from app import second as S

ROOT = Path(__file__).resolve().parent.parent
INSTALLED = S.GeneralDetector(ROOT / "weights").installed()


def test_verdict_states():
    assert S.verdict([])["state"] == "wait" and S.verdict([])["flag"] is False
    assert S.verdict([0.9, 0.95])["state"] == "wait"                      # too few frames: never flag on 2 frames
    v = S.verdict([0.9, 0.8, 0.7])
    assert v["flag"] is True and v["state"] == "flag" and abs(v["mean_p"] - 0.8) < 1e-9
    assert S.verdict([0.1, 0.2, 0.9])["state"] == "clear"                 # mean below the alert level
    assert S.verdict([], skipped=5)["state"] == "soft"                    # nothing sharp enough to judge
    assert S.verdict([0.9], skipped=4)["state"] == "soft"


def test_sharpness_and_missing_model(tmp_path):
    rng = np.random.default_rng(0)
    sharp = rng.integers(0, 255, (360, 640, 3)).astype(np.uint8)
    assert S.frame_sharpness(sharp) > S.MIN_SHARP > S.frame_sharpness(cv2.GaussianBlur(sharp, (0, 0), 8))
    d = S.GeneralDetector(tmp_path)
    st = d.status()
    assert d.installed() is False and st["available"] is False and "get_second_detector" in st["message"]


def drawn_face():
    im = np.full((480, 640, 3), (230, 200, 160), np.uint8)
    cv2.circle(im, (320, 240), 150, (180, 210, 255), -1)
    cv2.circle(im, (320, 240), 150, (0, 0, 0), 4)
    for cx in (265, 375):
        cv2.circle(im, (cx, 200), 22, (255, 255, 255), -1)
        cv2.circle(im, (cx, 200), 10, (0, 0, 0), -1)
    cv2.ellipse(im, (320, 300), (60, 30), 0, 0, 180, (60, 60, 200), -1)
    return im


def test_animation_check_flags_flat_drawings_only():
    d = drawn_face()
    box = [(170, 90, 300, 300)]
    assert "animated" in {i["code"] for i in C.issues(C.measure(d, box, d[90:390, 170:470]), True)}
    assert "animated" in {i["code"] for i in C.issues(C.measure(d, []), False)}            # also without a detected face
    data = pytest.importorskip("skimage.data")
    photo = cv2.cvtColor(data.astronaut(), cv2.COLOR_RGB2BGR)
    fbox = [(160, 60, 150, 150)]
    for img in (photo, cv2.imdecode(cv2.imencode(".jpg", photo, [cv2.IMWRITE_JPEG_QUALITY, 8])[1], 1),      # heavy compression
                cv2.GaussianBlur(photo, (0, 0), 5), (photo * 0.15).astype(np.uint8)):                       # blur, darkness
        assert "animated" not in {i["code"] for i in C.issues(C.measure(img, fbox, img[60:210, 160:310]), True)}
        assert "animated" not in {i["code"] for i in C.issues(C.measure(img, []), False)}


@pytest.mark.skipif(not INSTALLED, reason="second detector not downloaded (python tools/get_second_detector.py)")
def test_second_detector_runs_and_soft_frames_are_not_judged(monkeypatch):
    pytest.importorskip("transformers")
    monkeypatch.setenv("VERICALL_SECOND", "1")
    data = pytest.importorskip("skimage.data")
    d = S.GeneralDetector(ROOT / "weights")
    photo = cv2.cvtColor(data.coffee(), cv2.COLOR_RGB2BGR)
    r = d.score(photo)
    assert 0.0 <= r["p"] <= 1.0 and r["usable"] is True and r["p"] < S.FLAG_AT          # a sharp real photo is not flagged
    assert d.score(cv2.GaussianBlur(photo, (0, 0), 6))["usable"] is False               # blur -> skipped, not "AI"
    assert d.status()["available"] is True


@pytest.mark.skipif(not INSTALLED, reason="second detector not downloaded")
def test_api_reports_second_detector(tmp_path, monkeypatch):
    pytest.importorskip("transformers")
    monkeypatch.setenv("VERICALL_SECOND", "1")
    data = pytest.importorskip("skimage.data")
    from fastapi.testclient import TestClient
    from app.main import create_app
    smoke = Path(r"E:\Reaserch_Paper_work\VeriCall_Realtime_Deepfake_Detection\03_experiments\_smoke\weights\resnet18__std__s0.pt")
    if not smoke.exists():
        pytest.skip("smoke weights not on this machine")
    shutil.copy(smoke, tmp_path / "resnet18__std__s0.pt")
    (tmp_path / S.DIRNAME).mkdir()
    for f in S.FILES:
        try:
            (tmp_path / S.DIRNAME / f).hardlink_to(ROOT / "weights" / S.DIRNAME / f)
        except OSError:
            shutil.copy(ROOT / "weights" / S.DIRNAME / f, tmp_path / S.DIRNAME / f)
    app = create_app(weights_dir=tmp_path)
    app.state.engine.extra_params["resnet18__std__s0"] = {"frame": {"tau": 1.0}, "window2s": {"tau": 1.0}, "cusum": {"k": 0.0, "h": 2.0}}
    c = TestClient(app)
    assert c.get("/api/live/status").json()["second"]["available"] is True
    img = cv2.cvtColor(data.astronaut(), cv2.COLOR_RGB2BGR)
    j = c.post("/api/live/image", data={"run": "resnet18__std__s0"}, files={"file": ("a.jpg", cv2.imencode(".jpg", img)[1].tobytes(), "image/jpeg")}).json()
    assert j["ai"] is not None and 0 <= j["ai"]["p"] <= 1 and "usable" in j["ai"] and j["ai_flag_at"] == S.FLAG_AT
    with c.websocket_connect("/ws/live?run=resnet18__std__s0") as ws:
        assert ws.receive_json()["second"]["available"] is True
        got = []
        for _ in range(5):                                  # frames 0 and 4 are checked by the second detector
            ws.send_bytes(cv2.imencode(".jpg", img)[1].tobytes())
            got.append(ws.receive_json())
        assert got[0]["ai"]["fresh"] is True and got[1]["ai"]["fresh"] is False and got[4]["ai"]["fresh"] is True
        assert got[4]["ai"]["frames"] + got[4]["ai"]["skipped"] == 2


@pytest.mark.skipif(not INSTALLED, reason="second detector not downloaded")
def test_second_detector_is_off_by_default(monkeypatch):
    """It failed the local false-alarm check, so nothing may use it unless the user switches it on."""
    monkeypatch.delenv("VERICALL_SECOND", raising=False)
    st = S.GeneralDetector(ROOT / "weights").status()
    assert st["available"] is False and st["installed"] is True and "switched off" in st["message"]
    from app.live import LiveEngine
    assert LiveEngine(ROOT / "weights", {}).score_second(np.zeros((64, 64, 3), np.uint8)) is None
