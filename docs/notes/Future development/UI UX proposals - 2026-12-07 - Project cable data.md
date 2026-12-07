# UI UX proposal: project cable data (2026-12-07)

Status: data model built in v2.426 (gap item 14 of the island sample note). The screen below waits for approval; nothing on screen has changed.

## What exists

`Project.cableRows` holds cable rows saved in the `.lvds`: size, R at 20 degrees C (ohm/km), X (ohm/km), method-E rating (A), optional installation-method ratings, family, manufacturer and reference document. `resolveCable`, `getCable`, `methodRating` and `cables()` use a project row first, then the Cables.xlsx row, then the built-in value. A project without rows is unchanged. Bad rows are listed in the project input issues and not used. No screen edits the rows yet.

## Proposal

Add a "Project cable data" table to Design references (next to the cable / breaker limit tables, in the same table style), saved with the project. Columns: Size (mm2), Family (Cu/XLPE multicore by default), R20 (ohm/km), X (ohm/km), Rating E (A), ratings C, B1, B2, A1, A2, D1, D2 (A, optional), Manufacturer, Reference document. One button, "Copy database rows into the project", copies the Cables.xlsx rows for the sizes the project uses, so the project keeps them. Rows count as manufacturer data only when they name the manufacturer and the reference document, as in Cables.xlsx.
