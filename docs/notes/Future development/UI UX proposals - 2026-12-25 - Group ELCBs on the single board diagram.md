# Group ELCBs on the single board diagram: proposal (2026-12-25)

Status: awaiting approval. Nothing is built. A mockup follows if the idea is accepted.

**Problem.** The diagram of one board (`src/components/SingleLineDiagram.tsx`) draws the final circuits as one dashed line to one box, "FINAL CIRCUITS". The board's ELCBs are not shown, though the load schedule prints them with their rating and sensitivity. A reader of the diagram cannot tell that the circuits have earth leakage protection.

**Proposal.** Draw the ELCBs on the way to the final circuits box, from the same source as the load schedule (`elcbGroups`), so the two always agree:

```
 ═══════════ busbar ═══════════
              ┆
           [ELCB]   3 × 40 A 30 mA 4P
              ┆     1 × 40 A 100 mA 4P
              ┆     9 ways · MCB / RCBO
      ┌ FINAL CIRCUITS ┐
```

- One ELCB symbol, with one text line for each different rating and sensitivity, and how many there are.
- One ELCB at the board's incomer (when the board is set so): drawn at the incomer, not on the final circuits.
- No ELCB on the board: the diagram stays as it is today.
- Circuits on an RCBO or marked "No RCD": not counted in a group, as in the load schedule.

**Alternative.** One branch for each group, with its own ELCB and box. It shows which circuits each ELCB protects, but a board with six groups becomes about six columns wide. The load schedule already shows this.

**Questions**
1. One symbol with a count (proposed), or one branch for each group?
2. On the printed sheet as well as on the screen (proposed: both)?
3. More than three different ratings: list them all, or print "see load schedule" (proposed)?
