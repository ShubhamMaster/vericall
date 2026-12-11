# VeriCall — Project Stage-I Report

- `VeriCall_Stage-I_Report.pdf` — the compiled report (77 pages), in the format of the college Stage-I template (the
  same format as the MarkSure report), with the **Sandip University emblem**.
- `VeriCall_Stage-I_Report.docx` — the same report as an editable Word document (74 pages in Word).
- `VeriCall_Stage-I_Report_latex_source.zip` — complete LaTeX source (`report/main.tex`, `report/parts/*.tex`,
  `report/parts_src/*.in.tex`, `report/references.bib`, `report/assets/`, `tools/`). Build in `report/` with
  `bash build.sh` (pdflatex + bibtex + pdflatex x2), or upload the zip to Overleaf and set `report/main.tex` as the
  main file.

## Blanks to fill in (all at the top of `report/main.tex`; in Word: type over the `____________`)

| Macro | Currently | Replace with |
|---|---|---|
| `\studentA` … `\studentD` | filled 11 Dec 2026 (Aditya Dilip Chaudhari, Sami Arif Patel, Pushkar Sachin Ingale, Ghanshyam Uma Sahani) | add "Mr." if the college format wants it |
| `\prnA` … `\prnD` | filled 11 Dec 2026 (230105131025, 230105131072, 230105131026, 230105131087) | - |
| `\guidename` | Dr. Umesh Pawar (filled 11 Dec 2026) | - |
| `\hodname` | blank line | Head of Department's name |
| `\deanname`, `\deantitle` | blank line, "Dean" | Dean/Director name and exact title |
| `\degree`, `\branch`, `\school` | B.Tech, Computer Science and Engineering, School of Engineering and Technology | as per your programme |

**Student names, PRNs and the guide (Dr. Umesh Pawar) were supplied on 11 Dec 2026 and entered; HoD and Dean are still blank.** A team of three: delete the
`\studentD` lines in `report/parts_src/front.in.tex` (title page, certificate, acknowledgement) and set
`\newcommand{\studentD}{}` in `main.tex`. The team-structure table (Chapter 6) has a blank "Member" column.

## Chapters
1 Introduction · 2 Literature Survey (19 works and the gaps) · 3 Research Overview and Problem Statement ·
4 Software Development Life Cycle (requirements) · 5 Design and Modeling (nine diagrams) · 6 Project Plan ·
7 Project Implementation · 8 Software Testing (22 test cases, results, output screens) · 9 Conclusion and Future Scope ·
References.

## Sources of content — and what to check
- Chapters describe the implemented system: the code in `03_experiments/code/` and `03_experiments/colab/`.
- Diagrams (Chapter 5) are drawn in TikZ from the actual code and from the files it writes. There is no database;
  the "ER" diagram is the data model of the files.
- KLOC (Table 6.1) is counted from the code (3,250 non-blank lines in 19 Python files); the COCOMO effort is computed
  from it. If code is added, redo the table.
- **The Gantt chart and the task set (Chapter 6) are the project plan (19 weeks, 3 Aug – 10 Dec 2026). Dated records
  of the work exist only for 22–23 Nov and 8 Dec 2026 (`PROGRESS.md`). Adjust the plan to what the team really did.**
- Test cases and results (Chapter 8) come from the logs and `PROGRESS.md`; every measured number is inserted from
  `07_figures_tables/results_macros.tex` (the same numbers as the research paper). The first Colab run, which had to
  be discarded, is reported as a failed test with its correction.
- VeriCall has no user interface, so "Output Screens" (Section 8.4) shows charts drawn from the saved results and
  extracts of real log files, not screenshots. The live demonstration program was not run.
- References are the DOI/arXiv-verified entries of the research paper's bibliography (48 entries; the paper's web
  sources are not used in the reports). `tools/make_bib.py` writes `report/references.bib`.

## Rebuild
```
python -X utf8 tools/fill_results.py                 # parts_src/*.in.tex -> parts/*.tex (numbers from the results)
cd report && bash build.sh && cd ..
python -X utf8 tools/package_report.py VeriCall_Stage-I_Report
python -X utf8 tools/report_tex_to_docx.py report VeriCall_Stage-I_Report.docx report\assets\SandipUniversity_emblem.png
powershell -ExecutionPolicy Bypass -File ..\..\_tools\update_docx_fields.ps1 VeriCall_Stage-I_Report.docx
```
The last step uses Microsoft Word to fill the INDEX and page numbers and writes a `*.word_check.pdf`. After editing
the Word file by hand, right-click the INDEX and choose *Update Field* → *Update entire table*. Edit chapters with
numbers in `parts_src/` (not in `parts/`, which is generated). To test one chapter alone:
`python -X utf8 tools/test_chapter.py ch5_design`.
