# VeriCall Studio

Final-year project: a web application around the **VeriCall** research system – *Toward Real-Time Deepfake Detection in
Video Conferencing under Simulated Call-Channel Degradations*. Everything in the dashboard is read from the trained Colab
run (code version 2026-11-23a, Celeb-DF v2, 12 trained models); nothing is invented.

| Page | What it does | Needs weights? |
|---|---|---|
| **Overview** | Headline results, pipeline, caveats | no |
| **Monitor** | Replays 10 616 stored per-frame model outputs (4 configurations × 7 channels) through the frozen alarm rule (CUSUM / 2-s mean / single frame) at call speed; blind mode; live confusion matrix over the whole test set | no |
| **Robustness** | Standard vs call-channel training over 7 channels, 3 seeds, Welch p-values, bootstrap CIs, fixed-threshold decisions, AUC vs observation time | no |
| **Speed** | Latency per model / thread count (laptop CPU and Colab), per-frame budget (250 ms at 4 fps) | no |
| **Live** | Webcam (WebSocket, 4 fps), video upload, image scoring with the trained network, **pop-up alerts** and live call-condition panel | **yes** |
| **Paper** | Problem, method, data, limitations, all 12 runs, paper figures | no |

## Run it

```powershell
cd "E:\Final Year Projects\Hrushikesh Hire\VeriCall_Studio"
pip install -r requirements.txt
python -m uvicorn app.main:app --port 8765        # or double-click run.bat
```
Open <http://localhost:8765>. API documentation: <http://localhost:8765/docs>.

## Enable live detection (trained weights)

The results zip you supplied contains scores, metrics and latency – **not the network weights**; the Colab notebook saved those
to Google Drive (`MyDrive/VeriCall/weights/<run>.pt`). Copy e.g. `mobilenet_v3_large__vc__s0.pt` into `weights/` and press
*Check again* on the Live page (no restart). Optional: `face_detection_yunet_2023mar.onnx` in the same folder (the detector of the paper;
otherwise OpenCV Haar cascade is used). A model you trained yourself needs a `<run>.params.json` with its frozen parameters
(`{"frame":{"tau":..},"window2s":{"tau":..},"cusum":{"k":..,"h":..}}`, from `results/e3_streaming/report.json`).

## Design notes (useful for the viva)

* **Data flow:** `tools/build_data.py` reads the primary result files of the research project (`report.json`, `scores/*.json`,
  E3 streaming report, E4 latency) → compact JSON in `app/data/` → FastAPI (`app/store.py`, `app/rules.py`) → vanilla-JS single-page app with
  dependency-free SVG charts (works offline, no CDN). Re-run `python tools/build_data.py` if the research results change.
* **Alarm rules** (`app/rules.py`) re-implement the research code; a test replays all 28 (configuration × channel) sets × 3 rules and requires
  detection / false-alarm rates equal to the Colab E3 report (±1 pt, the only difference being 2-decimal rounding of stored logits).
* **Live engine** (`app/live.py`) mirrors the research preprocessing (largest face → 1.3× square crop → 224 px → ImageNet normalisation → logit).
  A live stream is cut into 12-second windows, the clip length the 5 % false-alarm budget was tuned for.
* **Pop-up alerts** (`app/conditions.py`, `static/js/alerts.js`): every analysed frame is also checked for the conditions the paper shows make the
  detector unreliable or blind – dark / dim / over-exposed picture, blur, face too small or cut off, more than one face (only the largest is analysed),
  very low resolution, no face. Problems appear as pop-up cards (info / warning / danger) after 3 consecutive frames and disappear when fixed; a
  **"Possible deepfake detected"** dialog (with what-to-do steps) must be acknowledged; camera blocked / not found / busy, lost server connection and
  failed uploads each get their own dialog. A "no alarm" verdict under poor conditions is shown as *"No alert – but conditions are poor"*.
  An alert log with sound switch and CSV export is on the Live page. The thresholds are engineering heuristics (`conditions.TH`), not values fitted to the paper.
* **AI-generated / animated video** (`app/second.py`, `tools/get_second_detector.py`): the trained VeriCall networks only know Celeb-DF face
  swaps and cannot judge fully AI-generated or animated video. What the app does about it:
  * a flat-colour check (`conditions._style`) raises the pop-up *"Looks like animation or a drawing"* for flat 2-D drawings and cartoons; shaded 3-D or
    photo-realistic AI video is **not** recognised by it;
  * an optional **second detector** (third-party open model Ateeqq/ai-vs-human-image-detector, SigLIP, Apache-2.0, run on the whole frame once per
    second) is built in but **switched off by default**: in a local check on 8 real photos it was correct on 7 originals, yet after ordinary MPEG-4
    video compression it scored 3 of the 8 as "AI" (0.97-1.00), after JPEG quality 75 4 of 8, and slight blur had the same effect. No AI-generated
    test video was available, so its hit rate is unmeasured. Start the server with `VERICALL_SECOND=1` to try it (labelled *experimental*).
  * the honest fix is to retrain the VeriCall model with AI-generated and animated video added, and to measure it on such video.
* **Errors handled:** missing weights (503 with instructions), unknown run / video / channel (404), bad file type (415), oversize upload (413),
  undecodable image/video (422), camera denied / absent, WebSocket drop, no face in frame, NaN-free JSON.
* **Tests:** `python -m pytest tests -q` (38 tests: rules, API, paper-number reproduction, live path incl. WebSocket and video upload, capture-condition alerts, second detector).
  The live tests borrow the *smoke* weights of the research project (ResNet-18 on synthetic clips) to exercise the code path only.

## What the results do and do not show (from the paper)

* In-dataset only (Celeb-DF v2). Test and training share identities and source footage, so ≈99.9 % AUC at original quality is an **upper bound**.
* Channels are **simulated** (H.264 / VP8 encodes, 180p, darkening + noise), not captured calls.
* On poor channels a detector tuned on clean video fails silently: with frozen thresholds the augmented MobileNetV3-Large flags about 99.9 % of fakes at
  original quality but about 17 % on the dark stream. AUC hides this.
* A detector is a decision aid. A flag should trigger a second check, not an accusation.

## Layout

```
app/            FastAPI app (main.py, rules.py, store.py, live.py), data/ (built), static/ (frontend)
tools/          build_data.py  - regenerates app/data from the research project
tests/          pytest suite
weights/        put <run>.pt (and optionally the YuNet .onnx) here
```
