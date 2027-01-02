# UI/UX proposal: one Stakeholders window

Status: waiting for approval. Mockup: [stakeholders-mockup.html](../../mockups/stakeholders-mockup.html) (made-up names).

## Problem
Party and team names are entered on ten screens. Study reports and the BOQ keep their own prepared / checked / approved names.

## Proposal
- One window holds the parties (owner / client, consultant, main contractor, MEP contractor), the approving authority and its reference, and the project team.
- Opened from the Overview and Project settings. Other screens show the values with "Edit stakeholders…".
- A report or sheet may still override a name; blank means the project's value.
- "My details" in Profile & preferences stays: it is about the user and fills new projects.

## Data
- The MEP contractor moves from the specification to the project; a specification's own value still wins.
- Existing per-report names are kept as overrides. Nothing is deleted.

## Decisions needed
1. A window of its own (recommended), or a tab in Project settings?
2. Keep Fax? (Used by the authority load forms and the project.fax sheet field.)
3. Should study reports and the BOQ keep the override (recommended), or always use the project team?
