# MV relay grading (E-e)

Last step of the mixed-source MV plan (section E of *UI UX proposals - 2026-11-11 - SLD supply sources, RMU and package substations*). Today an RMU tee-off is only marked "fuse" (with a rating) or "VCB + relay"; no relay settings, curves or MV grading checks exist. LV discrimination (breaker against breaker) is already in the Protection discrimination study.

Mockup: `docs/mockups/mv-relay-grading-mockup.html` (three PNG pages beside it). Black and white, made-up figures.

## What it checks, per transformer chain

Chain, downstream first: **LV main breaker → transformer → RMU tee-off (fuse or VCB relay) → MV switchboard incomer relay → grid source's upstream relay** (setting from the network operator's letter). Only the devices the project has are in the chain.

| # | Check | Pass when |
|---|---|---|
| G1 | Transformer inrush | the tee-off device does not operate at 12 × FLC for 0.1 s |
| G2 | Transformer through-fault | the tee-off clears a fault at the LV terminals (referred to MV) within 2 s (IEC 60076-5 withstand) |
| G3 | MV against LV main breaker | tee-off time at the maximum LV busbar fault (referred to MV) ≥ LV breaker short-time delay + margin |
| G4 | Grading between MV relays | upstream time − downstream time ≥ margin, at the maximum fault at the downstream relay |
| G5 | Pick-up | ≥ 1.2 × FLC (or the circuit rating), and the minimum fault ≥ 1.5 × pick-up (sensitivity) |
| G6 | Fuse rating | within the usual range for the transformer: about 1.5–2 × MV FLC and above the inrush point |
| G7 | Earth fault (50N/51N) | pick-up ≤ 30 % of the minimum MV earth fault current; grading margin as G4 |

Relays use the IEC 60255-151 curves (standard, very, extremely and long-time inverse, plus definite time) with CT ratio, I> pick-up, TMS, and I>> with its delay. Fuses use a generic MV fuse curve shape from the rating, with optional time points typed from the maker's curve.

## Inputs (MV side tab)

- **Grid source:** upstream relay (curve, pick-up A, TMS, I>> A / s), and the MV earth fault current (A) with how the MV neutral is earthed.
- **RMU tee-off:** fuse (rating A, optional time points) or VCB relay (CT ratio, curve, I>, TMS, I>>, delay; earth I>, TMS).
- **MV switchboard incomer:** relay as above (only when MV sources are listed).
- **Margins** in Design references: 0.3 s relay–relay, 0.4 s relay–fuse / LV breaker; inrush 12 × / 0.1 s.

## Outputs

- **Screen:** a grading table per transformer chain on the MV side tab, with OK / WARN / FAIL.
- **Report:** tables in the Protection discrimination study (A4 landscape), shown only when the project has MV devices: "MV protection settings" and "MV grading checks".
- **Grading curve sheet:** one log-log time-current chart per chain (black and white, line styles in place of colours).

## Build steps

1. Model, curves and checks G1–G7 + inputs on the MV side tab, with tests.
2. Report tables.
3. Grading curve chart (screen + report page).
4. Suggest settings: proposes pick-up and TMS that meet the margins (on a button; nothing changes without the user's OK).

## Decisions

- **M1** Devices in the chain: tee-off + MV incomer + grid upstream relay (recommended) / tee-off only.
- **M2** Fuse curves: generic shape + optional typed points from the maker's curve (recommended) / generic only.
- **M3** Margins 0.3 s relay–relay, 0.4 s with a fuse or LV breaker, editable in Design references (recommended).
- **M4** Earth fault grading (G7) in step 1 (recommended) / phase faults first, earth later.
- **M5** Report place: inside the Protection discrimination study (recommended) / a new "MV protection" study.
- **M6** Grading curve chart: yes as step 3 (recommended) / later.
- **M7** Suggest settings (step 4): yes (recommended) / no.
- **Out of scope:** generator protection (51V, reverse power 32, 87G), transformer differential (87T), and arc-flash.

**Decided 2026-12-18:** M1–M7 as recommended. Boxes on mockup page 1 mark typed inputs on screen only; the printed report has none.
