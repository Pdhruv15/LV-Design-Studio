# UI UX proposal – CAD shortcuts and command files (2026-12-16)

Status: **Approved 2026-12-16** (D1–D5 as recommended, and LAYER N takes a name). To be built in one PR. **Built in PR 1025 (v2.484).**

Batch 7 of the drafting commands proposal (9 Nov 2026), redrawn on the app of 16 Dec 2026 (v2.481): ALIASEDIT opens the typed-names window that is already built, and SCRIPT plays a plain text file of commands.

Mockup: `docs/mockups/cad-shortcuts-mockup.html` (image: `cad-shortcuts-mockup.png`).

![Design CAD: shortcuts and command files (batch 7)](../../mockups/cad-shortcuts-mockup.png)

## What the app does today

| | Today |
|---|---|
| E1 own typed names (**built**, v2.278) | Options (OP) has the page `Shortcuts & aliases` (`src/model/cadOptions.ts`, `CadOptions.tsx`) with two tabs, **Typed names** and **Keys**. Every command is a row with its standard names and a `+` to add a name of your own (letters and digits, 16 at most). `cadCommand(c, own)` (`cadCommands.ts`) finds the standard names first, then yours. |
| Built-in names | Cannot be removed or taken over: they have no `×`, and a name that is already a standard name, or one of yours, is refused under the row in red (`aliasProblem` in `cadShortcuts.ts`: `LL is the typed name of Line. Choose another.`). The page says: "The standard names stay." Only your own names have `×`; `Reset all` clears your own. |
| Export and import | One settings file for everything: Export… and Import… on General and on this page (`Design CAD settings.json`: Options, typed names, keys and the libraries of this computer). An import is held until OK; Cancel leaves everything as it was. There is no file of typed names alone. |
| Where they are kept | In the user's Preferences (`prefs.app.cadAliases`, `cadKeys`, saved by `savePrefs` in the browser storage of the app), so per user **on this computer**. The 9 Nov note planned an `aliases.json` in the LV Database; that was not how it was built. |
| `ALIASEDIT` | Not a typed name. `OP` opens Options at the page last used; the page remembers its place (`lvds.cad.optPage`), and the Typed names / Keys tab is not kept, so the page always opens on Typed names. |
| E2 `SCRIPT`, `SCR`, E3 `RECORD` | None of the three exists. |
| A typed line | `run(text)` in `CadPage.tsx` is the one place a typed line goes: a command name, a value at a prompt, an option letter, or Enter (empty). The same function serves Space, right-click Enter and the menu items (`cad.actions.current.command`). The answer is only a message in the command history; `run` returns nothing. |
| Refusal | An unknown name says `Unknown command "LAYR". Press F1 for the list.`; a wrong option says `"X" is not an option.` plus the prompt. Many prompts answer a wrong value by asking again, without a failure signal. |
| Points | **Yes, `x,y` can be typed at a point prompt today**: `typedPoint` (`cadSketch.ts`) takes `x,y`, `@dx,dy` (from the last point), `@d<angle` and a plain distance. `@` needs a point before it; at the first point it is refused. Values are in the drawing's units. |
| Esc | Ends the running command (`*Cancel*`). |
| Undo | Every change is its own undo step; `onChange(next, message, join)` can join a change to the step before it. |
| New layers | `LAYER N` adds a layer with the next free name (`Layer1`, `Layer2`…); it is renamed in the layer palette. There is no typed way to give it a name yet (`LAYER N <name>` is added with SCRIPT). `CLAYER E-POWER` sets the current layer. |
| Text | `TH` then `3.5` sets the height of new text; `T`, a point, height, rotation, the words, then Enter ends it. The prompts depend on the text style (a style with a fixed height skips the height prompt), so a script is tied to the prompts it was written for. |
| Files | The Open dialog (`cad:openBytes`, `electron/main.cjs`) offers `.dwg` and `.dxf` (and `.dwt`) and starts in the projects folder; it does not remember a folder of its own. There is no picker for text files in Design CAD. The LV Database folder (`DATABASE_FOLDER`, `src/database/database.ts`) holds the workbooks; it has no scripts folder. |
| Open PRs 1020, 1021 | Both are about the **Project Assistant's** command JSON (checks, then MCP tools `run_command`, `check_command`). Neither touches `run` in `CadPage.tsx` or a Design CAD typed line. See "How the open PRs relate". |

## The commands

Item numbers E1 to E3 are those of the drafting proposal (Group E). The decisions further down are Decision D1 to D5.

| # | Command | Prompts | Result |
|---|---|---|---|
| E1 | **ALIASEDIT** | — | Opens Options at `Shortcuts & aliases`, Typed names tab. Nothing else new: the window is built. |
| E2 | **SCRIPT**, SCR | A file picker (`.scr`, `.txt`) → runs it | Each line is typed into the command line as if typed: a command, a value, an option letter, `x,y` or `@x,y` for points; an empty line is Enter; `;` starts a comment. The history shows each line as `SCRIPT  12: LAYER` then its message. Stops at the first line refused: `SCRIPT  Stopped at line 14: "LAYR" is not a command.` Esc stops it: `SCRIPT  Stopped by Esc at line 9 of 40.` End: `SCRIPT  layers.scr: 40 lines run · ⌘Z undoes it all`. One undo step for the whole file (D3). Commands that open a file window, save, close or quit are refused in a script (`SCRIPT  Line 3: SAVE is not run from a script.`). |
| E3 | RECORD / STOP | — | Not in this batch (D1). |
| E2a | **LAYER N** `<name>` (added on approval) | `LAYER N E-LIGHT` | Adds a drawn layer with that name; the same naming rules and refusals as Rename in the layer palette. Message `LAYER  E-LIGHT added · ⌘Z to undo`. A name already used: `LAYER  E-LIGHT already exists.` `LAYER N` with no name keeps today's behaviour (`Layer1`, `Layer2`…). |

Rules of the file:

- One line, one thing typed. Empty line = Enter. A line whose first non-blank character is `;` is a comment; so is the end of a line after ` ;`. Comment lines are not counted as run.
- Lines are numbered from 1 as in a text editor, comments and empty lines included.
- Refused in a script: OPEN, NEW, SAVE (all forms), SAVEAS, CLOSE, CLOSEALL, PLOT, PUBLISH, EXIT and SCRIPT itself. Each is named and the script stops.
- On a stop, the drawing goes back to what it was before the script (D4). The message for a stop adds a second history line: `SCRIPT  Nothing was changed.`

Sample file, `office-setup.scr` (13 lines: 1 comment, 12 run), with named layers:

```
 1  ; office-setup.scr: two named layers, a text height, a title note
 2  LAYER N E-LIGHT
 3  LAYER N E-POWER
 4  CLAYER E-POWER
 5  TH
 6
 7  3.5
 8  T
 9  20,10
10
11
12  OFFICE SETUP
13
```

Line 6 is Enter: with nothing picked, TH first asks which texts to change and Enter means "the height for new text" (found when the sample was run in the built app; the proposal had left it out). Lines 10 and 11 are Enter (height and rotation kept); line 13 ends TEXT. Result in a drawing without these layers: layers `E-LIGHT` and `E-POWER` (current), new text 3.5 mm on paper, and the note "OFFICE SETUP" at 20,10. (A drawing that already has a layer of that name stops the script at line 2: `LAYER  E-LIGHT already exists.`)

History of the run: `SCRIPT  office-setup.scr: 12 lines run · ⌘Z undoes it all`.

## How it would work inside the app

`run` reads the state of the screen (the tool, the points, the prompt in use) from the last render, so a script cannot call it eleven times in a row. It would play one line, wait until the screen has taken that line, then play the next. A line is "refused" when its message is `Unknown command…`, `is not an option`, or the script's own refusal list (`scriptRefusal`). That catches a mistyped command and a wrong option letter. It does not catch a value the prompt only asks again for; the script would then wait at that prompt and the next line would answer it. This is the weak point of any file of typed lines; the stop on Esc and the one undo step are the safety.

## How the open PRs relate

PR 1020 (a shared policy for the Assistant's command JSON, `src/assistant/policy.ts`) and PR 1021 (MCP `run_command`, `check_command`, `mv_schedule`) are for the Project Assistant: they check and run commands that create boards and levels, not drawing commands. They do not change `run` in `CadPage.tsx`, so SCRIPT does not depend on them and does not clash with them. Once merged, the only link is the idea: a policy that refuses a line before it runs (`scriptRefusal` would be the Design CAD sibling), and later an MCP tool could hand a file of lines to the same SCRIPT path. That is not part of this proposal.

## Right-click and ribbon

None. Typed commands only (D5).

## What changes, what stays

- **Changes:** SCRIPT and the ALIASEDIT name.
- **Stays:** the Options window and its Shortcuts & aliases page exactly as built, the keys, the settings file, Preferences. Plots and PDFs stay black-and-white.

## How it would be built (after approval)

One PR. A pure `src/model/cadScript.ts` (`parseScript` for lines and comments, `scriptRefusal`) with unit tests. SCRIPT drives the existing command-line path line by line, a file picker for `.scr` and `.txt` beside the Open dialog's, and the ALIASEDIT name added to `cadCommands.ts` to open Options at the page. A version number and a What's new entry.

## Decisions

- **D1. Scope:** ALIASEDIT (opens the built page) and SCRIPT now; RECORD later (recommended); or RECORD too. **Approved.**
- **D2. Where scripts come from:** picked with the file picker each time, the last folder remembered (recommended); or a Scripts folder in the LV Database with a list to pick from. **Approved.**
- **D3. Undo:** the whole file is one undo step (recommended); or one step per command. **Approved.**
- **D4. Errors:** stop at the first refused line, the drawing as it was before the script (recommended); or skip the line and go on. **Approved.**
- **D5. Ribbon:** none; typed commands only (recommended); or a Run script button on the Output or Manage panel. **Approved.**
