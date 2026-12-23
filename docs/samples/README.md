# Sample projects

| File | What it shows |
|---|---|
| `01-villa-load-schedule-and-sld.lvds` | A G+1 villa: load schedule and SLD. One MDB feeds the roof SMDB (air conditioning), the ground floor DB and the first floor DB. Both pages read the same panels and circuits, so they always match |
| `02-villa-load-assessment.lvds` | A 3-bedroom villa: load assessment by room, with lighting, small power, HVAC, kitchen equipment and the EV charger as separate categories |

Open one with File → Open, then Save as under a new name. The first one is also what **Explore sample** opens. All figures are typical design values to edit, not an authority's.

## Load assessment: areas and densities

Connected W/m². HVAC is the electrical load of the ducted split units, not the cooling load. Diversity is 0.8 on every category.

| Room | m² | Lighting | Small power | HVAC | Kitchen |
|---|---|---|---|---|---|
| Bedroom 1 (king size) | 30 | 8 | 20 | 60 | |
| Bathroom 1 | 8 | 10 | 200 | | |
| Bedroom 2 (king size) | 28 | 8 | 20 | 60 | |
| Bathroom 2 | 7 | 10 | 200 | | |
| Guest bedroom | 16 | 8 | 20 | 60 | |
| Guest bathroom | 5 | 10 | 200 | | |
| Living room | 36 | 10 | 25 | 70 | |
| Kitchen | 18 | 12 | 50 | 80 | 500 |
| Majlis | 32 | 12 | 20 | 80 | |
| Powder room | 4 | 10 | 15 | | |
| Laundry | 8 | 8 | 300 | | |
| Maid's room | 10 | 8 | 20 | 60 | |
| Maid's bathroom | 4 | 10 | 200 | | |
| Driver's room | 12 | 8 | 20 | 60 | |
| Garage | 36 | 5 | 10 | | |
| Pump room | 6 | 5 | 250 | | |
| Garden lighting (outdoor) | 200 | 2 | | | |

Bathroom small power includes the water heater, laundry the washing machine and dryer, and the pump room its pumps. Indoor area 260 m². Connected 44.44 kW with the 7 kW EV charger; maximum demand 35.55 kW, 39.09 kVA.

## Other files here

`island-lv-network` is a hand calculation the app is checked against. `sample-ground-floor-plan.dxf` is a floor plan for the CAD tests.

## Make the files again

The files are written by `src/model/villaSamples.ts`; a test fails when they no longer match it.

```
npm run samples
```
