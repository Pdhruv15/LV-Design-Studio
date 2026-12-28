# MV network types: what the app needs

Status: steps 1 (v2.593) and 2 (v2.640) built. N2 to N5 are answered as recommended; steps 3 and 4 are not built. Found while making the MV network samples (`docs/samples/mv-networks`).

## Today

An MV loop is a list of RMUs with one supply and one normally open point. An RMU belongs to one loop, and a transformer to one RMU. The loop current is the sum of the demands; the MV cables have no impedance in the fault calculation. That covers radial, open ring and secondary selective networks.

## What is missing, by network type

| Network | What the app does now | What it needs |
|---|---|---|
| Radial | Loop type Radial: no open point expected, one that cuts off RMUs is an error | Nothing for step 1 |
| Closed ring | Loop type Closed ring; no current for each way round | Cable lengths between RMUs, the current each way round, and a note that every ring switch needs a breaker and directional or differential protection |
| Primary selective | Cannot be entered: an RMU has one loop | A second supply on an RMU, which one is in use, and the loading of each feeder when the other is lost |
| Mesh | Cable links between RMUs with V breaker ways, one or more intakes (MV LINKS) | MV cables as links between any two RMUs, several intakes, and a load flow and fault calculation over the whole network |

## Steps

| Step | Work | Gives |
|---|---|---|
| 1 (done) | `networkType` on the loop: radial, open ring, closed ring. Checks follow it | Right messages in samples 1 and 3 |
| 2 (done) | Cable length and size between RMUs; closed-ring current each way; fault level falling along the cable | Closed ring sample |
| 3 (done) | Alternate feeder on an RMU (two radial feeders, changeover on the RMU) | Primary selective sample |
| 4 (done) | MV links between any two RMUs, with load flow and faults over the network | Mesh sample |

Each step changes a screen, so each needs a mockup and approval before it is built.

## Bus couplers on the full diagram

When the two boards of a coupler are not neighbours on the diagram, the coupler line is drawn through the boards between them, as if they were joined. Proposed: draw it as a stub on each board, "BC-1 to MDB-01B (TX-2)", as Show already does for a board that is not drawn.

## Decisions

| No. | Question | Recommended |
|---|---|---|
| N1 | Add the network type to the loop first? | Answered yes; built |
| N2 | Closed ring: cable data between every two RMUs, or one length for the ring? | Between every two, with the ring's length as the default. Answered: as recommended |
| N3 | Primary selective: is the changeover on the RMU or a separate MV switch? | On the RMU. Answered: as recommended |
| N4 | Is mesh needed soon? | Last: it needs a new calculation, and is rare in building projects. Answered: as recommended |
| N5 | Stubs for couplers between boards that are not neighbours? | Yes. Answered: as recommended |

## Also found: a calculation fix

A fault point whose device rating equals the fault level fails its check: 20 kA against 20 kA, because the calculated value is 20.000000000000004 (`icuOk` in `src/calc/faultPoints.ts`). It needs a small tolerance. The samples use 25 kA RMUs, so they do not depend on it.
