"""Capture-condition checks: *why* a detector verdict may not be trustworthy.

The paper shows that a detector tuned on clean video fails silently on poor channels (dark stream: about 17 % of fakes
flagged with frozen thresholds, against about 99.9 % at original quality), and the model sees only the largest face of a
frame. This module measures the simple things a user can fix - light, blur, face size, number of faces, framing - and turns
them into issues that the app shows as pop-up alerts.

The thresholds are engineering heuristics, NOT values fitted to the paper's data; they are listed in ``TH`` so they can be
adjusted in one place. Each issue is a dict: ``code, level (warn|danger), title, detail, action``.
"""
from __future__ import annotations

from typing import Optional, Sequence

TH = {
    "dark": 60.0,        # mean luma (0-255) of the face region below which the picture is "too dark"
    "dim": 85.0,         # below this: "dim"
    "bright": 205.0,     # above this (or many clipped pixels): "over-exposed"
    "burn_frac": 0.25,   # share of face pixels that are clipped white
    "blur": 30.0,        # variance of the Laplacian of the 224 px face crop below which it is "blurry"
    "face_px": 80,       # face side in pixels of the sent frame below which the face is "too small"
    "frame_min": 180,    # shorter side of the frame (the paper tested down to 180p)
    "edge": 0.02,        # face closer to the frame border than this share of its own size -> cut off
    "second_face": 0.2,  # a second face counts if its area is at least this share of the largest face
    # flat-colour drawing / 2-D cartoon check: (share of pixels without gradient, share covered by the 8 commonest colours)
    "flat_face": (0.60, 0.75),    # measured on the face region
    "flat_frame": (0.80, 0.90),   # measured on the whole frame when no face was found (stricter)
}
SEVERITY = {"info": 0, "warn": 1, "danger": 2}
# share of sampled frames in which an issue must occur before a video summary reports it
SUMMARY_MIN_SHARE = 0.25


def measure(frame, boxes: Sequence, crop=None) -> dict:
    """Numbers describing the picture. `boxes` are (x, y, w, h) sorted by area, largest first (may be empty)."""
    import cv2
    h, w = frame.shape[:2]
    g = cv2.cvtColor(frame, cv2.COLOR_BGR2GRAY)
    q: dict = {"frame_w": int(w), "frame_h": int(h), "n_faces": 0, "face_px": None, "brightness": None,
               "burn": None, "sharpness": None, "edge": None, "flat": None, "top8": None, "edges": None}
    region = g
    if len(boxes):
        x, y, bw, bh = [float(v) for v in boxes[0]]
        x0, y0, x1, y1 = max(0, int(x)), max(0, int(y)), min(w, int(x + bw)), min(h, int(y + bh))
        if x1 > x0 and y1 > y0:
            region = g[y0:y1, x0:x1]
        side = max(bw, bh)
        area = bw * bh
        q["n_faces"] = sum(1 for b in boxes if b[2] * b[3] >= TH["second_face"] * area)
        q["face_px"] = round(float(side), 1)
        q["edge"] = round(float(min(x, y, w - (x + bw), h - (y + bh)) / max(side, 1.0)), 3)
    q["brightness"] = round(float(region.mean()), 1)
    q["burn"] = round(float((region >= 250).mean()), 3)
    q["flat"], q["top8"], q["edges"] = _style(region if len(boxes) else g, frame, boxes)
    if crop is not None:
        q["sharpness"] = round(float(cv2.Laplacian(cv2.cvtColor(crop, cv2.COLOR_BGR2GRAY), cv2.CV_64F).var()), 1)
    return q


def _style(_gray_region, frame, boxes):
    """Flat-colour statistics of the face region (or the whole frame): real camera pictures have shading and noise
    everywhere; flat-filled drawings / 2-D cartoons do not. Shaded 3-D or photo-realistic animation is NOT caught."""
    import cv2
    import numpy as np
    h, w = frame.shape[:2]
    img = frame
    if len(boxes):
        x, y, bw, bh = [int(v) for v in boxes[0]]
        x0, y0, x1, y1 = max(0, x), max(0, y), min(w, x + bw), min(h, y + bh)
        if x1 > x0 and y1 > y0:
            img = frame[y0:y1, x0:x1]
    r = cv2.resize(img, (128, 128), interpolation=cv2.INTER_AREA)
    g = cv2.cvtColor(r, cv2.COLOR_BGR2GRAY).astype(np.float32)
    mag = np.sqrt(cv2.Sobel(g, cv2.CV_32F, 1, 0, ksize=3) ** 2 + cv2.Sobel(g, cv2.CV_32F, 0, 1, ksize=3) ** 2) / 4.0
    q = (r >> 4).astype(np.int32)
    cnt = np.bincount(((q[..., 0] << 8) | (q[..., 1] << 4) | q[..., 2]).ravel(), minlength=4096)
    return (round(float((mag < 2.0).mean()), 3), round(float(np.sort(cnt)[-8:].sum() / cnt.sum()), 3),
            round(float((mag > 40).mean()), 3))


def _issue(code, level, title, detail, action):
    return {"code": code, "level": level, "title": title, "detail": detail, "action": action}


def issues(q: dict, face: bool) -> list:
    """Problems found in one frame, most severe first."""
    out = []
    b = q.get("brightness")
    dark = b is not None and b < TH["dark"]
    if not face:
        out.append(_issue(
            "no_face", "warn", "No face found",
            "The picture is very dark, so no face could be found." if dark else
            "The detector needs one visible, mostly frontal face. This frame is skipped, so it adds no evidence.",
            "Face the camera and keep your whole face in view."))
    if dark:
        out.append(_issue(
            "dark", "danger", "Video is too dark - detection unreliable",
            f"Brightness is {b:.0f} of 255. In the paper's dark test stream the best augmented model flagged only about "
            "17 % of fakes with its frozen threshold (about 99.9 % at original quality). A fake can pass unnoticed.",
            "Switch on a light in front of you or face a window. Do not sit with the light behind you."))
    elif b is not None and b < TH["dim"]:
        out.append(_issue(
            "dim", "warn", "Lighting is dim",
            f"Brightness is {b:.0f} of 255. Accuracy falls in low light (the paper's dark channel was its hardest case).",
            "Add more light on the face."))
    elif b is not None and (b > TH["bright"] or (q.get("burn") or 0) > TH["burn_frac"]):
        out.append(_issue(
            "overexposed", "warn", "Face is over-exposed or in glare",
            f"Brightness is {b:.0f} of 255 and {(q.get('burn') or 0) * 100:.0f} % of the face is clipped white. "
            "Strong light washes out detail on the face.",
            "Move away from direct light or reduce the screen brightness."))
    if face:
        px, edge, s = q.get("face_px"), q.get("edge"), q.get("sharpness")
        if q.get("n_faces", 1) >= 2:
            out.append(_issue(
                "multi_face", "warn", f"{q['n_faces']} faces in view",
                "Only the largest face is analysed. A fake in the background would not be checked.",
                "Check one person at a time, and make sure the person to verify is the largest face."))
        if px is not None and px < TH["face_px"]:
            out.append(_issue(
                "face_small", "warn", "Face is too small",
                f"The face is only {px:.0f} px wide and is enlarged to 224 px before analysis, which hides the fine detail.",
                "Move closer to the camera or zoom in."))
        if edge is not None and edge < TH["edge"]:
            out.append(_issue(
                "face_cut", "warn", "Face is at the edge of the frame",
                "Part of the face may be cut off, so the crop the model sees is incomplete.",
                "Centre the face in the picture."))
        if s is not None and s < TH["blur"]:
            out.append(_issue(
                "blurry", "warn", "Picture is blurry",
                f"Sharpness score {s:.0f} (below {TH['blur']:.0f}). Blur removes fine detail, so the result may be unreliable.",
                "Clean the lens, hold still, or improve the lighting so the camera can focus."))
    flat, top8 = q.get("flat"), q.get("top8")
    lim = TH["flat_face"] if face else TH["flat_frame"]
    if (flat is not None and top8 is not None and not dark and flat >= lim[0] and top8 >= lim[1]
            and (face or (q.get("edges") or 0) >= 0.03)):
        out.append(_issue(
            "animated", "danger", "Looks like animation or a drawing",
            f"{flat * 100:.0f} % of the {'face' if face else 'picture'} is flat colour without camera shading or noise. "
            "The face-swap model was trained on real camera faces only, so its score means nothing for drawn or animated "
            "content.",
            "Do not rely on the face-swap verdict for this video; verify it another way."))
    if min(q["frame_w"], q["frame_h"]) < TH["frame_min"]:
        out.append(_issue(
            "low_res", "warn", "Very low resolution",
            f"The frame is {q['frame_w']}x{q['frame_h']} px. The paper measured accuracy down to 180p video; "
            "below that the result is unknown.",
            "Use a higher video quality setting."))
    out.sort(key=lambda i: -SEVERITY[i["level"]])
    return out


def reliability(found: Sequence[dict], face: bool = True) -> str:
    """good | reduced | poor | unknown - how far a 'no alarm' answer can be trusted."""
    if not face:
        return "unknown"
    if any(i["level"] == "danger" for i in found) or sum(1 for i in found if i["level"] == "warn") >= 2:
        return "poor"
    return "reduced" if found else "good"


def summarise(per_frame: Sequence[Sequence[dict]], min_share: float = SUMMARY_MIN_SHARE) -> list:
    """Video summary: issues that occur in at least `min_share` of the sampled frames, with their share."""
    n = len(per_frame)
    if not n:
        return []
    seen: dict = {}
    for frame_issues in per_frame:
        for i in frame_issues:
            e = seen.setdefault(i["code"], {**i, "frames": 0})
            e["frames"] += 1
    out = []
    for e in seen.values():
        e["share"] = round(e["frames"] / n, 3)
        if e["share"] >= min_share:
            out.append(e)
    out.sort(key=lambda e: (-SEVERITY[e["level"]], -e["share"]))
    return out
