# MV Design Studio — move plan

Status: **proposal**, 2026-12-29. No code has moved. New repo: <https://github.com/Pdhruv15/MV-Design-Studio> (README and licences only).

Basis: **copy first**. MV is built in the new repo, and stays in LV Design Studio until the new app gives the same results.

## What links MV to LV

MV is not a separate module today. It is part of the one network model, the SLD and the reports.

| Direction | What passes | Where |
| --- | --- | --- |
| LV → MV | Demand on each main board (loads each transformer, ring section and mesh link) | `boardTotals` in `calc/summary.ts`, used by `mvChecks`, `mvMesh`, `mvLoops`, `mvMeshReport` |
| MV → LV | Supply impedance at each transformer (LV fault level, minimum fault, earth fault, motor starting) | `calc/electrical.ts`, `faultPoints.ts`, `scFromSld.ts`, `minFault.ts`, `earthing.ts`, `motorStarting.ts`, using `mvSources`, `mvMeshLevels`, `mvAlternate` |
| MV → LV | Voltage, labels and ratings of transformers and RMUs | `calc/hvSupply.ts`, `transformerVoltage.ts`, BOQ, schedules, specification |
| Shared | One project file: `gridSources`, `mvSources`, `mvLoops`, `rmus`, `mvLinks`, and the main boards that carry each transformer | `src/types.ts` |
| Shared | One drawing: MV is drawn inside `components/SystemDiagram.tsx` | |

## Size

Counted on `main` at `bc0b7d47`, from import statements (type-only imports left out):

- 45 files named `mv*` / `Mv*`, about 10,200 lines (tests not counted).
- With everything they import: about 240 files, 52,000 lines, of an app of 177,000 lines.
- This is a lower bound. Some MV work sits in files not named `mv*`, such as the SLD drawing, the study report, substation and RMU editing.

## The bridge between the two apps

The two apps stay connected (decided 2026-12-29). The bridge is one versioned data contract that both apps read and write. It starts as files; a direct link between the running apps can come later and carry the same data.

Each app keeps its own project file. They exchange two packages, reviewed before they are accepted, in the way the `lvds.exchange` contract already works (`src/exchange/contracts.ts`).

| Package | From → to | Per transformer |
| --- | --- | --- |
| LV demand | LV → MV | Tag, substation, RMU, rating, impedance, maximum demand (kW, kvar) |
| MV supply | MV → LV | Primary voltage, maximum and minimum fault level, X/R, earth fault current, and the contribution of MV generation |

LV already accepts a declared MV fault level (`GridSource`), so it can work without the MV app.

## Steps (one PR each)

1. **Handover in LV.** Define the two packages and compute them from today's model. Test on the samples in `docs/samples/mv-networks/` that LV results using the package match today's.
2. **Seed the new repo.** Copy the MV files and what they need, keeping the same paths. Record the LV commit they came from. Bring the matching `NOTICE.md` entries. The history stays in LV.
3. **App shell.** Electron, build, tests and CI, with no LV screens.
4. **MV screens.** MV side page, MV diagram and reports. The diagram reuses the SLD canvas, cut down to MV.
5. **Exchange.** Export and accept both packages in both apps.
6. **Bring old projects over.** Open an `.lvds` file, take its MV data and compare results with LV Design Studio on the six samples.
7. **Remove MV from LV.** Only after you have tried the new app and said so. LV keeps the declared MV supply and the transformers. Old projects must still open.

## Costs to accept

- The shared code (model, calculations, drawing, export) will exist twice. A fix in one app must be copied to the other until there is a shared package.
- A change on either side needs an export and an accept, where today the figures update at once.
- ELV was kept inside this app for similar reasons (`ELV module boundary - decision - 2026-10-28.md`). The other route is a hard MV boundary inside this repo, with a separate MV build.

## Decisions needed

| # | Question | Suggested |
| --- | --- | --- |
| M1 | Separate app, or a separate build from this repo? | **Decided 2026-12-29: separate app** |
| M2 | Shared code: copy, or a shared package from the start? | Copy now; a package once both apps are stable |
| M3 | Do transformers belong to LV or MV? | Both hold them; rating and impedance are set in LV |
| M4 | Fix MV bugs in LV while the new app is built? | Yes, and copy each fix across |
| M5 | MV features already planned in LV (grading, network types, MV grids) | New MV features go only to the new repo once step 4 is done |
