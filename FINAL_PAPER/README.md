# VeriCall — final documents

Project: **VeriCall — real-time deepfake detection in video conferencing**
Team: Aditya Dilip Chaudhari (PRN 230105131025), Sami Arif Patel (230105131072), Pushkar Sachin Ingale (230105131026), Ghanshyam Uma Sahani (230105131087) · Guide: Dr. Umesh Pawar
Department of Computer Science and Engineering, Sandip University, Nashik

```
FINAL_PAPER/
├── 1_Research_Paper/
│   ├── VeriCall_IEEE_paper_v2.pdf                 ← submit this (IEEE conference format, 12 pages)
│   ├── VeriCall_IEEE_paper_v2.docx                ← editable Word version (same text, single column, 16 pages)
│   ├── VeriCall_IEEE_paper_v2_latex_source.zip    ← upload to Overleaf or build locally
│   └── submission_documents/
│       ├── cover_letter.md                        ← fill in the venue and the corresponding author
│       ├── ai_disclosure.md
│       └── data_availability.md
├── 2_Project_Report_Stage-I/
│   ├── VeriCall_Stage-I_Report.pdf                ← Project Stage-I report (college format, 77 pages)
│   ├── VeriCall_Stage-I_Report.docx               ← editable Word version (74 pages in Word)
│   ├── VeriCall_Stage-I_Report_latex_source.zip
│   └── README_details.md
├── 3_Project_Report_Stage-II/
│   ├── VeriCall_Stage-II_Report.pdf               ← Project Stage-II (final) report, 128 pages
│   ├── VeriCall_Stage-II_Report.docx              ← editable Word version (117 pages in Word)
│   ├── VeriCall_Stage-II_Report_latex_source.zip
│   └── README_details.md                          ← what is new compared with Stage I
└── 4_Project_Log_Book/
    ├── VeriCall_Project_Log_Book.docx             ← weekly log, 3 Aug – 10 Dec 2026 (19 weeks)
    ├── VeriCall_Project_Log_Book.pdf
    └── README_details.md                          ← READ FIRST: yellow entries are drafts to correct
```

## 1. Research paper
*VeriCall: Toward Real-Time Deepfake Detection in Video Conferencing under Simulated Call-Channel Degradations*

- **PDF** is the version to submit. It was compiled with IEEEtran (two columns, US Letter), 54 references.
- **Word** is for editing or for venues that ask for .docx. The text, numbers, tables, figures and references are
  the same as in the PDF. Word lays it out in one column, so it runs to 16 pages. To get the IEEE two-column layout
  in Word, paste the text into the official IEEE conference Word template.
- **LaTeX source zip** is self-contained. The main file is `main.tex`. Every number in the paper comes from
  `figures_tables/results_macros.tex` and every generated table from `figures_tables/tables/`.
  - On Overleaf: New Project → Upload Project → choose the zip. The compiler is pdfLaTeX.
  - Locally: `pdflatex main && bibtex main && pdflatex main && pdflatex main`.
- **Index terms**: deepfake detection, video conferencing, face manipulation, real-time systems, video compression,
  sequential detection, robustness.

Before submitting:
1. **Author block**: filled in on 11 Dec 2026 (four students and the guide Dr. Umesh Pawar as fifth author, with e-mails; remove the guide if he is not to be an author).
2. **Red TODO markers removed (11 Dec 2026).** The sentence promising a code release with a repository URL was deleted, and the data-availability statement now says the code, scores and weights are available from the authors on request - change it if you publish a repository.
3. **AI-assistance note** in the Acknowledgment: kept (IEEE requires the disclosure); the TODO marker asking the authors to confirm it and to name the model versions was removed - confirm the wording is true for your team.
4. Choose the venue and put its name in `cover_letter.md`. The paper has 12 pages: fine for a journal such as IJERT,
   too long for a 6–8 page IEEE conference.
5. Run the paper through the university's plagiarism checker (Turnitin or similar). The local check found no shared
   six-word sequence with any cited abstract, but the official similarity report must come from that tool.
6. Six of the references are web sources ([16]-[18], [43], [44], [47] in the list). The paper's Acknowledgment says
   whose they are and that they are cited for context only. Keep that sentence: a journal expects such a link to be
   disclosed. A reviewer may still ask for these references to be removed. These sources and that acknowledgment
   appear in the research paper only, not in the reports or the log book (the Stage-II report shows the paper's
   pages as images in Annexure A).

What the paper does and does not show: the results are **in-dataset** (Celeb-DF v2). The near-100 % AUC at original
quality is an upper bound, because the official test list shares identities and footage with the training videos.
The call channels are simulated. The paper says all of this itself.

## 2. Project Stage-I report
In the format of the department's Stage-I template, with the Sandip University emblem. Nine chapters: introduction,
literature survey, problem statement, software development life cycle (requirements), design diagrams, project
plan, implementation, testing with output screens, and conclusion, followed by the references.

Still to fill in on the title and certificate pages (in Word: type over the `____________`; in LaTeX: the macros at
the top of `report/main.tex`):
- each student's **name and PRN** (four slots; see `README_details.md` for a team of three);
- the **project guide**, the **Head of Department** and the **Dean/Director**;
- the **Member** column of the team-structure table (Chapter 6).

After editing the Word file, refresh its INDEX and page numbers: right-click the INDEX → *Update Field* →
*Update entire table*.

VeriCall has no user interface, so the "Output Screens" section shows charts drawn from the saved results and
extracts of real log files, not screenshots. The Gantt chart is the project plan; adjust it to what the team did.

## 3. Project Stage-II report (final report)
Keeps the Stage-I chapters, updated where needed, and adds:
- **Chapter 9, Results and Performance Evaluation**: five experiments, a summary of findings, the weaknesses found
  (including the first Colab run, which had to be discarded) with what was done about them, and what remains open;
- **Chapter 10, Deployment and User Manual**: preparing Google Drive, running the Colab notebook, resuming, bringing
  the results back, the live demonstration, a manual for each role, troubleshooting;
- **Chapter 11, Conclusion**, with lessons learned;
- **Annexures**: A, the research paper (12 pages); B, the plagiarism report (attach it); C, the log book.

The blanks are the same as in Stage I, plus the plagiarism percentages in Annexure B.

## 4. Project log book (3 Aug – 10 Dec 2026)
A weekly log of 19 weeks with columns for the guide's remarks and signature, and a certificate page.
**The yellow entries are drafts**: no dated record of the team's work before 22 Nov 2026 exists, so the weeks from
August to mid-November were filled from the project plan. Correct each yellow entry to what you actually did, remove
the highlight and the note on page 2, fill in the names, then get the guide's signatures. Entries without highlight
come from dated records (22 Nov, 23 Nov and 8 Dec 2026).

## Where everything comes from
The full research record is in `E:\Reaserch_Paper_work\VeriCall_Realtime_Deepfake_Detection`:
- experiments, code and raw outputs: `03_experiments/` (Colab notebook, code package and instructions in
  `03_experiments/colab/`);
- paper source: `04_drafts/v1/`;
- figures and tables: `07_figures_tables/` (report charts in `report_figs/`);
- review rounds: `06_review_log/`; overlap checks: `05_plagiarism_reports/`;
- the full work log: `PROGRESS.md`.

To regenerate this folder after any change to the paper or a report, run:

```
python -X utf8 09_submission_package/make_final_package.py
```

That command rebuilds the Word version of the paper with `09_submission_package/paper_to_docx.py` and copies the
reports and the log book from their folders. To rebuild a report or the log book itself, see the
`README_details.md` in its folder. The files of the earlier layout of this folder (single PDF, notebook, code zip)
were moved to `09_submission_package/_previous_final_layout/`.


## Poster and demo video (added 11 Dec 2026)
- `6_Project_Poster/` - `VeriCall_Project_Poster.docx` (editable), `VeriCall_Project_Poster_A3.pdf` (the Sandip University A3 Stage-I poster template, one page) and `VeriCall_Project_Poster_A2.pdf` (the same page scaled to A2 for printing). Fill in the placeholders (names / PRNs / guide where shown, signatures, date) in the DOCX and re-export; `README.md` there lists where each fact comes from.
- `7_Demo_Video/` - `VeriCall_Demo_Video.mp4` (about 1 minute, narrated, recorded by running the project from its source code), the narration text, `make_demo.py` to re-record, screenshots and a `README.md` with what the video shows and does not show.


## Phase-I presentation in the "GroupID-Project Presentation" format (added 11 Dec 2026)
`5_Project_Presentation/VeriCall_Project_Phase-I_Presentation.pptx` (editable, 15 slides with speaker notes on slides 3-14) and `.pdf`. It follows the university's GroupID template
(title, outline, abstract, problem and objectives, literature review, methodology, architecture, tools, implementation and screenshots, results, challenges,
future enhancements, conclusion, references, Q&A). Fill in on slide 1 and the footer: the group ID (`CSE-____`), the presentation date, and any `________` PRNs / names. Source and build files: `13_presentation_groupid/`.
