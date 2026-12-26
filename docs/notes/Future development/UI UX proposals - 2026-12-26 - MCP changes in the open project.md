# UI UX proposal: MCP changes in the open project (plan step 6)

Date: 2026-12-26. Status: **approved** on 2026-12-26 ("Yes, build both modes"), built in v2.665. The two mockups were shown in chat and are not kept in the repo.

## What changes on screen

- Profile & preferences → Appearance & saving, under the live link: a second checkbox, "Let it change the open project too", off at first and only when the live link is on.
- While both are on, a small panel at the bottom right of a project (collapsed to one button: "AI changes: Ask each time" or "Auto", the number of steps, "waiting for you"). Opened, it shows:
  - Ask each time / Auto, for this project only (kept on this computer by project id). Ask each time is the default.
  - The card waiting for a press: one press to create (Create), two to change what is there (Continue, then Apply), Delete or Keep it for a delete.
  - Every step with its state: Done, Done, marked for your check (sizes), Declined, Kept, Undone.
  - Undo last step (the latest AI step only; press again for the one before; greyed when the engineer changed the project after it) and Undo all (back to the project before the first step, or before Auto began).

## Rules

- Auto saves a copy of the project as a new project ("name (before AI Auto date time)") before it starts; if the copy cannot be saved, Auto does not start.
- Auto applies creates and changes without asking; a delete always asks.
- No rating, cable size or breaker comes from the AI program: `size_circuits` uses the app's own calculation and adds a proposal to Reports → Changes, marked for the engineer's check; `set_supply` works on saved files only.
- A change made on an older copy of the project (the engineer changed it meanwhile) is refused, and the AI program reads it again.
- Every applied step is one named step in the app's history (Ctrl+Z works too). The AI program's `undo_last` follows the mode (a press in Ask each time).
- The in-app Project Assistant keeps its own rules (src/assistant/policy.ts).
