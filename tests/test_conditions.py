"""Capture-condition checks (pop-up alert logic). Pure image arithmetic - no weights needed."""
import numpy as np
import pytest

pytest.importorskip("cv2")
from app import conditions as C


def textured(shape, level, seed=0):
    rng = np.random.default_rng(seed)
    return np.clip(level + rng.normal(0, 40, shape), 0, 255).astype(np.uint8)


def codes(frame, boxes, crop=None, face=True):
    q = C.measure(frame, boxes, crop)
    return {i["code"] for i in C.issues(q, face)}, q


def test_good_picture_has_no_issue():
    f = textured((480, 640, 3), 130)
    found, q = codes(f, [(220, 120, 200, 240)], f[120:360, 220:420])
    assert found == set() and C.reliability(C.issues(q, True)) == "good"


def test_dark_is_danger_and_poor():
    f = textured((480, 640, 3), 25)
    q = C.measure(f, [(220, 120, 200, 240)], f[120:360, 220:420])
    iss = C.issues(q, True)
    d = [i for i in iss if i["code"] == "dark"][0]
    assert d["level"] == "danger" and iss[0]["code"] == "dark"       # most severe first
    assert C.reliability(iss) == "poor"


def test_dim_and_overexposed():
    f = textured((480, 640, 3), 75)
    assert "dim" in codes(f, [(220, 120, 200, 240)], f[120:360, 220:420])[0]
    f = np.full((480, 640, 3), 252, np.uint8)
    assert "overexposed" in codes(f, [(220, 120, 200, 240)], f[120:360, 220:420])[0]


def test_blur_small_face_edge_and_two_faces():
    flat = np.full((480, 640, 3), 130, np.uint8)               # no detail -> zero Laplacian variance
    found, _ = codes(flat, [(220, 120, 200, 240)], flat[120:360, 220:420])
    assert "blurry" in found
    f = textured((480, 640, 3), 130)
    assert "face_small" in codes(f, [(300, 200, 50, 50)], f[200:250, 300:350])[0]
    assert "face_cut" in codes(f, [(0, 100, 200, 240)], f[100:340, 0:200])[0]
    found, q = codes(f, [(100, 100, 200, 240), (400, 120, 160, 200)], f[100:340, 100:300])
    assert "multi_face" in found and q["n_faces"] == 2
    # a tiny second detection (false positive) must not count as a second person
    assert codes(f, [(100, 100, 200, 240), (500, 20, 20, 20)], f[100:340, 100:300])[1]["n_faces"] == 1


def test_no_face_and_low_resolution():
    dark = textured((480, 640, 3), 20)
    q = C.measure(dark, [])
    iss = C.issues(q, face=False)
    assert {i["code"] for i in iss} >= {"no_face", "dark"} and "very dark" in iss[-1]["detail"] + iss[0]["detail"] + iss[1]["detail"]
    assert C.reliability(iss, face=False) == "unknown"
    small = textured((120, 160, 3), 130)
    assert "low_res" in {i["code"] for i in C.issues(C.measure(small, []), False)}


def test_video_summary_threshold():
    frames = [[{"code": "dark", "level": "danger"}]] * 3 + [[]] * 7 + [[{"code": "blurry", "level": "warn"}]]
    s = C.summarise(frames)
    assert [e["code"] for e in s] == ["dark"] and s[0]["frames"] == 3 and s[0]["share"] == round(3 / 11, 3)
    assert C.summarise([]) == []
