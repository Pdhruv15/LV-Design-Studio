# One transformer size list per project (proposal, waits for approval)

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
