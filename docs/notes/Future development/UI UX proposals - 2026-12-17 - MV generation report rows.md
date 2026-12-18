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

## Extras proposed

- **X1** MV switchgear rating check: Ik″ / peak ip against the switchboard's short-time (kA, s) and making rating.
- **X2** Export limit per grid source: reverse power becomes pass / fail against it.
- **X3** Genset minimum load in an island (default 30 %).
- **X4** Step-up transformer loading for each PV, wind or BESS source.
- **X5** Battery hours (kWh ÷ kW) holding the island.

## Decided 2026-12-17

R1 yes, R2 yes, R3 as recommended (Transformer and standby generator sizing); X1–X5 all yes. **Only what applies is shown**, by the system and the kinds of generation in the project:

- A1 columns: Step-up transformer only when a source has one; Bus only when bus B or a coupler is used; Firm N−1 only when a source can hold an island; X″d / × In header follows the kinds (X″d for gensets only, × In for inverters only).
- A2 rows: N−1 only with a genset, battery or grid-forming PV / wind; Generation share only with PV, wind or BESS; Reverse power (against the export limit when entered); Island only with the grid off; genset minimum load only with gensets; step-up loading only with step-up transformers; battery hours only with a battery.
- A3 rows: island only when a source can hold it; bus B alone only with a coupler; switchgear rating columns only when a rating is entered.
- Inputs in MV supply and RMUs: export limit (kVA) and MV switchgear rating (kA, s) on the grid source; battery kWh only when a battery is listed; genset minimum load % only when a genset is listed. The on-screen checks follow the same rule.
