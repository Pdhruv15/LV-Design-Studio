# UI UX proposal: add IFC levels from the inbox (2026-12-05)

Status: waiting for approval. Not implemented.

Opening an `.ifc` model in the Inbox now reads its spaces as a rooms package. When the model has storeys the project lacks, the status line says how many, and the rooms on them show as problems until the levels exist.

Proposal: in the Inbox review pane, when the open package came from an IFC model and its problems include missing buildings or levels, show one button **Add N levels from the model** above the change table. It calls `addIfcLevels(project, missingIfcLevels(project, model))` as one undo step, then the review refreshes and the rooms can be accepted. Same styling as the existing chip buttons; no other change to the page.

The same action already exists headless as `exchange_add_ifc_levels`.

Up: [[Future development]]
