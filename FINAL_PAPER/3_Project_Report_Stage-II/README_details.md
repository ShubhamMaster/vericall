# VeriCall — Project Stage-II Report

- `VeriCall_Stage-II_Report.pdf` is the compiled report (128 pages, of which 12 are the research paper in
  Annexure A). It uses the same college format as the Stage-I report, with the Sandip University emblem.
- `VeriCall_Stage-II_Report.docx` is the same report as an editable Word document (117 pages in Word). After any
  edit, right-click the INDEX and choose *Update Field* → *Update entire table*.
- `VeriCall_Stage-II_Report_latex_source.zip` is the complete LaTeX source. Build it in `report/` with
  `bash build.sh`, or upload the zip to Overleaf (main file `report/main.tex`).

## What is new compared with Stage I
| Part | Content |
|---|---|
| Title page, abstract, Chapters 1, 3, 4, 7 | "Stage II"; the abstract and the introduction describe the second stage |
| Chapter 8 Software Testing | "Planned test cases" became "Test plan"; the charts moved to Chapter 9, the log extracts stay |
| **Chapter 9 Results and Performance Evaluation** (new) | Set-up, five experiments (detection at original quality, AUC under the simulated channels and the effect of the augmentation, decisions with frozen parameters, time to decision and alarm rules, computational cost), a summary of findings, the weaknesses found and what was done about them, and what remains open |
| **Chapter 10 Deployment and User Manual** (new) | Requirements, preparing Google Drive and the dataset, running the Colab notebook, resuming, bringing results back, the live demonstration, a manual per role, troubleshooting, maintenance |
| **Chapter 11 Conclusion** (updated) | Conclusion, lessons learned, future scope |
| **Annexure A** | The research paper (12 pages, as images) |
| **Annexure B** | Plagiarism report: attach the university's similarity report here and fill in the table |
| **Annexure C** | Points to the project log book (a separate document) |

## What the report does not claim — keep it that way
- The results are **in-dataset** (Celeb-DF v2). The near-100 % AUC at original quality is an upper bound, because the
  official test list shares identities and footage with the training videos.
- The call channels are **simulated**; no real call was recorded and the live demonstration program was not evaluated.
- Not done, and listed in Section 9 "What Remains Open": training on an identity- and footage-disjoint split, an
  ablation of the dark channel, a second dataset, timing of the complete path on the laptop.
- The first Colab run was invalid (an old code package) and is reported as such; only the second run is used.

## Where the numbers come from
Chapters with measured values are generated from `report/parts_src/*.in.tex` by `tools/fill_results.py`. The script
fills in every number from `07_figures_tables/results_macros.tex` (the same outputs as in the research paper) and
every table from `07_figures_tables/tables/`. To edit such a chapter, edit the `.in.tex` file and re-run the script;
do not edit the file of the same name in `parts/`. The script also renders the paper pages for Annexure A.
Chapters 1–8 and the front matter are derived from the Stage-I report by `tools/derive_from_stage1.py` (the wording
changes are listed in `tools/_edits/stage2_wording.json`, the Stage-II abstract in `tools/_edits/abstract_stage2.txt`).
Charts: `03_experiments/code/make_report_figures.py` → `07_figures_tables/report_figs/`.

## Blanks to fill in
Student names, PRNs and the guide were filled in on 11 Dec 2026. Still blank, as in Stage I: HoD and Dean (macros at the top of `report/main.tex`, or type
over `____________` in Word) and the Member column of the team table (Chapter 6). In Annexure B, add the plagiarism
percentages. The Gantt chart (Chapter 6) is the plan; adjust it to what the team really did.

## Rebuild
```
python -X utf8 tools/derive_from_stage1.py           # only after the Stage-I report changed
python -X utf8 tools/fill_results.py
cd report && bash build.sh && cd ..
python -X utf8 tools/package_report.py VeriCall_Stage-II_Report
python -X utf8 tools/report_tex_to_docx.py report VeriCall_Stage-II_Report.docx report\assets\SandipUniversity_emblem.png
powershell -ExecutionPolicy Bypass -File ..\..\_tools\update_docx_fields.ps1 VeriCall_Stage-II_Report.docx
```
