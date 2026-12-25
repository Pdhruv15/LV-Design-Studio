# Project settings in small tabs

Status: approved 2026-12-25, built in v2.632. Mockup: `docs/mockups/project-settings-tabs-mockup.html` (and `.png`).

## Problem

- The dialog already has four tabs, but the tab bar shrinks to 1 px when the open tab is taller than the window (`.tabs` has `overflow-x:auto`, so it can shrink inside `.modal`). Only a thin line shows, and the other three tabs cannot be reached.
- System & limits holds 10 fields and 5 long tick-box texts, so the dialog scrolls and Save is out of view.

## Proposal

- Same width as Edit circuit (640 px), about 450 px high, one size on every tab. Cancel and Save always in view.
- Six tabs: General, Cables, Faults & motors, Sizing, Forms, Load schedule. Every existing field stays.
- Tick boxes get a short label with one help line. The calculation basis note moves to General.
- Moved: per-unit base to General; grading margins and inrush to Faults & motors; panel diversity to Sizing; point columns to Load schedule.
- Short circuit projects keep "Turn into a full project", and copied projects keep the "Duplicated from" line, both on General (not drawn in the mockup).

## Also fixed

`.feeder-tabs` no longer shrinks, so the tab bar also stays visible in the other dialogs that use it.
