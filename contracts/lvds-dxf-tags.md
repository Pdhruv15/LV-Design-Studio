# LVDS equipment tags in DXF and DWG

Version 1 (LV Design Studio 2.371). Other CAD and BIM programs can use this page to tell which board, circuit, cable route or tray a drawing object belongs to.

## Where the tag is

Each tagged object carries **extended data (XDATA)** under the registered application name **`LVDS`**:

```
1001
LVDS
1000
feeder:DB-GF/C3
```

- The `APPID` table lists `LVDS` (R12 DXF from `src/docs/dxf.ts`; DWG and newer DXF saved by Design CAD keep it as well).
- The tag is the **first string (group 1000)** of the `LVDS` record. Readers ignore any later values.
- Tags are printable ASCII (`!` to `~`), no spaces, at most 200 characters, so they stay under the 255-character XDATA string limit.
- An untagged object belongs to no equipment. The app never needs a tag to open a drawing.

## Tags

| Tag | Written on | Meaning | Written by |
|---|---|---|---|
| `board:<boardId>` | SLD and schedule sheets: board outline, busbar, labels | A distribution board, by its ID in the project | SLD DXF export (`src/diagram/exportSvg.ts`) |
| `feeder:<feederId>` | SLD sheets: breaker, cable, load symbol and its texts | One outgoing circuit (feeder), by its ID | SLD DXF export |
| `sheet:<n>` | SLD sheets: frame, title block, notes, legend | Sheet number `n` of the set (1 = first); belongs to no equipment | `src/docs/sheetDxf.ts` |
| `route:<feederId>` | Floor plans: line, polyline, arc or spline | The cable route of that circuit; its plan length feeds the cable length | Design CAD links, or another program |
| `tray:<name>` | Floor plans: line or polyline | A cable tray / containment run by name; feeds the tray schedule and BOQ | Design CAD links, or another program |
| `place:<boardId>` | Floor plans: block insert (INSERT) | Where the board stands on the plan | Design CAD links, or another program |
| `elv-route:<routeId>` | ELV plan sheets: polyline | An ELV cable route (fire alarm loop, data, PA…) | `src/elv/planSheets.ts` |

IDs are the project's own IDs as shown in the app (`DB-GF`, `DB-GF/C3`). They change when the engineer renames the item. For a key that never changes, match the tag to `tag` in the `lvds.design` package (`design.schema.json`), which also gives the permanent `uid`.

## Reading tags back

The app reads `route:`, `tray:` and `place:` tags from DWG and DXF files drawn in any CAD program (`src/model/cadDrawing.ts`, `engines/cad-reader`). A program that wants its cable routes measured only has to put these tags on its polylines.

## Changes

A new tag kind is added with a new prefix. The meaning of an existing prefix does not change within version 1.
