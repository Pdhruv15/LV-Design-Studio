# MV network samples

One project per network type, 11 kV, with 1000 kVA transformers and one main board each. The loads are grouped so the MV side stays the focus. All figures are typical values to edit, not a utility's.

| File | Network | Substations | RMUs | Transformers | Load |
|---|---|---|---|---|---|
| `01-radial.lvds` | 2 radial feeders of 5 substations, no second supply | 10 | 10 | 10 | 3.27 MVA, 171 A per feeder |
| `02-open-ring.lvds` | 2 rings of 8 substations, one normally open point each, after the fourth | 16 | 16 | 20 | 6.05 MVA per ring, 318 A when one end carries it all (79 % of the cable) |
| `03-secondary-selective.lvds` | 6 substations, a transformer on feeder A and one on feeder B, normally open LV coupler | 6 | 12 | 12 | 3.07 MVA, 161 A per feeder; 323 A when one feeder carries both |
| `04-closed-ring.lvds` | 1 closed ring of 8 substations, cable sections entered | 8 | 8 | 8 | 4.99 MVA; 131 A from each end, 262 A from one end (highest section 67 % of its rating) |
| `05-primary-selective.lvds` | 6 substations on 2 radial feeders, each RMU with the other feeder as alternate; Feeder 2 arrives from the far end | 6 | 6 | 6 | 3.58 MVA; 101 A per feeder, 202 A when one carries it all (50 % of the cable) |
| `06-mesh.lvds` | 7 substations on 12 cable links fed from two intakes (mesh), every link closed with a breaker at both ends; RMU-03 (20 kA) and the South intake switchboard (20 kA) are below the mesh fault level on purpose | 7 | 7 | 7 | 5.65 MVA; 158 A from the North intake, 141 A from the South (highest link 42 % of its rating with one outage) |

Open one with File → Open, then Save as under a new name. Cables are taken as 400 A; in sample 4 the 150 mm² section is taken as 300 A and the 185 mm² section as 340 A (assumptions).

- **Sample 3 on the SLD:** use Show to pick one substation, where its two boards stand side by side with the coupler. On the full network they stand far apart, and the coupler lines run across other boards.
- **Fault levels:** 20 kA at 11 kV everywhere in samples 1 to 5; sample 6 has two intakes of 16 and 13.5 kA. Only **kA AT RMU** (RMUs tab) is reduced along the MV cables, where the loop has a length; ratings are checked against 20 kA.
- **Secondary selective, one feeder out:** the other carries both at 323 A, 81 % of the 400 A cable. The app does not check this.
- **Secondary selective, one transformer out:** the other carries both boards at 95 % of its rating.

The feeders of samples 1 and 3 have the loop type **Radial**, so no normally open point is expected on them.

`npm run samples` writes the files again from `src/model/mvSamples.ts`; a test fails when they no longer match.
