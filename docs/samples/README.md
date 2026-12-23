# Sample projects

| File | What it shows |
|---|---|
| `01-villa.lvds` | A G+1 villa: load schedule, SLD, voltage drop, short circuit, cable schedule, BOQ and lightning assessment. One MDB feeds the roof SMDB (air conditioning), the ground floor DB and the first floor DB. Every page reads the same panels and circuits, so they always match |
| `02-villa-load-assessment.lvds` | A 3-bedroom villa: load assessment by room, with lighting, small power, HVAC, kitchen equipment and the EV charger as separate categories |

Open one with File → Open, then Save as under a new name. The first one is also what **Explore sample** opens. All figures are typical design values to edit, not an authority's.

## Villa: results of the studies

| Study | Result |
|---|---|
| Voltage drop | Worst circuit 1.42 % (laundry sockets) against a 4 % limit |
| Short circuit (F1 to F5) | MDB-1 12.47 kA, SMDB-RF 7.98 kA, DB-GF 9.89 kA, DB-FF 5.93 kA, end of the garage and garden lighting circuit 0.47 kA. The source is taken as 16 kA |
| Cable schedule | 35 cables, all passing |
| BOQ | Quantities only: add your own price list for the rates |
| Lightning | Risk 3.73 × 10⁻⁷ against 1 × 10⁻⁵: no protection needed. Physical damage from a direct strike only. 16 × 12 m, 8.6 m high, 10 thunderstorm days a year; an engineer must verify the factors |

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
