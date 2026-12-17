# MD form: recorded existing demand row — 2026-12-13

Context: PR "fix(panel): TCL counts recorded existing maximum demand" makes a board's TCL (SLD summary, hover card, riser forms, busbar) include its recorded existing maximum demand, as the board demand already did.

Open point (report format change, needs approval):

- A board's own MD form sums its outgoing rows only, so for a board with its own recorded maximum demand the form's TOTAL TCL is lower than the TCL on the SLD.
- Proposal: add one read-only row "EXISTING LOAD (RECORDED MD)" under OUT GOING, with the recorded kW split over R/Y/B, and leave existing circuits that the reading covers listed but at 0 kW with remark "IN RECORDED MD".
- A mockup should be agreed before this is implemented.
