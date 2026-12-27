# Design CAD: 2D gaps and a three-agent build plan (2026-12-27)

Source: three read-only Gemini audits of main at v2.682 (drawing and editing; annotation and organisation; sheets and file exchange).
"Checked" = confirmed in the code by Claude. "Reported" = from the audit only; the builder confirms it before building.

## Faults in what exists today

| Fault | Effect | Status |
|---|---|---|
| Save and WBLOCK pass no block definitions to the writer | Block attribute values are missing from the saved DWG/DXF | Checked |
| Layers are written with defaults only | Colour, linetype, lineweight, frozen, locked, no-plot are not in the saved file | Checked |
| Replacing a level's plan moves only sketch, layer settings and groups | Own blocks, references, layouts and plan units stay on the old file name | Checked |
| STRETCH works on all drawn objects, not only pickable ones | Objects on locked layers can move | Checked in part |
| OFFSET "current layer" uses the fixed sketch layer | Copies ignore the current layer | Checked |

## Missing

| Gap | Status |
|---|---|
| Leaders, multileaders, tables, wipeouts and multilines of an opened drawing are not shown | Checked (no such entity in the reader) |
| Drawn objects: no circle quadrant, arc middle, intersection, perpendicular or nearest snap | Checked (quadrant, arc middle); rest reported |
| Selection by fence, window polygon, crossing polygon, previous, last | Checked (none found) |
| User coordinate system for rotated wings | Checked (none) |
| Image and PDF underlays | Checked (none) |
| ROTATE/SCALE reference and copy; BREAK on circles and arcs; arcs while drawing polylines and editing them | Reported |
| Dimensions saved as loose lines and text; not tied to objects | Reported |
| Layouts and viewports not saved to DWG/DXF | Reported |
| Plan sheets print room outlines, not the architect's drawing; layout plots ignore pen tables | Reported |
| Editable tables, annotation scale per viewport, find and replace dialog, path array | Reported |

## The three agents

Each agent is one Gemini session in its own worktree from origin/main. Claude reviews, runs the checks and opens the PR. The user merges.

| | Agent A: files | Agent B: draw and modify | Agent C: organisation |
|---|---|---|---|
| Owns | `engines/cad-reader`, the WASM, `shapesOut` | `cadEdit.ts`, snaps, `CadCanvas.tsx` | `cadPlans.ts`, `cadBlocks.ts`, `cadRefs.ts`, revision clouds |
| 1 | Save block attributes | STRETCH locked layers; OFFSET current layer | Plan replacement keeps blocks, references, layouts, units |
| 2 | Save layer settings | Snaps on drawn objects | ATTSYNC and save block as |
| 3 | Show leaders, multileaders, tables, wipeouts | ROTATE/SCALE reference and copy; BREAK circles and arcs | Revision cloud from an object; reverse arcs |
| 4 | Save native dimensions | Fence, window/crossing polygon, previous, last | Arc and bulge overlaps in OVERKILL |
| 5 | | U to step back inside a command | |

All of wave 1 is typed commands or behaviour; no layout or styling change.

A replaced plan must not carry over the erased-object handles: they point at objects in the old file.

## Rules that keep the three apart

1. Only agent A touches Rust or rebuilds the WASM; a binary cannot be merged.
2. `CadPage.tsx`, `cadCommands.ts` and `cadSketch.ts` are shared. New logic goes in modules; these files get only the wiring.
3. One open PR per agent. Merge main before each push; never force-push.
4. Claude gives version numbers and What's new lines when a PR is ready, not when work starts.
5. PRs merge one at a time.
6. A visible change found on the way stops that step and goes to the user.

## Wave 2: needs a mockup and approval first

Image and PDF underlays; layouts in DWG/DXF; plan-sheet background and pens on layout plots (PDF output change); dimensions tied to objects; editable tables; user coordinate system; annotation scale; find and replace dialog.
