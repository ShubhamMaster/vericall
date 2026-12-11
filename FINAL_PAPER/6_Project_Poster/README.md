# VeriCall project poster (A3, Project Stage I)

Files: `VeriCall_Project_Poster.docx` (editable), `_A3.pdf` (print), `_A2.pdf` (A3 page scaled to A2), `_preview.png`,
`content.json` (all poster text), `screenshots_item.json` (the two app screenshots used in box 08), `assets/`.
Rebuild: `python -X utf8 E:\Reaserch_Paper_work\_tools\make_poster.py content.json . VeriCall_Project_Poster` (run in this folder).
The poster is exactly one page; body text is 11 pt (the minimum), because ten boxes plus two screenshots fill the A3 page.

## Where each fact comes from
- Title, abstract, problem, objectives, existing system and gaps: Stage-I report (abstract, ch. 1-3; gaps list in ch. 2.2) and `01_synopsis/PROJECT_BRIEF.md`.
- Methodology, pipeline figure (box 06): research paper, Section III and Fig. 1 (4 fps, YuNet, 224 px crop, CNN logit, CUSUM / 2-s mean / frame rule, 5% false-alarm level). The figure is redrawn (`assets/make_pipeline_figure.py`) because the report's Fig. 5.1 is too detailed for a poster.
- Results (box 08): research paper abstract and Section V (AUC 99.89-99.99% at original quality, 0.22 points, -13.5 / +7.0 / +1.5 points, 99.9 / 80.9 / 17.4%, at most 4.1% false alarms, 19.4 ms). In-dataset upper bound and "fails silently" are stated as the paper states them.
- Technology: Stage-I report ch. 4.1.3 and 6.2.3; VeriCall Studio README (FastAPI, WebSocket, 38 tests).
- Plan (box 09): Stage-I report ch. 6.3 (weeks 1-19, 3 Aug - 10 Dec 2026). The report gives week numbers; the month labels were derived by counting weeks from 3 Aug.
- References: paper bibliography [14] Celeb-DF, [7] FakeBuster, [25] Page (CUSUM). MobileNetV3 [24] was dropped for space.
- Domain wording (AI / Computer Vision, deepfake detection and video-call security) is chosen from the project keywords.
- Screenshots: `FINAL_PAPER/7_Demo_Video/screenshots/screenshot_2_monitor_alert.png` and `screenshot_3_robustness.png`, cropped to the content area (`assets/studio_*.png`).

## To fill in / decide
- Team and guide were filled in on 11 Dec 2026 (`content.json` keys `team`, `guide`); the guide's designation is not stated.
- Signatures and date in the approval block (printed blank in the template).
- Co-guide is set to "Not applicable".
- The Studio README states the app's trained weights were not part of the results zip; the screenshots show the replay Monitor and Robustness pages, which need no weights.
