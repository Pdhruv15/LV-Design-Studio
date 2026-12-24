# MV network samples

One project per network type, 11 kV, with 1000 kVA transformers and one main board each. The loads are grouped so the MV side stays the focus. All figures are typical values to edit, not a utility's.

| File | Network | Substations | RMUs | Transformers | Load |
|---|---|---|---|---|---|
| `01-radial.lvds` | 2 radial feeders of 5 substations, no second supply | 10 | 10 | 10 | 3.27 MVA, 171 A per feeder |
| `02-open-ring.lvds` | 2 rings of 8 substations, one normally open point each, after the fourth | 16 | 16 | 20 | 6.05 MVA per ring, 318 A when one end carries it all (79 % of the cable) |
| `03-secondary-selective.lvds` | 6 substations, a transformer on feeder A and one on feeder B, normally open LV coupler | 6 | 12 | 12 | 3.07 MVA, 161 A per feeder; 323 A when one feeder carries both |

Open one with File → Open, then Save as under a new name. Cables are taken as 400 A.

- **Sample 3 on the SLD:** use Show to pick one substation, where its two boards stand side by side with the coupler. On the full network they stand far apart, and the coupler lines run across other boards.
- **Fault levels:** 20 kA at 11 kV everywhere. The app does not reduce it along the MV cables.
- **Secondary selective, one feeder out:** the other carries both at 323 A, 81 % of the 400 A cable. The app does not check this.
- **Secondary selective, one transformer out:** the other carries both boards at 95 % of its rating.

The feeders of samples 1 and 3 have the loop type **Radial**, so no normally open point is expected on them. Closed ring, primary selective and mesh have no sample yet: see `docs/notes/Future development/MV network types - what the app needs - 2026-12-24.md`.

`npm run samples` writes the files again from `src/model/mvSamples.ts`; a test fails when they no longer match.
