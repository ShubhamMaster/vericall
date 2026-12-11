# VeriCall Studio - demo video

`VeriCall_Demo_Video.mp4` (about 60 s, 1280x720, H.264 + AAC, Windows SAPI voice "Zira") is a real screen recording of the
project run from source (`E:\Final Year Projects\Pushkar Ingale\VeriCall_Studio`, unmodified), driven by Playwright/Chromium.
`VeriCall_Demo_Video.narration.txt` is the timed voice-over; `screenshots/` has four 1280x720 PNGs of the running app for the poster.

## What the video shows
1. Title card (4 s).
2. Overview: pipeline, AUC 99.89-99.99 % at original quality (flagged as an in-dataset upper bound), cost of 360p codecs, dark+noise 86.5 % -> 93.5 % AUC, 19 ms per face.
3. Monitor: stored per-frame model outputs (MobileNetV3-Large, call-channel training, original quality) replayed through the frozen CUSUM alarm rule at 1x speed on a manipulated clip (`id17_id2_0007`; ALERT since 1.0 s), then a genuine clip (`id1_0001`, 4x speed; no alert, "true negative").
4. Robustness: standard vs call-channel training over 7 channels (MobileNetV3-Large).
5. Speed: classifier latency per model/thread count vs the 250 ms frame budget.
6. Live page ("Live engine ready", the page's own list of what the detector cannot check) - closing card (5 s).

## Start the app and re-run
```powershell
cd "E:\Final Year Projects\Pushkar Ingale\VeriCall_Studio"
pip install -r requirements.txt            # already satisfied on this PC
python -m uvicorn app.main:app --port 8765
# in a second terminal
cd "E:\Reaserch_Paper_work\VeriCall_Realtime_Deepfake_Detection\FINAL_PAPER\7_Demo_Video"
python -X utf8 make_demo.py                # screenshots + video (about 2 min); `make_demo.py shots` = screenshots only
```
Needs Playwright + Chromium, Windows SAPI and imageio-ffmpeg, plus the toolkit `E:\Reaserch_Paper_work\_tools\demo_video.py`
(a backwards-compatible `Demo.prepare()` method was added there to pre-synthesise narration). Temporary files go to `_work/`.

## Limits
- The Monitor replays stored Colab model outputs (as the app says); it is not new inference. Numbers are quoted only as the app displays them (Celeb-DF v2, simulated call channels, in-dataset).
- Live inference on webcam/video/image was NOT demonstrated: no camera in the headless browser and no test video/image was available (nothing was downloaded). Only the Live page, its ready state and its limitations list are shown. The weights found in `weights/` are 12 `.pt` files (EfficientNet-B0 / MobileNetV3-Large, std/vc, 3 seeds); the face detector is the Haar fallback (no YuNet .onnx).
- Pop-up alerts, the optional second (AI-generated) detector and the Paper page are not shown. Synthetic computer voice.
- No source code of the project was changed.
