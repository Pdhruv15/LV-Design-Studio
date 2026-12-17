# HV/MV and MV/MV intake transformer on the MV side (approved 2026-12-17, built in v2.492)

Transformer plan step 5. v2.491 did the part with no UI change:

- A grid source can carry an intake transformer (`GridSource.intakeTx`: role HV/MV or MV/MV, HV side kV, kVA, uk %, parallel units, X/R). The fault level fields then apply at the transformer's HV side.
- One function (`gridAtMvBus` in `src/calc/electrical.ts`) turns the declared HV level plus the transformer into the level at the MV bus, so fault levels, RMU checks, load flow, per-unit tables, fault points and the SLD short-circuit path all use it. The MV network report line names the transformer.
- Intake ratings: the R10 preferred series 3.15 to 100 MVA (`INTAKE_TX_KVA`), impedance bands continued above 6.3 MVA. `newIntakeTx` sizes a new one from the transformers the grid source feeds (next rating at or above their total), at 132 kV for HV/MV or 33 kV for MV/MV.

Nothing shows in a form yet, so the user can't add one. Proposed form change, waiting for approval:

1. MV side, Grid & generators tab, MV supply table: an "Intake transformer" choice per grid source: None / HV/MV / MV/MV.
2. When set, a sub-row with HV kV, kVA (dropdown from the intake ratings), uk %, units, X/R, filled from `newIntakeTx` and shown as typical until typed.
3. The fault level column headings say "at HV kV" when an intake transformer is set; the kA column shows the MV bus level as now.
4. SLD: the grid source box shows the transformer (e.g. "132/11 kV · 40 MVA") above the MV bus.

Built in v2.492 as items 1, 2 and 4: an "Intake transformer" table under the grid sources (None / HV/MV / MV/MV, then HV kV, kVA, uk %, units, X/R), and the SLD grid label shows "132/11 kV 40 MVA". Item 3 was kept to a column tooltip; the existing Ik″ kA column already shows the MV bus level.
