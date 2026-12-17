# One transformer size list per project (approved 2026-12-17, partly built in v2.494)

Transformer plan step 2 (v2.486) made the MV side Transformers tab offer the sizes of the list Tx & Gen sizing uses, with no layout change. Three pages still keep their own size list setting:

- Tx & Gen sizing: "Size list" (default DEWA).
- Concept → Load assessment: supply size list (default: catalogue, else market).
- Concept → Space plan: "Size list" (default DEWA).

They are compared in the "concept to design" table and a notice shows when they differ.

Proposal for approval:

1. One "Transformer size list" in Project settings (DEWA / Market standard / My catalogue), stored once on the project.
2. The three page settings become read-only lines that show the project list and open Project settings, or are removed.
3. The MV side "Add transformers" line "DEWA 11 / 0.415 kV" names the chosen list instead of always DEWA.
4. Existing projects keep their stored choice: the Tx & Gen value becomes the project value, and pages set apart from it keep a note until the user aligns them.

Open decision: the default list for new projects (DEWA or market standard).

Built in v2.494, kept small: item 1 as a "Transformer size list" in Project settings → Sizing targets, stored as the Tx & Gen list (`txGen.sizeList`), so existing projects keep their choice (item 4) and Tx & Gen sizing, the MV side Transformers tab and the spreadsheet follow it. Item 3: the MV side "Add transformers" line names the chosen list. Default for new projects stays DEWA (plan decision 2 still open). Not built yet: item 2, making the Load assessment and Space plan size lists follow the project list (they keep their own setting and the "concept to design" notice when they differ).
