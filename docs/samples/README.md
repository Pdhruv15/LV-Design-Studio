# Sample projects

| File | What it shows |
|---|---|
| `01-villa.lvds` | A G+1 villa: load schedule, SLD, voltage drop, short circuit, cable schedule, BOQ, lightning assessment, rooftop solar PV, floor plans, lighting and specification. One MDB feeds the roof SMDB (air conditioning), the ground floor DB and the first floor DB. Every page reads the same panels, circuits and rooms, so they always match |
| `02-villa-load-assessment.lvds` | A 3-bedroom villa: load assessment by room, with lighting, small power, HVAC, kitchen equipment and the EV charger as separate categories |

Open one with File → Open, then Save as under a new name. The first one is also what **Explore sample** opens. All figures are typical design values to edit, not an authority's.

MV networks (radial, open ring, secondary selective) are in [`mv-networks`](mv-networks/README.md).

## Villa: results of the studies

| Study | Result |
|---|---|
| Voltage drop | Worst circuit 2.06 % (maid's bathroom water heater) against a 4 % limit |
| Short circuit (F1 to F5) | MDB-1 12.50 kA, SMDB-RF 8.00 kA, DB-GF 9.91 kA, DB-FF 5.94 kA, end of the garage and garden lighting circuit 0.47 kA. The source is taken as 16 kA |
| Cable schedule | 36 cables, all passing |
| BOQ | Quantities only: add your own price list for the rates |
| Solar PV | On grid, no batteries: 15.4 kWp (28 modules of 550 W), one 15 kW three-phase inverter, 32 A way on MDB-1, about 25,500 kWh a year |
| Lightning | Risk 3.99 × 10⁻⁷ against 1 × 10⁻⁵: no protection needed. Physical damage from a direct strike only. 18 × 14 m, 8.6 m high, 10 thunderstorm days a year; an engineer must verify the factors |

Connected load 68.27 kW: roof SMDB 24.50, ground floor DB 29.19, first floor DB 14.58. Bathroom water heaters are 3 kW, the kitchen one 1.5 kW.

The PV is the smaller of two limits. Roof: 154 m² of upper roof, half of it kept for the air conditioning units, water tank, access and shading, gives 15.4 kWp. Connected load: 68.27 kW. The utility's own limit and its interface protection, metering and approval rules are not checked here: confirm them before use.

## Villa: floor plans and lighting

The plans are `electron/samples/villa-ground-floor.dxf` and `villa-first-floor.dxf`, shipped with the app: open a floor from Design CAD, Plans. The villa is 18 × 14 m.

Average lux by the lumen method, maintenance factor 0.8. The utilisation factor is the app's estimate: use the manufacturer's table for a submission. The lights are the lighting points of the load schedule, taken there at 60 W each (a design allowance, not the lamp's watts). The 6 garden and 3 balcony lights are on the schedule only.

| Room | m² | Target lux | Lights | Average lux |
|---|---|---|---|---|
| Garage | 33.3 | 75 | 4 × 18 W | 82 |
| Driver's room | 9.0 | 100 | 4 × 10 W | 132 |
| Electrical room | 2.8 | 200 | 2 × 10 W | 211 |
| Powder room | 2.8 | 150 | 2 × 10 W | 211 |
| Entrance hall | 10.4 | 100 | 4 × 10 W | 114 |
| Majlis | 30.2 | 150 | 6 × 18 W | 153 |
| Ground floor corridor | 28.5 | 100 | 11 × 10 W | 114 |
| Maid's room | 9.6 | 100 | 4 × 10 W | 124 |
| Maid's bathroom | 4.5 | 150 | 3 × 10 W | 198 |
| Pump room | 5.8 | 200 | 3 × 18 W | 278 |
| Guest bedroom | 14.7 | 100 | 6 × 10 W | 141 |
| Guest bathroom | 5.8 | 150 | 3 × 10 W | 154 |
| Kitchen | 18.5 | 300 | 10 × 18 W | 348 |
| Laundry | 6.2 | 150 | 2 × 18 W | 171 |
| Living room | 34.3 | 150 | 9 × 18 W | 207 |
| Family lounge | 30.2 | 150 | 6 × 18 W | 164 |
| First floor corridor | 20.8 | 100 | 8 × 10 W | 114 |
| Stair | 10.4 | 100 | 4 × 10 W | 114 |
| Bedroom 1 | 34.3 | 100 | 9 × 10 W | 123 |
| Bathroom 1 | 6.2 | 150 | 4 × 10 W | 190 |
| Bedroom 2 | 31.7 | 100 | 12 × 10 W | 175 |
| Bathroom 2 | 7.3 | 150 | 4 × 10 W | 168 |

## Villa: specification

A 15-page electrical specification (A4 PDF) on the Specification page: 12 sections, from general requirements to testing and handover, and an appendix of lighting levels. The tables and ratings are read from the villa when the sample is made; the clauses are plain wording to edit. If the design changes, the values shown as fields follow it, but the tables do not.

Every RCCB group of the floor boards is 30 mA, lighting included, as the lighting groups also serve the bathrooms.

## Load assessment: areas and densities

Connected W/m². HVAC is the electrical load of the ducted split units, not the cooling load. Diversity is 0.8 on every category.

| Room | m² | Lighting | Small power | HVAC | Kitchen |
|---|---|---|---|---|---|
| Bedroom 1 (king size) | 30 | 8 | 20 | 60 | |
| Bathroom 1 | 8 | 10 | 25 | | |
| Bedroom 2 (king size) | 28 | 8 | 20 | 60 | |
| Bathroom 2 | 7 | 10 | 25 | | |
| Guest bedroom | 16 | 8 | 20 | 60 | |
| Guest bathroom | 5 | 10 | 25 | | |
| Living room | 36 | 10 | 25 | 70 | |
| Kitchen | 18 | 12 | 50 | 80 | 500 |
| Majlis | 32 | 12 | 20 | 80 | |
| Powder room | 4 | 10 | 15 | | |
| Laundry | 8 | 8 | 300 | | |
| Maid's room | 10 | 8 | 20 | 60 | |
| Maid's bathroom | 4 | 10 | 25 | | |
| Driver's room | 12 | 8 | 20 | 60 | |
| Garage | 36 | 5 | 10 | | |
| Pump room | 6 | 5 | 250 | | |
| Garden lighting (outdoor) | 200 | 2 | | | |

Each of the four bathrooms also has a 3 kW water heater, as a load of its own. Laundry small power includes the washing machine and dryer, and the pump room its pumps. Indoor area 260 m². Connected 52.24 kW with the water heaters (12 kW) and the 7 kW EV charger; maximum demand 41.79 kW, 44.96 kVA.

## Other files here

`island-lv-network` is a hand calculation the app is checked against. `sample-ground-floor-plan.dxf` is a floor plan for the CAD tests.

## Make the files again

The files are written by `src/model/villaSamples.ts` and `src/model/mvSamples.ts`; a test fails when they no longer match it.

```
npm run samples
```
