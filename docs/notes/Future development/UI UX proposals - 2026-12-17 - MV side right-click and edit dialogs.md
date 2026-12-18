# MV side: right-click menu and double-click edit dialog on every table (2026-12-17)

Asked: the Substations, RMU, transformer and generator tables on MV side should work like the Load schedule.

## How the Load schedule does it today

- Right-click a board in the left tree (`PanelTree`, `.tree-menu`, role="menu"): a short menu of actions on that board (Open on the SLD, Properties…, Load schedule, Add…, Copy, Delete…).
- Double-click a circuit row: `CircuitEditDialog`, a window with every field of the row; Save applies them as one undo step, Esc or Cancel leaves the row as it was. The MD forms do the same with `RowEditDialog`.

## How the MV side tables work today (v2.488)

- Substations: the grid edits name, loop, RMU and kVA in place; Ctrl+Enter inserts a transformer. No menu, no dialog.
- Transformers: one card per transformer with dropdown boxes (kVA, RMU, substation). No menu, no dialog.
- RMUs: a list of names; a click opens the Edit RMU form beside it.
- Generators: one card per set, and the MV sources table with dropdown boxes in every cell.

## Proposal (built as recommended)

1. One menu style for all four: the same `.tree-menu` look as the Load schedule tree, opened by right-click on a row (or card), closed by Esc or a click elsewhere.
2. One dialog style for all four: a `Modal` with labelled fields in fieldsets, Save (⌘↵) and Cancel (Esc), one undo step, like `CircuitEditDialog`.
3. Menus:
   - Substation row: Edit substation…, Edit transformer…, Edit RMU…, Insert transformer below (⌘↵), Duplicate transformer, Open load schedule, Show on SLD, Delete transformer….
   - Transformer card: Edit transformer…, Insert transformer below, Open load schedule, Show on SLD, Delete transformer….
   - RMU: Edit RMU…, Add transformer, Show on SLD, Delete RMU… (only when it feeds nothing).
   - Generator: Edit generator…, Duplicate, Out of service / In service, Delete generator….
4. Dialogs (existing fields only; new transformer fields stay with step 4):
   - Edit substation: name, loop, room / building; its RMUs and transformers listed with kVA.
   - Edit transformer: kVA (market list), impedance %, X/R, vector group, primary kV, tap %, RMU, substation.
   - Edit RMU: the existing Edit RMU form (same as on the SLD), in a window.
   - Edit generator: name, kind, kVA, sets, N+1, X″d %, X′d %, X/R, bus section, step-up transformer, out of service.
5. Double-click: a substation, RMU or transformer cell opens its own dialog; a generator card or MV source row opens Edit generator.

Samples in tests use made-up names only.
