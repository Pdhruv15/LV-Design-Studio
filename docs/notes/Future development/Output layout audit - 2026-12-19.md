# LV Design Studio — Output Page-Layout & Formatting Audit Findings

1. **SLD PDF** — Individual A3 portrait and A4 sheet PDF exports inject invalid `@page` CSS or force default Chromium margins around full-bleed sheets.
   - **Cause:** `src/components/docs/sheetRender.tsx:403`, `src/components/SldExportDialog.tsx:52`, `src/util/files.ts:127`, `electron/pdfRender.cjs:33`
   - **How it shows:** Stress sample A3 portrait sheet exported individually (`each = true`) produces `<style data-pdf-page>@page { size: A3 portrait landscape; }</style>` on page 1; A4 single-sheet export runs with `cssPages: false` and `margins: { marginType: 'default' }`, pushing the `297 × 210 mm` full-bleed sheet outside the printable area and clipping/spilling onto page 2.
   - **Status:** CONFIRMED
   - **Severity:** high
   - **Fix idea:** Pass `{ cssPages: true, selfNumbered: true }` on all `buildSldSheetHtml` exports (and fix `pdfPageSetup` not to append `landscape`/`portrait` when `pageSize` already contains an orientation).

2. **SLD PDF** — Default `NOTES` box is absolutely positioned at `right: 0`, overlapping both the right-hand legend column and the bottom-right of the SLD drawing.
   - **Cause:** `src/docs/sldSheet.ts:219, 255, 293, 329`
   - **How it shows:** Rendered `audit-tmp/out/sld1a.pdf` (A3 stress SLD with legend column and 4 project notes, page 1): the opaque `180 mm` NOTES box cuts straight across the `92 mm` legend column vertical divider and sits over the bottom-right drawing zone.
   - **Status:** CONFIRMED
   - **Severity:** high
   - **Fix idea:** Place `NOTES` inside `.side` by default whenever `side` is true (or offset `.notes` to `right: ${mm(csW)}` and reserve its height from `.drawing`).

3. **SLD PDF** — Standard title block extends 9–13 mm above `.band.cb` into `.body` and `.side` whenever `furniture.revRows` (6 or 8) is set.
   - **Cause:** `src/docs/sldSheet.ts:240, 249, 296, 339, 405`
   - **How it shows:** Stress A3 SLD with `furniture: { revRows: 6 }` or `{ revRows: 8 }` (page 1): `.band.cb` gets fixed `height: 44mm` / `45mm` (from `BAND = 44`) and `.side` gets `bottom: -1mm`, while `<table class="tb">` (`position: absolute; bottom: 0`) measures ~53–57 mm tall (confirmed on `sld1a.pdf` and `sldSheet.ts:405`), overlapping the legend column and drawing area.
   - **Status:** CONFIRMED
   - **Severity:** high
   - **Fix idea:** Raise `BAND` to match the actual rendered standard title-block height (or lay out `.band.cb` as a flex row so `.band` naturally grows to the taller of `.rv` and `.tb`).

4. **SLD PDF** — Large under-drawing load schedule (`table`) exceeds A3 body height on board sheets, collapsing the diagram area and clipping schedule rows.
   - **Cause:** `src/docs/sldSheet.ts:267, 269`, `src/docs/sheetTable.ts:19`
   - **How it shows:** Stress 51-circuit `DB-GF1` board sheet on A3 (page 1): `tableHeightMm` computes `261.8 mm` against `body.h = 233 mm` (`+28.8 mm` overflow), pushing `.drawing` to `bottom: 264.8 mm` (negative height) while `.tbl { overflow: hidden }` clips trailing rows and totals (also clips if `th` wraps past 2 lines).
   - **Status:** CONFIRMED
   - **Severity:** high
   - **Fix idea:** Cap under-drawing table height (or split/overflow long board schedules onto continuation A3/A4 sheets) and include actual wrapped header height in `tableHeightMm`.

5. **SLD PDF** — SLD exports print dark-theme pastel/status colours (including low-contrast cyan `#7fd1ff` and yellow `#f5c04a` on white paper) and red/blue markups instead of black-and-white.
   - **Cause:** `src/diagram/exportSvg.ts:18, 34-36`, `src/theme/tokens.css:48-55`, `src/model/sheetMarkup.ts:31-36`
   - **How it shows:** Any SLD PDF with result annotations (`--res-cur: #7fd1ff`, `--res-fault: #ff9f43`, `--res-pf: #b784ff`), status classes (`--ok: #13803d`, `--warn: #a86500`, `--bad: #c21f32`), phase tags (`--ph-y: #f5c04a`), or sheet markups (`#d00000` / `#0050c8`): `withPrintTheme` activates dark tokens not mapped in `printPalette`, printing pale unreadable cyan/yellow text and coloured lines on white paper.
   - **Status:** CONFIRMED
   - **Severity:** high
   - **Fix idea:** Map all `--res-*`, `--ph-*`, `--ok`, `--warn`, and `--bad` tokens to `#000000` (or `#444444`) in `printPalette`/`PRINT_BLACK`, and render `markupLayerHtml` in black/grey for PDF export.

6. **SLD PDF** — Single-SLD PDF export from Export SLD Dialog omits the `CABLE SCHEDULE` table even when cable reference numbers (`cableLabels: 'ref'`) are active.
   - **Cause:** `src/components/SldExportDialog.tsx:52`
   - **How it shows:** Exporting PDF from `SldExportDialog` with `d.cableLabels === 'ref'` (page 1): line 52 calls `buildSldSheetHtml(p, cur.svg, d.sheet ?? 'A3')` with no `SheetInfo`, leaving numbered cable circles unexplained on the PDF (whereas DXF/DWG on line 56 passes `cables: cableRefsUsed(p)`).
   - **Status:** CONFIRMED
   - **Severity:** high
   - **Fix idea:** Pass the same `one` (`SheetInfo` with `cables: cableRefsUsed(p)`) to `buildSldSheetHtml` on line 52 when `d.cableLabels === 'ref'`.

7. **SLD PDF** — Standard title block cells lack word-breaking and overflow handling, letting long unbroken strings bleed across cell borders or past the frame.
   - **Cause:** `src/docs/sldSheet.ts:163-169`
   - **How it shows:** Stress A3 SLD with long unbroken drawing number (`PRJ-2026-ELECTRICAL-SINGLELINEDIAGRAM-VERY-LONG-NUMBER-0001`) or project ID (page 1): `.tb` uses `table-layout: fixed` (`60 mm` columns) with no `overflow-wrap: anywhere` or `overflow: hidden` on `.tb td.t`, so text overflows into neighbouring cells.
   - **Status:** CONFIRMED
   - **Severity:** high
   - **Fix idea:** Add `overflow-wrap: anywhere; overflow: hidden;` to `.tb td.t` and cap `.tb` cell lines in `titleBlockFragment`.

8. **SLD PDF** — Legend column (`.side`) and legend sheet (`.lgsheet`) silently discard overflowing cables, legend symbols, abbreviations, and notes via `overflow: hidden`.
   - **Cause:** `src/docs/sldSheet.ts:272, 296`
   - **How it shows:** Any A3/A2/A1 sheet where combined legend, cable schedule, abbreviations, summary, and notes exceed the drawing body height (page 1): trailing items are clipped invisibly in PDF (whereas DXF spills them onto continuation sheets).
   - **Status:** CONFIRMED
   - **Severity:** high
   - **Fix idea:** Spill overflowing legend-column or legend-sheet blocks onto PDF continuation sheets (matching `sheetDxf.ts`), or auto-promote paper size when `legendColumnFits` is false.

9. **SLD DWG** — DXF/DWG export crashes with an unhandled error when a board sheet's load schedule table exceeds the drawing body height.
   - **Cause:** `src/docs/sheetDxf.ts:44, 296`
   - **How it shows:** Stress 51-circuit `DB-GF1` board sheet on A3: `buildSheetDxfPages` computes `h = bodyH - tableH <= 0` (`233 - 261.8 < 0`) and `placeSvg` throws `Error: The title block leaves no room for the drawing.`, aborting the entire DXF/DWG export.
   - **Status:** CONFIRMED
   - **Severity:** high
   - **Fix idea:** Route oversized sheet tables onto continuation DXF pages whenever `tableH` exceeds a maximum share (e.g. 50%) of `bodyH`.

10. **SLD DWG** — Continuation notice, legend strip, and under-drawing table all anchor at `y = bodyBottom` and directly overlap each other in DXF/DWG.
    - **Cause:** `src/docs/sheetDxf.ts:258, 285, 312`
    - **How it shows:** Stress A3 sheet with 45 notes + RMU table: continuation notice text (`y = 60.88 mm`) overlaps table geometry (`y = 64.18–77.38 mm`); with legend strip + table, table (`y = 64.18–77.38 mm`) is drawn inside the legend strip (`y = 57–114.16 mm`); on a multi-page legend sheet, the continuation notice at `bodyBottom` overlaps the bottom lines of the legend columns.
    - **Status:** CONFIRMED
    - **Severity:** high
    - **Fix idea:** Stack bands cleanly in `sheetPages` (`notice` at `bodyBottom`, `strip` at `bodyBottom + noticeH`, `table` at `bodyBottom + noticeH + stripH`, and reserve `noticeH` from legend-sheet column bottom).

11. **SLD DWG** — Imported drawn title block `ATTRIB` values ignore `x.fit` width constraints due to a no-op ternary, overflowing their cells in CAD.
    - **Cause:** `src/docs/titleBlockDxf.ts:37`, `src/docs/dxf.ts:251-257`
    - **How it shows:** Drawn title block template with `{Project}` and `fit: 60 mm` on the stress project: `...(x.fit && width > x.fit ? {} : {})` emits neither DXF width factor (`41`) nor Fit alignment (`72=5`), so the long project string extends past the 60 mm field (`drawnAttribHasWidthFactor: false`).
    - **Status:** CONFIRMED
    - **Severity:** high
    - **Fix idea:** Add an optional `widthFactor` (group code `41`) to `DxfAttrib` and `textEntity`, setting `widthFactor: x.fit / width` when `x.fit && width > x.fit`.

12. **load schedule Excel** — Legacy Excel template export never expands `ws.pageSetup.printArea` after duplicating circuit rows, cutting off inserted circuits and totals when printed.
    - **Cause:** `src/docs/xlsxTemplate.ts:94-125`
    - **How it shows:** Template with `printArea: "A1:B4"` filled with 51 circuits from `DB-GF1`: worksheet grows to 54 rows (`rowCountAfterFill: 54`), but `ws.pageSetup.printArea` remains `"A1:B4"`, truncating 50 circuits and all totals on print.
    - **Status:** CONFIRMED
    - **Severity:** high
    - **Fix idea:** Shift the bottom row of `ws.pageSetup.printArea` by `shift` whenever `printArea` spans or lies below the repeated row `at`.

13. **load schedule Excel** — DB load schedule Excel worksheet fits 28 columns (193 character widths) onto A4 portrait, shrinking printed text to unreadable ~3.5–4 pt scale.
    - **Cause:** `src/docs/formWorkbook.ts:331`
    - **How it shows:** Stress `DB-GF1 SCHEDULE` worksheet in `audit-tmp/out/forms.xlsx`: `orientation: "portrait"`, `fitToWidth: 1`, `colCount: 28`, `totalColWidthChars: 193` (nearly double A4 portrait capacity), whereas the PDF export of the same form uses A4 landscape.
    - **Status:** CONFIRMED
    - **Severity:** high
    - **Fix idea:** Change `addDbSheet` `pageSetup.orientation` from `'portrait'` to `'landscape'`.

14. **load schedule Excel** — DB circuit rows set `wrap: false` and fixed 15 pt height, truncating long room/remarks text and clipping 90°-rotated single-row RCBO/No-RCD labels (and MD/TX sheets fix wrapped row heights at 20–22 pt).
    - **Cause:** `src/docs/formWorkbook.ts:146, 236, 383, 385, 406`
    - **How it shows:** Stress `DB-GF1 SCHEDULE` row 30 (`RCBO-1 16 A 30 mA 2P`): `textRotation: 90`, `isMerged: false`, `rowHeightPt: 15`, `roomWrapText: false` — the ~80 pt vertical label is clipped inside a 15 pt row and 60-char room/remarks strings are cut off; `MDB-1 LOAD SUMMARY` fixes feeder row heights at 20 pt despite `wrap: true`.
    - **Status:** CONFIRMED
    - **Severity:** high
    - **Fix idea:** Enable `wrap: true` on `room`/`remarks` with height estimated from wrapped line count, keep single-row RCBO/No-RCD cells horizontal (not rotated 90°), and auto-compute row heights for wrapped MD/TX/Riser rows.

15. **load schedule PDF** — DB load schedule PDF uses a single `rowspan` spanning all circuit rows in column 1 and 27+ unconstrained columns, breaking multi-page pagination and overflowing narrow widths.
    - **Cause:** `src/docs/loadScheduleDoc.ts:168-192, 205`
    - **How it shows:** Stress 51-circuit `DB-GF1` in `buildLoadScheduleHtml`: column 1 (`RATING OF INCOMER`) spans all 51 rows with `<td rowspan="51">` across 2–3 pages (leaving continuation pages blank/misaligned in Chromium pagination), and 15 point columns + 12 fixed columns have no `table-layout: fixed` or `overflow-wrap`, risking horizontal overflow with long room/remarks strings.
    - **Status:** CONFIRMED
    - **Severity:** high
    - **Fix idea:** Move incomer rating to the header block (or repeat per page chunk), avoid page-spanning `rowspan` cells, and set `table-layout: fixed; overflow-wrap: break-word` with percentage `<col>` widths.

16. **report PDF** — Export Centre exports Cable Tray Schedule in A4 portrait instead of landscape, overriding the document's `@page { size: A4 landscape }` and overflowing tables/cross-sections.
    - **Cause:** `src/components/docs/exportCatalogue.ts:154`, `src/util/files.ts:127`
    - **How it shows:** `CATALOGUE` entry `tray-schedule` passes `A4()` (`landscape: false`, no `cssPages: true`), so `pdfPageSetup` appends `<style data-pdf-page>@page { size: A4 portrait; }</style>` after `trayReport.ts:43`, forcing an 8-column cable table + 330 px cross-section SVG and 12-column summary table into A4 portrait width.
    - **Status:** CONFIRMED
    - **Severity:** high
    - **Fix idea:** Change `exportCatalogue.ts:154` to `A4(true, { cssPages: true })`.

17. **report PDF** — Voltage Drop PDF forces `white-space: nowrap` on all 16–18 table headers and cells, overflowing A4 landscape width whenever motor start, mixed limits, or multi-run cables appear.
    - **Cause:** `src/docs/voltageDropReport.ts:99`
    - **How it shows:** Stress Voltage Drop report (`vdPrintedCols: 16`, `table.vd th, table.vd td { white-space: nowrap; }`): all 16 headers and cable descriptions refuse to wrap, and when `Remarks` is omitted `td:last-child { white-space: normal }` targets `Result` instead of long text columns.
    - **Status:** CONFIRMED
    - **Severity:** high
    - **Fix idea:** Allow `table.vd th` and `Cable (Cu)` / `Motor start (%)` / `Remarks` cells (by explicit class, not `:last-child`) to wrap normally and use `table-layout: fixed` or compact column widths.

18. **report PDF** — Study Report and Calculation Report wide tables (12–15 columns: busbar, cable schedule, PFC, earth fault, cables) lack `overflow-wrap` and column width control, risking horizontal overflow on A4 landscape.
    - **Cause:** `src/docs/printStyles.ts:53-54`, `src/docs/studyReport.ts:482, 502, 575, 703`, `src/docs/calcReport.ts:66-67`
    - **How it shows:** Stress Study Report and Calc Report contain 15-column (`Busbar risers`, `Cable schedule`), 13-column (`Capacitor banks`), and 12-column (`Cables and breakers`, `Earth fault loop`) tables with `font-size: 8pt`, no `overflow-wrap: anywhere`, and no column width budget on `267–269 mm` printable width.
    - **Status:** SUSPECTED
    - **Severity:** high
    - **Fix idea:** Add `overflow-wrap: break-word` to `th, td` in `PRINT_BASE_CSS`/`CALC_CSS` and apply compact `7pt` font + tight padding (`.wide`) on tables with ≥ 11 columns.

19. **report PDF** — Study Report A3 SLD appendix pages hardcode standard title-block clearance at `tb.h = 55 mm`, so wrapped titles/project names expand `.tb` upward over the SLD diagram.
    - **Cause:** `src/docs/studyReport.ts:757-766`, `src/docs/sldSheet.ts:405`
    - **How it shows:** When a study report has a long title or wrapped owner/company field (e.g. `sld1a.pdf` where `.tb` renders ~57 mm tall), `.tb` (`position: absolute; bottom: 0`) grows above `bottom: 58 mm` (`.sld-body`) and overlaps the bottom-right corner of the diagram.
    - **Status:** CONFIRMED
    - **Severity:** high
    - **Fix idea:** Lay out `.sld-frame` as a vertical flex column (`flex: 1` for `.sld-body`, `flex: none` for the title band) instead of absolute positioning with a hardcoded `55 mm` height.

20. **report PDF** — Study Report cover page overflows the 180 mm A4 landscape printable height when all studies and metadata fields are populated, spilling the sign-off table onto a stamped orphan Page 2.
    - **Cause:** `src/docs/reportFrame.ts:101-121, 202, 213`, `src/docs/pdfTools.ts:34`
    - **How it shows:** Stress Study Report with all 12 studies + contractor + plot/area produces 17 table rows (`meta` + `sign`) plus `30 px` top margin kicker, `22 pt` H1, and disclaimer note (~195–210 mm > 180 mm usable height); the overflowed Page 2 then receives `stampFrame` running header/footer (`i !== 0`) before `.doc-control` breaks to Page 3.
    - **Status:** CONFIRMED
    - **Severity:** medium
    - **Fix idea:** Compact cover spacing on A4 landscape (two-column `.meta` or smaller cell padding/kicker margin) and limit cover studies list with a summary line so `.cover` stays strictly ≤ 175 mm.

21. **report PDF** — Study Report Calculation Record lacks `break-after: page` (and `.toc` lacks `break-before: page`), merging `Contents` directly under the Calculation Record on the same page.
    - **Cause:** `src/docs/studyReport.ts:868`, `src/docs/calcRecord.ts:103`, `src/docs/reportFrame.ts:213`
    - **How it shows:** Study Report HTML outputs `.doc-control` (`break-after: page`) → `.calc-record` (no break) → `.toc` (no `break-before: page`), causing `Contents` to begin mid-page below the Calculation Record validation box and split awkwardly onto the next page.
    - **Status:** CONFIRMED
    - **Severity:** medium
    - **Fix idea:** Add `.calc-record { break-after: page; }` (or `.toc { break-before: page; }`) in `REPORT_DOC_CSS`.

22. **report PDF** — Merged PDFs (Issue Package, Export Centre "One PDF", Drawing Set) unconditionally stamp a second conflicting `Page n of N` at `y = 4 pt` over existing footers and SLD plot stamps.
    - **Cause:** `src/docs/mergePdf.ts:19`, `src/docs/pdfTools.ts:11-21`
    - **How it shows:** Merging self-numbered reports (`printDoc`, `stampFrame` at `y = 13 pt`) or A3 SLD sheets (`sldSheet.ts:263` plot stamp at `1.5 mm` = `4.25 pt`, title block `Sheet 1 of 4`): `mergePdfs` stamps `Page X of Y` at `y = 4 pt` (1.4 mm from paper edge), creating colliding stamps, unprintable-margin text, and conflicting page totals (`Page 2 of 5` vs `Sheet 1 of 4`).
    - **Status:** CONFIRMED
    - **Severity:** medium
    - **Fix idea:** Raise `stampY` to a safe margin (≥ 14 pt) or strip/suppress sub-document page footers when merging into a single bookmarked PDF, and skip stamping on A3+ drawing sheets (matching `stampFrame`'s `> 900 pt` guard).

23. **report PDF** — Single-study PDF exports from Sizing, Busbar, and PFC study pages omit `frame` and `paginate`, leaving Contents page numbers blank and stamping the Cover Page.
    - **Cause:** `src/components/studies/SizingStudy.tsx:75`, `src/components/studies/BusbarStudy.tsx:101`, `src/components/studies/PfcStudy.tsx:63`, `src/docs/pdfTools.ts:110-111`
    - **How it shows:** Exporting PDF directly from Sizing, Busbar, or PFC pages passes `{ cssPages: true }` only: `tocHtml` receives `pages = undefined` (no page numbers column), no running header/footer frame is applied, and `finishPdf` falls back to `stampPages` on page 1 (Cover Page) as well.
    - **Status:** CONFIRMED
    - **Severity:** medium
    - **Fix idea:** Pass `{ cssPages: true, frame: pageFrame(reportDoc(project, meta)), paginate: (pages) => buildStudyReportHtml(..., { pages }) }` matching `StudyReportsView.tsx:152`.

24. **report PDF** — Nine Export Centre PDFs and their corresponding direct exports omit `cssPages: true`, forcing Electron's `marginType: 'default'` and overriding custom `@page` margins.
    - **Cause:** `src/components/docs/exportCatalogue.ts:114-199`, `src/components/docs/LoadScheduleView.tsx:368`, `electron/pdfRender.cjs:33`
    - **How it shows:** `pfc-calc`, `ups`, `lightning`, `solar`, `containment`, `tray-schedule`, `dm-form`, `project-summary`, `building-summary`, and direct DB Load Schedule export call `savePdf` without `cssPages: true`, causing `printToPDF({ preferCSSPageSize: false, margins: { marginType: 'default' } })` to ignore `@page` margin declarations (10–14 mm).
    - **Status:** CONFIRMED
    - **Severity:** medium
    - **Fix idea:** Pass `cssPages: true` on all `A4(...)` calls in `exportCatalogue.ts` and direct page `savePdf` calls whose HTML defines `@page`.

25. **load schedule PDF** — Authority forms rendered via `workbookHtml` (MD, TCL, Riser, DB workbook PDFs) emit no `<thead>` and no `tr { break-inside: avoid }`, break narrow headers mid-word, and can orphan the trailing revision line.
    - **Cause:** `src/docs/sheetPdf.ts:58, 65, 73-75, 83`
    - **How it shows:** Stress `DEWA load forms` PDF (`mdFormPdfHasThead: false`, `mdFormPdfHasRowBreakAvoid: false`): multi-page MD/DB forms never repeat header rows on page 2+, rows can split across page breaks, `overflow-wrap: anywhere` splits `FAULT DUTY kA` mid-word across narrow columns, `<p class="sub">` after the last `table.form` can spill onto a 1-line orphan page, and lines 58–59 forward non-B&W cell colours if present.
    - **Status:** CONFIRMED
    - **Severity:** medium
    - **Fix idea:** Split `printTitlesRow` rows into `<thead>` with `display: table-header-group`, add `table.form tr { break-inside: avoid }`, replace `overflow-wrap: anywhere` with `break-word`, move `<p class="sub">` into `@page @bottom-left`, and strip non-grey colours in `worksheetHtml`.

26. **load schedule Excel** — All four authority workbook sheet builders (`addMdSheet`, `addTxSheet`, `addRiserSheet`, `addDbSheet`) omit `printTitlesRow`, so multi-page Excel printouts never repeat column headers.
    - **Cause:** `src/docs/formWorkbook.ts:94, 194, 274, 331`
    - **How it shows:** All 7 sheets in `audit-tmp/out/forms.xlsx` (`TCL SUMMARY`, `MDB-1 LOAD SUMMARY`, `Riser-Tower-A RISER`, `SMDB-GF MD`, `SMDB-FF MD`, `DB-GF1 SCHEDULE`, `MCC-1 MD`) have `printTitlesRow: undefined`, leaving page 2+ of multi-page schedules without column headings.
    - **Status:** CONFIRMED
    - **Severity:** medium
    - **Fix idea:** Set `printTitlesRow` in `pageSetup` for each form (`'4:5'` on MD and DB, `'5:6'` on TX, `'6:7'` on Riser).

27. **load schedule Excel** — Custom office format Excel export (`buildXlsx`) omits `ws.pageSetup.printArea` while setting widths on padded empty trailing columns, over-shrinking `fitToWidth: 1` printouts.
    - **Cause:** `src/docs/sheetXlsx.ts:194, 219`
    - **How it shows:** Linked custom sheet `DB-GF1` (`rows: 40, cols: 12`, used range `A1:B3`): `buildXlsx` leaves `printArea: undefined` (and skips `pageSetup` entirely on unlinked sheets) while setting widths across all 12 columns, causing Excel to include blank columns C–L in print scaling.
    - **Status:** CONFIRMED
    - **Severity:** medium
    - **Fix idea:** Compute `usedRange(s)` (reusing `sheetPrint.ts`) and set `ws.pageSetup.printArea = 'A1:<lastCol><lastRow>'` for all exported sheets.

28. **report PDF** — Standalone calculation, schedule, and `printDoc`-based PDFs lack `<thead>`, `thead { display: table-header-group }`, `tr { break-inside: avoid }`, and/or `h2`/`h3 { break-after: avoid }`.
    - **Cause:** `src/docs/lightningReport.ts:209`, `src/docs/upsSolarReport.ts:16-18, 28`, `src/docs/pfcReport.ts:34-39`, `src/docs/containmentReport.ts:17-20`, `src/docs/trayReport.ts:43-50`, `src/docs/buildingSummary.ts:68-73`, `src/docs/specReport.ts:116, 154`, `src/docs/printDoc.ts:32, 42`
    - **How it shows:** Stress Lightning report (`lpsHasThead: false`, `lpsHasBreakAfterAvoid: false`) and UPS loads table (`upsLoadsHasThead: false`) emit `<table><tr><th>...` with no `<thead>`; `printDoc.ts` omits `break-after: avoid` on `h2`/`h3` (BOQ, Drawing/Variation/Submission registers) and `thead`/`tr` break rules on `.grid`; `specReport.ts` `table.rev` lacks `<thead>` and row-break rules.
    - **Status:** CONFIRMED
    - **Severity:** medium
    - **Fix idea:** Wrap all table header rows in `<thead>` and add `h2, h3 { break-after: avoid }`, `thead { display: table-header-group }`, and `tr { break-inside: avoid }` to `SHEET_CSS`, `printDoc`, `pfcReport`, `containmentReport`, `trayReport`, `buildingSummary`, and `specReport`.

29. **report PDF** — Cable Tray report applies `page-break-inside: avoid` to entire `.route`, Summary, and Tray BOQ sections, pushing long sections whole to the next page and leaving large empty gaps.
    - **Cause:** `src/docs/trayReport.ts:48`
    - **How it shows:** Stress Tray report with 16 cables on `TR-MAIN-01`: `.route { page-break-inside: avoid }` forces the whole route (or Summary/BOQ) to jump to the next page when it does not fit remaining space, wasting the bottom half of the prior page.
    - **Status:** CONFIRMED
    - **Severity:** medium
    - **Fix idea:** Remove `page-break-inside: avoid` from `.route` and instead apply `h2 { break-after: avoid }`, `thead { display: table-header-group }`, `tr { break-inside: avoid }`, and `figure { break-inside: avoid }`.

30. **report PDF** — Building Summary CSS applies `.pg { break-after: page; }` without resetting `:last-child`, risking a trailing blank page at the end of the PDF.
    - **Cause:** `src/docs/buildingSummary.ts:68`
    - **How it shows:** Single- or multi-building `buildingSummaryHtml` ends with `<section class="pg">` carrying `break-after: page` (unlike `dmForm.ts:52` and `upsSolarReport.ts:20`, which add `.page:last-child { break-after: auto }`).
    - **Status:** SUSPECTED
    - **Severity:** medium
    - **Fix idea:** Add `.pg:last-child { break-after: auto; }` in `buildingSummary.ts:68`.

31. **report PDF** — Project Summary PDF pins `footer { position: fixed; bottom: 0; }` without reserving bottom padding, risking footer collision with content or a 2-page spill on large projects.
    - **Cause:** `src/docs/dashboardPdf.ts:77`
    - **How it shows:** Large project with stale banner + 10 load types + 8 transformers + 10 floors + 9 to-dos on A4 landscape (`190 mm` usable height): content can reach the bottom edge and collide with the `position: fixed; bottom: 0` footer.
    - **Status:** SUSPECTED
    - **Severity:** medium
    - **Fix idea:** Move the footer into `@page { @bottom-left / @bottom-right }` (with `cssPages: true`) and add bottom margin so content never overlaps the footer.

32. **report PDF** — Study Report Excel export (`buildStudyWorkbook`) omits all `pageSetup` properties (defaults to portrait, no fit-to-page, no repeated header rows, no print area) and uses fixed 16-char widths with no wrapping.
    - **Cause:** `src/docs/studyWorkbook.ts:10-46`
    - **How it shows:** Stress Study Report workbook sheets (`Cover`, `Load assessment`, `Transformer & generator`, etc.): `orientation: "portrait"`, `fitToPage: false`, `printTitlesRow: undefined`, `printArea: undefined`, and fixed `width = 16` splits 12–15 column study tables horizontally across 3–4 pages and clips long headers/values.
    - **Status:** CONFIRMED
    - **Severity:** medium
    - **Fix idea:** Set `pageSetup: { paperSize: 9, orientation: 'landscape', fitToPage: true, fitToWidth: 1, fitToHeight: 0 }` with `printArea`, per-column widths, and `wrapText: true` in `buildStudyWorkbook`.

33. **SLD PDF** — Two-column legend auto-sizing resets `reserveH` to `0`, ignoring under-drawing schedule table height when selecting paper size.
    - **Cause:** `src/components/docs/sheetRender.tsx:222`
    - **How it shows:** When `cols === 2` on A2/A1 with an under-drawing table (e.g., MV overview RMU + TX schedules or board sheet schedule), `autoSize(r.w, r.h, reserveW, min, 0, area)` drops `reserveH`, choosing too small a paper size and shrinking diagram text below `minTextMm`.
    - **Status:** CONFIRMED
    - **Severity:** medium
    - **Fix idea:** Pass `reserveH` instead of `0` as the 5th argument to `autoSize` on `sheetRender.tsx:222`.

34. **SLD DWG** — Sheet DXF writer omits `$INSUNITS` and computes `$EXTMIN`/`$EXTMAX` from circle centres only (ignoring radius `r`, unmeasured text widths, and arc bulges).
    - **Cause:** `src/docs/sheetDxf.ts:349, 357`, `src/docs/dxf.ts:127`
    - **How it shows:** Stress sheet DXF has no `$INSUNITS` (`hasInsunits: false`, risking inch/mm unit mismatch in CAD); a test circle at `(100, 100)` with `r = 50` emits `$EXTMIN = (100, 100)` and `$EXTMAX = (100, 100)` instead of `(50, 50)` to `(150, 150)`.
    - **Status:** CONFIRMED
    - **Severity:** medium
    - **Fix idea:** Pass `{ insunits: 4 }` (mm) in `buildSheetDxfPages`/`buildSheetDxf`, and expand `boundsPoints` in `dxf.ts:127` to include `[x ± r, y ± r]` for circles and estimated width for unmeasured text.

35. **SLD DWG** — `tableDxf` squeezes multi-word column headers into a single 4.4 mm row height, and the legend strip top border stops 92 mm short of the right frame edge when `side` is false.
    - **Cause:** `src/docs/sheetDxf.ts:257, 326-331`
    - **How it shows:** Stress A3 DXF with `legendStrip: true` and `side: false`: strip top divider stops at `x2 = 318 mm` (`colX`) instead of `frameRightX = 410 mm`; in `tableDxf`, `t.head` uses single-row height `rh = 4.4 mm` (`box.h = 3.6 mm`), forcing `textInBox` to compress multi-word headers horizontally onto one baseline.
    - **Status:** CONFIRMED
    - **Severity:** medium
    - **Fix idea:** Draw the strip top border to `side ? colX : frame.x + frame.w`, and give `t.head` a two-line row height (`2 * rh`) in `tableDxf` matching `tableHeightMm`'s 2-line header budget.

36. **report PDF** — `stampPages` and `stampFrame` render headers, footers, rules, and page numbers in slate blue `rgb(0.36, 0.42, 0.51)` instead of black/neutral grey, and `stampFrame` does not prevent long left/right headers from colliding.
    - **Cause:** `src/docs/pdfTools.ts:20, 32, 37-38`
    - **How it shows:** Every PDF stamped by `stampFrame` (Study Reports) or `stampPages` (merged PDFs, multi-page reports) draws tinted slate-blue `#5c6b82` text/lines; long project names + long report titles overlap at `y = h - 26` with no truncation.
    - **Status:** CONFIRMED
    - **Severity:** low
    - **Fix idea:** Replace `rgb(0.36, 0.42, 0.51)` with neutral grey `rgb(0.27, 0.27, 0.27)` (matching `PRINT.ink2` `#444`) and truncate `headerLeft`/`headerRight` with `…` if their combined widths exceed `w - 2 * inset - 16`.

37. **load schedule PDF** — Custom office format PDF (`sheetsHtml`) and Project Summary PDF (`dashboardPdf`) clip unwrapped overflowing labels via `overflow: hidden` with no ellipsis.
    - **Cause:** `src/docs/sheetPrint.ts:114`, `src/docs/dashboardPdf.ts:71`
    - **How it shows:** Stress custom sheet `DB-GF1` (`customSheetPdfHasEllipsis: false`) and Project Summary `.bl` labels (`dashBlClippedNoEllipsis: true`): long unwrapped cell/bar strings are cut off abruptly mid-character.
    - **Status:** CONFIRMED
    - **Severity:** low
    - **Fix idea:** Add `text-overflow: ellipsis;` to `td` in `sheetPrint.ts:114` and `.bl` in `dashboardPdf.ts:71`.

38. **SLD PDF** — Drawing register PDF inside "Everything as ZIP" (and Export Centre / Drawings register export) lists `"Auto"` instead of resolved paper sizes, and custom grid title blocks show project revisions in PDF vs sheet history in DXF.
    - **Cause:** `src/components/docs/sheetRender.tsx:345`, `src/components/docs/exportCatalogue.ts:171`, `src/model/titleBlock.ts:173`, `src/model/sheetMarkup.ts:173`
    - **How it shows:** `exportEverythingZip` calls `registerRows(set, [], rev?.id)` even though `pages` with resolved `p.size` are already computed right above; custom grid `revisions` cells read `p.revisions` in PDF vs `t.history` in `templateTitleBlockDxf` (and `markupDxf` writes CSS em size as DXF cap height, ~40% taller than PDF).
    - **Status:** CONFIRMED
    - **Severity:** low
    - **Fix idea:** Pass `pages.map((p) => [p.s.id, p.size])` to `registerRows` in `sheetRender.tsx:345`, pass `t.history` into `titleBlockHtml` for custom `revisions` cells, and multiply `markupDxf` text height by `CAP_EM` (`0.716`).


# Voltage Drop Calculation PDF — Audit Findings

Scope: Voltage drop calculation PDF export (`src/docs/voltageDropReport.ts`) and the load flow & voltage drop (`lf`) section of the Calculation report (`src/docs/calcReport.ts`, `src/docs/calcSections.ts`) and Study report (`src/docs/studyReport.ts`, `src/docs/reportFrame.ts`, `src/docs/appendices.ts`, `src/docs/pdfTools.ts`). Existing finding #17 (`nowrap` overflow) is omitted.

Samples rendered and inspected: `sampleProject` (`vd-sample-finals`, `calc-sample`, `study-lf-sample`), `sampleProject` + G+10 busbar riser mockup (`vd-riser`, `vd-failing`), `docs/samples/island-lv-network/Island LV network - scenario A.lvds` (`vd-island`, `calc-island`, `study-lf-island`), `docs/samples/start-levels/01-final-db.lvds` (`vd-01-finaldb`, `study-lf-01`, `calc-01`), and `docs/samples/start-levels/08-generator-and-solar.lvds` (`vd-08-gensolar`).

---

1. **VD1** | **Output:** VD page PDF / Calc report PDF / Study report PDF
   - **Problem:** Missing or invalid cable lengths print literal `NaN` in `Length (m)` and `Vd (V)` cells instead of `—`.
   - **Cause:** `src/docs/voltageDropReport.ts:21,32` (`n = (v, d) => v.toFixed(d)` called unguarded on `r.feeder.lengthM` and `r.vdV`); `src/docs/studyReport.ts:431` (raw `r.feeder.lengthM` passed to `esc`).
   - **How it shows:** `vd-failing` (p. 3, `MDB-1` row `DB-EV` prints `Length (m): NaN` and `Vd (V): NaN` beside `Vd (%): —`); same unguarded `r.feeder.lengthM` path in `studyReport.ts:431`.
   - **Verification:** CONFIRMED
   - **Severity:** high
   - **Fix idea:** Replace raw `.toFixed()` / unguarded `lengthM` output with a finite-checked formatter (`fmtFixed` / `fmtUpTo` returning `—`) in `voltageDropReport.ts` and `studyReport.ts`.

2. **VD2** | **Output:** Calc report PDF / Study report PDF
   - **Problem:** The `lf` (Load flow & voltage drop) section omits all DB final circuits (`scope.finals`) from `Feeders`, `Verification`, and `Overall status`, reporting `PASS` even when a final circuit fails voltage drop.
   - **Cause:** `src/docs/studyReport.ts:406-411,431` (`circuits` excludes `scope.finals`); `src/docs/calcSections.ts:59-69` (`Verification — Voltage drop — worst circuit on each board` inspects only `res(circuits)`).
   - **How it shows:** `calc-island` (p. 1 summary shows `Load flow and voltage drop study: 0 Fail` right next to `C5` failing VD at `4.54 %` under Cable sizing; p. 9–10 report `Overall status: PASS` and omit `SDB-A..D` from Verification); `study-lf-island` (p. 10–11); `calc-sample` & `study-lf-sample` (p. 11 omit `DB-GF1`); `study-lf-01` (p. 10 shows `Circuits checked: 0 pass · 0 warning · 0 fail` and `Nothing in scope`).
   - **Verification:** CONFIRMED
   - **Severity:** high
   - **Fix idea:** Include `scope.finals` (or each DB's worst final circuit, matching `src/docs/compliance.ts:95`) in the `lf` verification table and overall status calculation.

3. **VD3** | **Output:** VD page PDF / Calc report PDF / Study report PDF
   - **Problem:** Generation circuits (Solar PV) are included in load-cable tables with positive kW demand and voltage drop instead of being excluded or reported as voltage rise.
   - **Cause:** `src/calc/voltageDrop.ts:55,61` (`isVdCable` / `vdCandidates` do not exclude `f.generation`, contradicting `voltageDropFigures` at line 154); `src/docs/studyReport.ts:127,431` (`scope.feeders` includes `generation: true` feeders); `src/docs/voltageDropReport.ts` never prints the `vdCases` voltage-rise table.
   - **How it shows:** `vd-sample-finals` (p. 1, `MDB-1` row `DB-PV` prints `Solar PV inverter`, `Load 50.00 kW`, `Vd 0.55 %`, `PASS`); `calc-sample` (p. 10, `Feeders` row `DB-PV`); `study-lf-sample` (p. 16, Appendix A Table 16 row `DB-PV`).
   - **Verification:** CONFIRMED
   - **Severity:** high
   - **Fix idea:** Exclude `f.generation` circuits from voltage-drop load tables in the report builders and render a separate voltage-rise summary table from `vdCases` when generation circuits exist.

4. **VD4** | **Output:** VD page PDF
   - **Problem:** Fractional cable lengths are rounded to whole metres (`toFixed(0)`), contradicting the printed `Vd (V)` and the calculation/study reports.
   - **Cause:** `src/docs/voltageDropReport.ts:32` (`n(r.feeder.lengthM, 0)` rounds `9.5` to `10` and `5.5` to `6`, whereas `vdRow` computes `vdV` with exact `lengthM` and `studyReport.ts:431` prints exact `9.5` / `5.5`).
   - **How it shows:** `vd-island` (p. 2, `MP-01` table prints `C4B` length `10` and `C4C` length `6`, while `calc-island` p. 10 and `study-lf-island` p. 15 print `9.5` and `5.5`; hand-checking `C4B` with printed `10 m` gives `0.98 V` vs printed `0.94 V`).
   - **Verification:** CONFIRMED
   - **Severity:** high
   - **Fix idea:** Format `r.feeder.lengthM` with `fmtUpTo(r.feeder.lengthM, 1)` instead of `toFixed(0)` in `src/docs/voltageDropReport.ts:32`.

5. **VD5** | **Output:** VD page PDF / Calc report PDF / Study report PDF
   - **Problem:** Busducts, in-line transformers, and aluminium cables are mislabelled as copper cables (`Cable (Cu)` with dummy `240 mm²` CSA), and in-line transformers show `Length 0` / `Vd 0.00 %` while silently adding their regulation to downstream `Upstream (%)`.
   - **Cause:** `src/docs/voltageDropReport.ts:18` (hardcoded `'Cable (Cu)'` header); `src/calc/electrical.ts:75` (`cableSizeText` ignores `f.busduct` and `f.inlineTx`); `src/calc/voltageDrop.ts:78-87` vs `src/calc/electrical.ts:257` (`vdRow` omits `inlineTxDropPct` on the transformer row while `upstreamVdOf` adds it downstream).
   - **How it shows:** `vd-island` (p. 1–2: busduct `W0` and transformers `TU1`, `T1` print under `Cable (Cu)` as `4C × 240 mm²` / `3C × 240 mm²`; `TU1` and `T1` show `Length 0`, `Vd 0.00 %`, while `Upstream (%)` jumps `0.01 % → 0.11 %` on `C1` and `0.11 % → 0.48 %` on `C2`); same placeholder cable sizes in `calc-island` p. 10 and `study-lf-island` p. 15.
   - **Verification:** CONFIRMED
   - **Severity:** high
   - **Fix idea:** Rename header to `Cable / busduct` (showing conductor metal when Al is present), display busduct/transformer specs in `cableSizeText`, and include `inlineTxDropPct` in the transformer row's `Vd (%)`.

6. **VD6** | **Output:** Study report PDF
   - **Problem:** Subsection heading `6.6 Motor starting` and its `Table 7` caption are orphaned at the bottom of a page while the table starts on the next page.
   - **Cause:** `src/docs/reportFrame.ts:174-180,202-210` (`h3` has `break-after: avoid`, which binds to `<caption>Table 7</caption>`, but `caption` lacks `break-after: avoid` so Chromium breaks between `<caption>` and `<thead>`).
   - **How it shows:** `study-lf-sample` (p. 10 bottom shows `6.6 Motor starting — limit 10 % source to motor` and `Table 7` alone; p. 11 top starts with the table header).
   - **Verification:** CONFIRMED
   - **Severity:** medium
   - **Fix idea:** Add `caption { break-after: avoid; }` and `thead { break-after: avoid; }` to `REPORT_DOC_CSS` in `src/docs/reportFrame.ts:207-210`.

7. **VD7** | **Output:** Calc report PDF
   - **Problem:** Section starts break poorly across pages, splitting Section 4's `Input` from `Design criteria` and stranding Section 5's heading + `Overall status` alone at the bottom of the page.
   - **Cause:** `src/docs/calcReport.ts:52-68` (`h2` has `break-after: avoid`, which binds only to `<p class="overall">`, while `.calc .overall` has no `break-after: avoid`).
   - **How it shows:** `calc-sample` (p. 9 bottom has `4. LOAD FLOW AND VOLTAGE DROP STUDY` + `Input` while `Design criteria` starts on p. 10; p. 11 bottom orphans `5. SHORT CIRCUIT STUDY` + `Overall status: PASS` right below Section 4's Verification table).
   - **Verification:** CONFIRMED
   - **Severity:** medium
   - **Fix idea:** Add `.calc .overall { break-after: avoid; }` (or group `h2` + `.overall` + opening block with `break-inside: avoid`) in `src/docs/calcReport.ts:52-68`.

8. **VD8** | **Output:** Study report PDF
   - **Problem:** An empty `Feeders` table still produces a dedicated near-blank `Appendix A — Cable calculations` page showing only `Nothing in scope.`.
   - **Cause:** `src/docs/appendices.ts:44-58` (`planAppendices` checks `t.length > 0` rather than whether any table has rows) combined with `.appendix { break-before: page; }` (`src/docs/studyReport.ts:857`).
   - **How it shows:** `study-lf-01` (`01-final-db.lvds`, p. 13 of 15 is ~95 % blank, containing only `APPENDIX A — CABLE CALCULATIONS`, `A.1 Feeders`, `Nothing in scope.`).
   - **Verification:** CONFIRMED
   - **Severity:** medium
   - **Fix idea:** Filter out tables with zero rows in `planAppendices` (`src/docs/appendices.ts:44-46`) and omit the appendix when no non-empty tables remain.

9. **VD9** | **Output:** VD page PDF
   - **Problem:** When more than 10 items fail or warn, the top 10 rows are duplicated back-to-back on pages 1–2 (in `Needs attention` and immediately again in `Items needing attention (all N)`).
   - **Cause:** `src/docs/voltageDropReport.ts:73,77-85` (prints `attention.slice(0, ATTENTION_MAX)` inside `.sum .box` and immediately prints the complete `attention` table underneath).
   - **How it shows:** `vd-failing` (p. 1 renders `FF-LTG`, `DB-GF1-Y3`, `GF-SKT`, `MCC-WP` twice on page 1, and repeats all 10 top items across p. 1–2).
   - **Verification:** CONFIRMED
   - **Severity:** medium
   - **Fix idea:** When `attention.length > ATTENTION_MAX`, either show only the summary count and pointer in the page-1 box or list only the remaining items (`attention.slice(ATTENTION_MAX)`) in the overflow table.

10. **VD10** | **Output:** VD page PDF
    - **Problem:** Failing busbar risers are included in `Needs attention (N)` but omitted from the `Results summary` table counts and `Highest total`, and have a blank `This cable (%)` cell.
    - **Cause:** `src/docs/voltageDropReport.ts:62-63,70-76` (`tally` and `worst` inspect only `rows`, while `attention` appends failing `risers` with `vd: ''`).
    - **How it shows:** `vd-failing` (p. 1 summary table totals `1 warning + 33 fail = 34` while the adjacent box says `Needs attention (35)`; p. 2 row `G+10 Main Busbar Riser` has an empty `This cable (%)` cell).
    - **Verification:** CONFIRMED
    - **Severity:** medium
    - **Fix idea:** Count risers in the summary table (or add a `Risers` row) and `Highest total`, and populate `This cable (%)` for risers with `fig.pct(v.exactTopPct - v.upstreamPct)` (or `—` if `noType`).

11. **VD11** | **Output:** VD page PDF
    - **Problem:** When zero cables are in scope, the page-1 summary box misleadingly states `"Nothing needs attention — every cable is within the limit"` right above `"No cables selected."`.
    - **Cause:** `src/docs/voltageDropReport.ts:77` (checks only `attention.length`, without checking `rows.length === 0 && risers.length === 0`).
    - **How it shows:** `vd-01-finaldb` (`01-final-db.lvds`, p. 1 shows `Cables: 0`, `Pass: 0`, yet asserts `"Nothing needs attention — every cable is within the limit"`).
    - **Verification:** CONFIRMED
    - **Severity:** medium
    - **Fix idea:** Check `rows.length === 0 && risers.length === 0` at `src/docs/voltageDropReport.ts:77` and print `"No cables in scope to check"`.

12. **VD12** | **Output:** VD page PDF
    - **Problem:** `Motor start (%)` is printed as a completely blank column on every non-motor panel table whenever any other panel contains a motor, squeezing `To` into narrow wrapped lines.
    - **Cause:** `src/docs/voltageDropReport.ts:47-54,87-93` (`printedColumns(rows)` computes one global column set across all panels instead of per panel).
    - **How it shows:** `vd-sample-finals` (p. 1–2: `Motor start (%)` is 100 % blank on `MDB-1`, `SMDB-GF`, `SMDB-FF`, `DB-GF1`); `vd-riser` (p. 1–6: blank on 14 of 15 panel tables, squeezing `To` into 4 lines on `BLD-G10-SMDB-*`).
    - **Verification:** CONFIRMED
    - **Severity:** medium
    - **Fix idea:** Compute `printedColumns(rs)` per panel table so `Motor start (%)` (and `Remarks`) only appear on panels that have values in those columns.

13. **VD13** | **Output:** VD page PDF
    - **Problem:** Design basis states `"Each DB's worst final circuit is included (marked)."` even though final circuits are not marked anywhere in the tables, and follows the period with lowercase `"a DB's load"`.
    - **Cause:** `src/docs/voltageDropReport.ts:109` (hardcodes `(marked).` and lowercase `a DB's load`) and `src/docs/voltageDropReport.ts:29-35` (`vdCells` never reads `r.finalCircuit`).
    - **How it shows:** `vd-sample-finals` (p. 1 Design basis reads `Each DB's worst final circuit is included (marked). a DB's load...`; p. 2 row `DB-GF1-Y3` has no marker); `vd-island` (p. 1 & p. 3 rows `C5`, `SDB-B/C/D-RYB1`).
    - **Verification:** CONFIRMED
    - **Severity:** medium
    - **Fix idea:** Append `(worst final)` to `Type` or `Remarks` when `r.finalCircuit` is true in `vdCells`, and capitalize `"A DB's load"` when `vdFinalCircuits` is enabled.

14. **VD14** | **Output:** Calc report PDF / Study report PDF
    - **Problem:** `Overall status` and `Circuits checked` show unexplained, mismatched counts (`23 pass` vs `16 pass`), and `Circuits checked` takes its status styling from non-circuit checks (board loading / motor starting).
    - **Cause:** `src/docs/studyReport.ts:411,426` (`statuses` merges feeders + motor starts + board loadings, while `Circuits checked` tallies `rs` only yet sets `status: worst(statuses)`).
    - **How it shows:** `calc-sample` (p. 9–10: `Overall status: PASS (23 pass)` vs `Circuits checked: 16 pass`); `study-lf-sample` (p. 10: `23 pass` vs `16 pass`); `study-lf-01` (p. 10: `Overall status: PASS (1 pass)` vs `Circuits checked: 0 pass`).
    - **Verification:** CONFIRMED
    - **Severity:** medium
    - **Fix idea:** Use `worst(rs.map((r) => r.vdStatus))` for the `Circuits checked` status and display separate summary lines for board loading and motor-start checks in `src/docs/studyReport.ts:424-427`.

15. **VD15** | **Output:** VD page PDF / Calc report PDF / Study report PDF
    - **Problem:** Design basis / criteria omit key calculation basis parameters: the motor-start VD limit (`10 %`) is absent from VD page Design basis, conductor temperature (`1.2 × R20`) is absent from `lf` Design criteria/Method when `vdTempC` is unset, and `System`/`Method` hardcode `project.voltageV` on multi-voltage networks (11 kV / 400 V).
    - **Cause:** `src/docs/voltageDropReport.ts:106-110` (omits motor-start limit, riser/inline-tx method, and per-board voltages); `src/docs/calcSections.ts:62` (omits conductor temperature row unless `p.vdTempC !== undefined`); `src/docs/studyReport.ts:413-419` (`Method` omits operating temperature and states transformer regulation is excluded even when inline transformers exist).
    - **How it shows:** `vd-sample-finals` (p. 1 Design basis omits the `10 %` motor-start limit); `vd-island` (p. 1 says `% of 400 V` despite 11 kV `HV11`/`T1-HV`); `calc-sample` & `study-lf-sample` (p. 10 omit `1.2 × R20` conductor temperature).
    - **Verification:** CONFIRMED
    - **Severity:** medium
    - **Fix idea:** State the motor-start limit (when motors exist) and multi-voltage/riser/inline-tx notes in `voltageDropReport.ts:106-110`, and always show conductor temperature basis (`1.2 × R20` when unset) in `calcSections.ts:62`.

16. **VD16** | **Output:** VD page PDF
    - **Problem:** Uncalculated (`NaN`) failures sort to the bottom of the `FAIL` list instead of the top, and an oversized busbar riser (`noType`) prints `z = 0.000 mΩ/m` followed by an empty header-only table.
    - **Cause:** `src/docs/voltageDropReport.ts:72` (`(b.total || 0) - (a.total || 0)` treats `NaN` as `0`); `src/docs/voltageDropReport.ts:114-118` (unconditionally prints `z` and `<table class="grid"><thead>...</thead><tbody></tbody></table>` when `v.noType` is true).
    - **How it shows:** `vd-failing` (p. 3: `DB-EV | Not calculated | FAIL` appears last among all 34 FAILs); empty riser table and `z = 0.000 mΩ/m` proven by `voltageDropReport.ts:114-118` and `busbar.ts:413`.
    - **Verification:** CONFIRMED
    - **Severity:** medium
    - **Fix idea:** Sort non-finite `total` values first among `FAIL` rows in `voltageDropReport.ts:72`, and omit `z = ...` and the empty `<table>` when `v.noType` is true.

17. **VD17** | **Output:** Study report PDF
    - **Problem:** Running header text, footer text, and horizontal divider rules are rendered in slate-blue RGB rather than monochrome black-and-white/greyscale.
    - **Cause:** `src/docs/pdfTools.ts:19,31` (`const grey = rgb(0.36, 0.42, 0.51)`, i.e. `#5C6B82`).
    - **How it shows:** `study-lf-sample` (p. 10, 11, 16) and `study-lf-island` (p. 10, 11, 15) render blue-tinted headers, footers, and rules, conflicting with the black-and-white PDF requirement.
    - **Verification:** CONFIRMED
    - **Severity:** low
    - **Fix idea:** Change `rgb(0.36, 0.42, 0.51)` in `src/docs/pdfTools.ts:19,31` to neutral greyscale `rgb(0.27, 0.27, 0.27)` (`#444`).

18. **VD18** | **Output:** VD page PDF
    - **Problem:** `FAIL` status cells are styled inconsistently—boxed (`[FAIL]`) in `Items needing attention`, but unboxed bold `FAIL` in the page-1 `Needs attention` box, panel tables, and busbar riser tables.
    - **Cause:** `src/docs/voltageDropReport.ts:84` wraps `STATUS_TEXT[a.st]` in `statusSpan(...)` (triggering `.bad > .st`), whereas lines `79`, `91`, and `117` omit `statusSpan(...)`.
    - **How it shows:** `vd-failing` (p. 1 shows unboxed `FAIL` in the top box and boxed `[FAIL]` directly underneath; p. 3–8 show unboxed `FAIL`); `vd-island` (p. 1 & p. 3 show unboxed `FAIL` on `C5`).
    - **Verification:** CONFIRMED
    - **Severity:** low
    - **Fix idea:** Wrap `STATUS_TEXT[...]` in `statusSpan(...)` at `src/docs/voltageDropReport.ts:79,91,117` so all `FAIL` cells share the same boxed badge.

19. **VD19** | **Output:** VD page PDF
    - **Problem:** More than 2 decimals are printed in multiple VD fields—most inconsistently 3-decimal riser `Vd (%)` next to 2-decimal `Total at end (%)` and 2-decimal cable `Vd (%)`.
    - **Cause:** `src/docs/voltageDropReport.ts:117` (`g.vdPct.toFixed(3)`), `:32` (`n(r.mvPerAm, 3)`), `:33` (`n(r.vdBasis.pf, 3)`), `:108` (`resistanceFactor(...).toFixed(3)`), `:114` (`(v.zOhmPerM * 1000).toFixed(3)`).
    - **How it shows:** `vd-riser` (p. 6 prints riser `Vd (%)` as `0.386`, `0.000`, `0.102` beside `Total at end (%)` `0.39`, `0.49`, and `z = 0.080 mΩ/m`); `vd-sample-finals` (p. 1 `mV/A/m` prints `0.144`, `1.510`); `vd-failing` (p. 3 `R20 × 1.275`).
    - **Verification:** CONFIRMED
    - **Severity:** low
    - **Fix idea:** Format riser section `Vd (%)` with `fig.pct(g.vdPct)` (2 decimals) to match `Total at end (%)` and cable `Vd (%)`, and round secondary VD coefficients to 2 decimals where extra precision is unnecessary.

20. **VD20** | **Output:** VD page PDF
    - **Problem:** Panel section headings duplicate the board ID when `board.name === board.id` (`GEN – GEN (MDB)`) and repeat the board kind after names already ending with it (`SMDB-GF – Ground floor SMDB (SMDB)`).
    - **Cause:** `src/docs/voltageDropReport.ts:92` (`${esc(board.id)} – ${esc(board.name)}${board.kind ? ` (${esc(board.kind)})` : ''}`).
    - **How it shows:** `vd-island` (p. 1–3: all 11 headings repeat the ID, e.g. `GEN – GEN (MDB)`, `SDB-A – SDB-A (DB)`); `vd-sample-finals` (p. 2: `SMDB-GF – Ground floor SMDB (SMDB)`, `MCC-1 – Pump room MCC (MCC)`).
    - **Verification:** CONFIRMED
    - **Severity:** low
    - **Fix idea:** Omit `– ${board.name}` when `board.name === board.id` and omit `(${board.kind})` when the name already ends with `board.kind`.

21. **VD21** | **Output:** Calc report PDF / Study report PDF
    - **Problem:** The `Motor starting` table prints generic load type (`Motor (DOL)`) in the `Motor` column instead of the motor's equipment name (`Water pump`).
    - **Cause:** `src/docs/studyReport.ts:433` (places `r.toType` instead of `r.toName` in the `Motor` column).
    - **How it shows:** `calc-sample` (p. 11) and `study-lf-sample` (p. 11) print `MCC-WP | MCC-1 | Motor (DOL)` without `"Water pump"`.
    - **Verification:** CONFIRMED
    - **Severity:** low
    - **Fix idea:** Print `${r.toName} (${starterInfo(starterOf(r.feeder)).short})` (or split into `Motor` and `Starter` columns) at `src/docs/studyReport.ts:433`.

22. **VD22** | **Output:** Calc report PDF / Study report PDF
    - **Problem:** Numeric columns in `lf` tables (`Busbars`, `Feeders`, `Motor starting`, `Verification`) are left-aligned instead of right-aligned, and `Feeders` rows follow raw array order rather than board supply order.
    - **Cause:** `src/docs/studyReport.ts:764` (`cellHtml` outputs plain `<td>` without `class="n"` for numeric/`Figure` cells) and `src/docs/studyReport.ts:125-128` (`scope.feeders` keeps `project.feeders` insertion order instead of `boards` order).
    - **How it shows:** `calc-sample` (p. 10–11) and `study-lf-sample` (p. 10–11, 16): numeric columns are left-aligned, and `INC-DBGF1` (from `SMDB-GF`) appears last at row 16 after `MCC-1` instead of with the other `SMDB-GF` feeders.
    - **Verification:** CONFIRMED
    - **Severity:** low
    - **Fix idea:** Add `class="n"` right-alignment for numeric/`Figure` columns in `tableHtml`/`cellHtml` (`studyReport.ts:764-765`) and order `scope.feeders` by `boards` supply order (`studyReport.ts:125-128`).

23. **VD23** | **Output:** VD page PDF / Calc report PDF / Study report PDF
    - **Problem:** Inconsistent labels, units, and summary styling: `Fail` count `0` is bolded as an error, `Loading` omits `(%)` while `% of nominal` has it, `Method` writes `kVAr` instead of `kvar`, `Motor start (%)` mixes `value / limit — exceeds` in a left-aligned cell, and riser tables show lowercase `concentrated`/`distributed` tokens plus a zero-length `0.0 m` row.
    - **Cause:** `src/docs/voltageDropReport.ts:75` (unconditional `class="n bad"` on `t.bad`), `:28` (`startText`), `:116-117` (raw `g.kind` and `0.0 m` segment); `src/docs/calcReport.ts:86` (unconditional `class="bad"` on `t.bad`); `src/docs/studyReport.ts:414` (`kVAr`), `:429` (`Loading` without `(%)`).
    - **How it shows:** `vd-sample-finals` (p. 1 bold `0` under `Fail`; p. 2 `2.33 / 10` left-aligned); `vd-riser` (p. 6 lowercase `concentrated`/`distributed` and `riser foot → Ground floor | 0.0 m | 0.000`); `calc-sample` (p. 10 `kVAr`, `Loading` repeating `%` per cell).
    - **Verification:** CONFIRMED
    - **Severity:** low
    - **Fix idea:** Apply `bad` styling only when `t.bad > 0`, use `Loading (%)` header without per-cell `%`, standardize `kvar`, capitalize riser `Part` labels and omit zero-length rows, and format `Motor start (%)` consistently.

## Decisions (2026-12-19, "go with the recommendations on all seven")

1. Lean reports: one cover page holding identification, revision history and sign-off; calculation record moves to an appendix. A single study prints alone with the running header and footer only. Full listings go to an appendix; repeated warnings are grouped by board, every FAIL is listed on page 1. The common rules in the lean proposal (number formats, units in headers, five status words, Page X of Y, break hygiene, no internal clutter or blank columns) apply to every report.
2. Voltage drop result errors VD1–VD5, VD15, VD16 are fixed now.
3. SLD sheets: schedule rows and legend entries that do not fit spill onto continuation sheets (#4, #8, #33), as the DXF already does.
4. The single-SLD PDF includes the cable schedule when cable references are shown (#6).
5. Excel: room and remarks text wraps and rows grow to fit (#14).
6. SLD PDFs print fully black-and-white, status colours and markups included (#5).
7. Drawing register shows the real paper size; title-block revisions come from the sheet's own history in PDF and DXF alike (#38).
