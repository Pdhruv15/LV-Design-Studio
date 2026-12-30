# UI UX proposal: Building information page

Date: 2026-12-28. Status: all approved on 2026-12-28, built in steps: 1 the page in tabs, building types and + New type (merged, v2.720); 2 quantity of identical buildings (merged); 3 equipment by kW (merged), and its Equipment group on the load assessment's group sheets (merged, mockup `docs/mockups/load-assessment-equipment-group-mockup.html`); 4 a type per level (approved 2026-12-29, built; mockup `docs/mockups/building-type-per-level-mockup.html`).

Mockup: `docs/mockups/building-page-redesign-mockup.html` and `.png` (made-up building).

## Why

- Nine buttons of equal weight in the header; the main one (Generate DBs) is seventh.
- Seven sections in one long scroll; Room types open at the very bottom, away from their button.
- Room types are listed twice, in two tables with different columns.
- The load assessment of the whole project sits inside the card of one building.

## Proposal

1. Header: building name (menu: switch, Save as preset, Delete), + Building, Import, Export, Common services, Generate DBs.
2. Six key figures under the header. A missing GFA says so and leads to the cell to fill in.
3. Five tabs, same look as Load assessment: Building and levels, Rooms, Flats, Room types, Checks.
4. Every table is a full grid with typed cells filling the cell, as on the group sheets.
5. Checks holds concept to design, DBs against rooms, load per floor, rooms outside their limits, flats and meters.

No change to the calculations, the saved data, the dialogs or the PDF and Excel summaries.

## Decided

Roof at the top; section sketch kept; load assessment line on Checks; intro text behind the info button.

## Building types

The page suits any building once its type is chosen: villa, group of villas, tower, office, hotel, mall, school, hospital, warehouse, other.

- The type sets the starting levels, the room types and which parts show (flats or tenants, riser, equipment). A part that holds data is never hidden; any part can be turned on by hand.
- **+ New type...** adds a user's own type, saved in `BuildingTypes.xlsx` in the database folder. Values not typed read "not set".
- Identical buildings: a quantity per building, counted in the totals, the load assessment and Generate DBs. A Site tab lists the buildings when there is more than one.
- Equipment (kW) with its own demand factor per room, for loads that W/m2 does not cover.

## Build order, one PR each

1. Five-tab page with the building type list and + New type.
2. Quantity of identical buildings and the Site tab.
3. Equipment (kW) column.
4. A type per level, for mixed-use buildings.

## Later ideas, not approved

- Share building types between computers.
- Outdoor and site loads on the Site tab.
- Suggest W/m2 from the user's own finished projects, on their computer only.
