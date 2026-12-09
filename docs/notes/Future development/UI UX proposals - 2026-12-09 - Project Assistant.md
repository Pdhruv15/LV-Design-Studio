# Project Assistant — plan (2026-12-09)

Status: proposal. Nothing is built. Four decisions below are needed before any UI work.

Studies: [Creation study](https://claude.ai/artifact/NLZBWXQHMUnzWR5A5hDHE1) ·
[Navigation study](https://claude.ai/artifact/2Lyt55KmnKyAjDTRUTCeKP) ·
[Mockup](https://claude.ai/artifact/FojBmmxJXxWQ1JVoYFzMxx)

## Agreed scope

- Version 1 = creation at project setup + read-only navigation.
- Safe edits (rename panels) come later.
- Creation fills the existing **Build hierarchy** planner (`planBatchHierarchy`) and its
  "Review & create" step. One undo step. The assistant never chooses ratings, cable sizes,
  breakers or loads; the planner's placeholders stay.
- Navigation reuses the Search ⌘K command list (`filterCommands`) and the read-only tools
  `list_panels`, `get_panel`, `circuit_results`, `project_summary`, `run_checks`, `list_changes`.
- Rules-based command reader first. An optional offline model (Qwen3 0.6B through
  node-llama-cpp, Apache 2.0 / MIT) later, desktop only, forced into the same fixed JSON shape.
- Fully offline. It reads only what the user types, never text from imported drawings or files.

## What the code already has

| Need | Existing piece | Gap |
| --- | --- | --- |
| Board structure draft | `planBatchHierarchy(project, spec, edits)` in `src/model/hierarchyBuilder.ts`; `applyHierarchy` in `src/model/hierarchy.ts` | Planner allows 5,000 per command; the assistant needs its own cap (50 boards) |
| One undo step | `BuildHierarchyDialog` `onCreate(next, message)` | None |
| Names | `sequence()` continues MDB-01, SMDB-01…; `names` prefixes; `renameByLevel()` in `src/model/renamePanels.ts` | Level names (SMDB-GF) only by renaming after create |
| Buildings and levels | `addBuilding`, `addLevel` in `src/model/buildingEdit.ts` | None |
| Job folder | Folder templates (`src/model/folderTemplate*.ts`, `projectFolderPlan.ts`) | Wire one call |
| Go to | `Command` list + `filterCommands` in `src/components/CommandPalette.tsx` | Every typed word must match; no short forms |
| Questions | Tools in `src/headless/tools.ts`, `list_changes` in `editTools.ts` | Each tool opens a project **file** (`open(args, ctx)`); it must also run on the open project and its current results |

## Steps

Each step is one branch and one PR, with tests. Steps 1–3 change no screen.

1. **Command reader (no UI).** New `src/assistant/`: `parse(text) → Intent | Question | Unclear`,
   one fixed JSON shape (the same shape the model must emit later). Short-forms dictionary
   (MDB, SMDB, EMDB, DB, MCC, TPN, SPN, GF, FF, RF, B1…) that users can extend.
   A test set of typed sentences with expected intents.
2. **Creation adapters (no UI).** Intent → `BatchHierarchySpec` → `planBatchHierarchy`;
   building and levels → `addBuilding` / `addLevel`; project details; job folder from a template.
   Rules: add only, never rename or delete, new names take the next free number, at most 50
   boards per command, one question when a parent board or level is unclear.
   Each command and result goes into the change log.
3. **Navigation adapters (no UI).** Split each read-only tool into a file-opening wrapper and a
   pure body that takes `(project, run)`, so the CLI/MCP keep their behaviour and the assistant
   uses the open project. Go-to uses the ⌘K command list with short forms on top.
   Answers copy the app's own figures, cap lists at 50, and say when results are older than the
   last change (offer Run F5).
4. **Assistant UI.** Only after decisions 3 and 4 and approval of the mockup screens.
   Creation shows the planner's review step; Create applies it as one undo.
5. **Optional model (later, desktop).** node-llama-cpp in a background process, JSON-schema grammar,
   used only when the rules return Unclear. Downloaded from Settings, pinned version and file hash,
   licence files shipped, loads on open, unloads after 10 minutes idle. Same test set must pass
   before any model change.
6. **Safe edits (later).** Rename panels through the existing rename functions, same preview and undo.

## Decisions needed before building

1. **Setup only for new projects, or also add-only in existing projects?**
   Recommendation: also add-only in existing projects. The planner already continues numbering
   after existing boards, and the add-only rule keeps it safe.
2. **Board names: MDB-01 style, or by floor like SMDB-GF?**
   Recommendation: MDB-01 by default (what `sequence()` does today), with "name by level"
   as an option that reuses `renameByLevel()` inside the same review.
3. **Side panel (as in the mockup) or under Search ⌘K?**
   Recommendation: side panel. Creation needs room for the review list and a follow-up question.
4. **Should navigation answers also work from the ⌘K box?**
   Recommendation: yes for go-to (⌘K gains short forms, same list), no for questions at first;
   a question typed in ⌘K offers "Ask the assistant".

## Risks

- Results answers depend on the last calculation; stale results must be stated first.
- Headless tool refactor (step 3) touches the CLI/MCP; their existing tests must pass unchanged.
- Web version gets rules only; the model stays desktop-only.
