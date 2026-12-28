# UI UX proposal: Sheets — Compare with project, Check sheet, Insert function

Status: waiting for approval. Mockup: `docs/mockups/sheets-review-check-formulas-mockup.html` (and `.png`).

Follows stages 5 and 6 of `UI UX proposals - 2026-11-13 - Sheets (built-in Excel editing).md`. Ideas were collected with an outside AI tool and checked against the code. The sample board in the mockup is made up.

## Step 1: Compare with project (Review tab)

- A side panel lists each typed value not yet applied: cell, circuit, field, project value, typed value, and what happens after Apply (no problem, check, or refused with the reason).
- Tick the lines to apply or discard. A refused line is never applied; ticking it is only for Discard. Clicking a line goes to its cell.
- New circuit rows typed in the sheet are listed as one line each.
- Reuses the trial run in `src/docs/sheetApply.ts` (`pendingMarks`, `applyLinked`). New: applying only the ticked lines, and showing the check for a typed length and load. Today only a typed MCB, wire or earth gets that check, so a longer cable that fails on voltage drop shows no warning before Apply.

## Step 2: Check sheet (Electrical tab)

- A side panel for the linked DB: circuits that fail, circuits to check, phase unbalance, and data required.
- Clicking a line goes to the row. Next problem steps through the lines. Next board opens the sheet of the next board with a problem.
- Reuses `src/docs/scheduleCheck.ts` and `src/calc/phaseBalance.ts`, so it agrees with the Load schedule page.
- Checks the project values. Values typed but not applied are shown in Compare.
- DB sheets first. Panel sheets (MDB, SMDB, MCC) have no such check in Sheets yet.

## Step 3: Insert function and Show formulas (Formulas tab)

- Insert function: a list by group (Electrical, ELV, Maths and logic), one box per input with its unit, the result as you type, then Insert.
- Show formulas: the grid shows formulas in place of results. View only; PDF and Excel files do not change.
- New: a name, unit and short description for each input. They are only in code comments now.

The Data tab stays greyed out. Changes since last revision, Comments and Lock linked columns stay greyed out on the Review tab.

## Decisions

| # | Question | Recommended |
|---|---|---|
| S1 | Build order | 1, 2, 3, one PR each |
| S2 | Apply to project on the Home and Electrical tabs | Keep as it is; Compare is optional |
| S3 | A typed value that would fail a check | May be ticked, with the reason shown |
| S4 | Quick fixes in Check sheet, such as a larger cable | Leave out; they are on the Load schedule page |
| S5 | "Data required" covers | Circuits with no cable length, no load, or missing cable data |
| S6 | A typed MCB rating that is not in the breaker list, such as 18 A | Accept it, and show "Not in the breaker list" in Compare. Today it is accepted with no message |

## Later, each needing its own proposal

Edit database tables in Sheets; add spare and renumber; freeze heading rows; catalogue look-ups; balance phases; rotate heading and units; column rules; changes since last revision.
Sort needs care: the rows of a linked sheet follow the project's circuit order, so it should start with unlinked sheets only.
