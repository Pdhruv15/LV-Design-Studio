# Shared transformer picker (proposal, waits for approval)

Transformer plan step 3. v2.487 did the part with no UI change: every place that adds a transformer (SLD drop, Fed from → transformer, Space plan → SLD, TCL summary row, in-line transformer, MV side) now takes its typical impedance from one function (`typicalImpedancePct` in `src/calc/sizeLists.ts`: catalogue first, then the rating band).

The picker itself changes forms, so it waits for approval:

1. One picker used in the SLD board form (Supply section), the in-line transformer fields, the MV side transformer cards and the TCL summary row.
2. Fields: kVA as a dropdown from the project's size list (with "Other…" for a typed value), primary / secondary voltage, vector group, impedance, tap, X/R, Pk.
3. Choosing a kVA fills impedance, X/R and Pk from the catalogue or the typical values, shown as "typical" until the user types their own.
4. "Size needed" from Tx & Gen sizing shown beside the kVA, with an Apply button.
5. Step-up or step-down shown from the two voltages (read-only).

Today the board form and the in-line fields take a free kVA number; the MV side cards already use a dropdown.
