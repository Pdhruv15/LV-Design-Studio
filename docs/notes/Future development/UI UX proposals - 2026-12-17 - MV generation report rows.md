# MV generation report rows (E-d, report part)

Step E-d of the mixed-source MV plan (section E of *UI UX proposals - 2026-11-11 - SLD supply sources, RMU and package substations*). The checks are on screen in MV supply and RMUs (PR 1040); this adds them to the study report. Black and white; the tables appear only when the project has MV sources.

Mockup: `docs/mockups/mv-generation-report-rows-mockup.html` (PNG beside it), sample figures made up.

## Proposed

- **A1 — MV sources** (Transformer and standby generator sizing, after "Bus coupler — one transformer out"): one row per MV source: grid source, name, kind, bus A/B, sets × kVA (N+1), rated kVA, firm N−1 kVA ("—" = follows the grid), step-up transformer, X″d / × In, in service.
- **A2 — MV generation checks** (same section, right after A1): per grid source (merged cell, text centred, with the demand): N−1 capacity, generation share, reverse power, and Island when the grid is off. Result OK / WARN / FAIL as in the other tables, "—" for information rows.
- **A3 — Fault levels at the MV switchboard** (Short circuit study, after Fault levels at the busbars): per grid source, one row per case that applies: the drawn state, island (grid off) when a source can hold it, bus B alone when a coupler is drawn. Ik″ max, Ik min, peak ip.

## Decisions

- **R1** Build A1 + A2 (recommended) — yes / no.
- **R2** Add A3 as well (recommended: the SLD drawing already shows these per bus; the report then has them for the authority) — yes / no / later.
- **R3** Place: Transformer and standby generator sizing (recommended) or a new "MV supply" report section.
