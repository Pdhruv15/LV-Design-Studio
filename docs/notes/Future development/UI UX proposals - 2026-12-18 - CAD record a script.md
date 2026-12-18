# UI UX proposal – CAD record a script (2026-12-18)

Status: **Approved 2026-12-18** (D1–D5 as recommended). To be built in one PR. **Built in PR 1062 (v2.513).**

E3 (RECORD and STOP), the last item of the drafting commands proposal (9 Nov 2026), redrawn on the app of 18 Dec 2026. SCRIPT (E2) is built; RECORD writes the file that SCRIPT plays.

Mockup: `docs/mockups/cad-record-mockup.html` (image: `cad-record-mockup.png`).

![Design CAD: record a script (E3)](../../mockups/cad-record-mockup.png)

## What the app does today

| | Today |
|---|---|
| SCRIPT (**built**, v2.497) | `src/model/cadScript.ts` (`parseScript`, `scriptRefusal`, `scriptEcho`) and the play loop in `CadPage.tsx` (the effect that plays one line per render). A line is a command, a value, an option letter, `x,y`, `@x,y`, `@d<angle`, or empty (Enter). A line whose first non-blank character is `;` is a comment and is skipped. One undo step for the whole file. The file is chosen with a hidden file input (`.scr`, `.txt`) in the page. |
| A typed line | `CadCommandLine` calls `onRun`, which is `run(text)` in `CadPage.tsx`. Space, right-click Enter and the menus reach the same `run`. |
| A clicked point | The canvas calls `click(at, pixel)` (`onClick={click}`). `at` is in **drawing units** (the plan's own unit: mm, cm, m, in or ft; `units.factor` turns it into metres). The point is already snapped when it arrives. |
| A typed point | `typedPoint` (`cadSketch.ts`) reads `x,y`, `@dx,dy`, `@d<angle`. The result goes straight to `click(p, 1e-9)`. So a typed `x,y` is in **the same units** as `at`: no conversion. |
| Object picks | At `Select objects:` prompts a typed `x,y` does **not** pick in practice. Pick-first tools (Mirror, Scale, Array, Text height, Join…) do not read a typed point there. Move, Copy and Rotate do pass it to `click`, but with a pick radius of `pickR * 1e-9` (zero), so only a point exactly on a drawn line would hit. |
| Esc | Ends the running command (`*Cancel*`). SCRIPT has no line that means Esc: a `; Esc` comment is skipped and the command stays open. |
| View-only commands | Zoom (all forms, `zoomPrev`, `zoomSel`), Pan, Regen and the layer palette. They change no drawing. |
| Refused in a script | `scriptRefusal`: NEW, OPEN, CLOSE, SAVE (all forms), SAVEAS, export, PLOT, PUBLISH, WBLOCK, EXIT, SCRIPT. |
| Undo | `UNDO` and `REDO` are not refused in a script, so they would undo the script's own steps. |
| Saving a text file | `saveText(name, content, filterName, ext, ctx)` in `src/util/files.ts`. Desktop: the save dialog `files:saveText` (`electron/main.cjs`, `showSaveDialog`), answer is the path or none (Cancel). Browser: a download, no Cancel. Message `Saved recorded.scr` or `Downloaded recorded.scr`. The build would use this path with the filter `Design CAD script (.scr)`. |
| RECORD, STOP | Neither exists. |

## The commands

| # | Command | Prompts | Result |
|---|---|---|---|
| E3 | **RECORD** | — | `RECORD  Recording: every command and answer you type or click is kept. STOP saves it.` Each kept line is not echoed (the history stays as it is). |
| E3 | **STOP** | A save dialog (`.scr`, name `recorded.scr`) | `STOP  14 lines kept in recorded.scr` · nothing recorded: `STOP  Nothing was recorded.` · Cancel in the dialog: `STOP  Not saved; the recording is dropped.` RECORD while recording: `RECORD  Already recording (6 lines so far). STOP saves it.` |

STOP with no recording running says `STOP  Not recording. RECORD starts it.` (an added line, not in the table above).

## What is written

- **Typed lines** as typed, one per line: command names, values, option letters, `x,y`, `@x,y`, `@d<angle`. A typed Enter is an empty line.
- **A clicked point** as `x,y`, absolute, **in the drawing's own units** (the same units SCRIPT reads back, so no conversion). The point is the snapped one the canvas gave. Rounded to 2 decimals for mm, cm and in, and to 3 for m and ft; trailing zeros dropped (`12.4,8.15`). A later typed `@5,0` is kept as typed: in the replay it is measured from the same clicked point.
- **A command started from the ribbon or a menu** is written by its typed name, from the line the command line already says when a tool starts.
- **Esc** is written as `*Cancel*`, and SCRIPT learns one thing in the same PR: a line `*Cancel*` plays as Esc. Without that, a recorded Esc could not be replayed.
- **Zoom, pan, wheel and regen** are not written (D2).
- **Commands SCRIPT refuses** (save, plot…) are written as a comment, `; SAVE (not run from a script)`, so the file still runs.
- **UNDO and REDO** are written as a comment, `; UNDO (not written)`. The work that was undone is still in the file; the engineer deletes those lines in a text editor. This is simplest and true: a replayed `UNDO` would undo the script's own steps.
- **Object picks** (D3): the app cannot pick by a typed point, so the pick is written as `; picked 3 objects (pick them again)` followed by the Enter that ended the pick. SCRIPT learns this one comment form: at a line `; picked …` it stops and says `SCRIPT  Line 9: pick the 3 objects, then press Enter. The script goes on after that.` The object picks stay with the user.
- The file starts with one comment line, `; recorded.scr: recorded in Design CAD`. It is not counted in `lines kept`.

## Sample

Drawing in metres. Record two named layers, a line from a clicked point to `@5,0`, a text. The history, as typed, then the file STOP saved, then the replay.

```
 1  ; recorded.scr: recorded in Design CAD
 2  LAYER N E-LIGHT
 3  LAYER N E-POWER
 4  CLAYER E-POWER
 5  L
 6  12.4,8.15
 7  @5,0
 8
 9  ; SAVE (not run from a script)
10  T
11  12.4,9
12
13
14  PUMP ROOM
15
```

- Line 6: the point that was **clicked** at 12.4, 8.15 m. Line 7 was typed. Line 8 is Enter (ends LINE). Line 9: Ctrl+S pressed while recording. Lines 12 and 13: Enter for height and rotation. Line 15: Enter ends TEXT.
- STOP: `STOP  14 lines kept in recorded.scr` (lines 2 to 15).
- SCRIPT of that file: `SCRIPT  recorded.scr: 13 lines run · ⌘Z undoes it all` (15 lines, 2 comments). The drawing: the 2 layers, a 5 m line from 12.4,8.15 to 17.4,8.15, the text PUMP ROOM at 12.4,9. Same as the recording.

## Right-click and ribbon

None (D5). Typed commands only.

## What changes, what stays

- **Changes:** RECORD, STOP; SCRIPT reads two extra things (`*Cancel*` and `; picked …`).
- **Stays:** the command line, the history, every tool and prompt, the status bar, the ribbon, Options. Recording changes no drawing and prints nothing but its own lines.

## How it would be built (after approval)

One PR. A pure `src/model/cadRecord.ts` (`recordLine`, `recordPoint`, `recordedText`) with unit tests. RECORD and STOP in `cadCommands.ts` and `CadPage.tsx`. Two hooks: one where a typed line runs (`run`), one where a clicked point is given (`click`). STOP saves with `saveText`. A version number and a What's new entry.

## Decisions

- **D1. Showing that it records:** a history line at RECORD and STOP only, no new mark on screen (recommended); or a small "Recording" mark in the status bar (a UI change). **Approved.**
- **D2. View commands:** zoom and pan are not written (recommended); or written too. **Approved.**
- **D3. Object picks:** write `; picked 3 objects (pick them again)` and SCRIPT stops at that line asking for a pick (recommended; a typed `x,y` cannot pick here, see "Today"); or only typed input is recorded and picks are left out silently. **Approved.**
- **D4. Where it is saved:** a save dialog at STOP (recommended); or into a Scripts folder in the LV Database. **Approved.**
- **D5. Ribbon:** none; typed commands only (recommended); or Record / Stop buttons beside Run script. **Approved.**
