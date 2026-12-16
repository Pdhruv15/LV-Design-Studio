# Project Assistant: the model as the one reader, two confirmations for changes, undo after every action

Date: 2026-12-16. Status: **proposal, awaiting approval**. No app change is made by this note. The mockup is `docs/mockups/assistant-confirm-undo-mockup.html`.

## 1. What the user wants

1. The user should not have to know about "rules". There is one Assistant. It reads a sentence and does the work.
2. Creating things needs one confirmation (the preview and Apply that exist today). Changing or removing something that already exists needs **two** confirmations.
3. After any approved action the Assistant offers **Undo**, so work the agent did can be taken back if it was not wanted.
4. Keep the fallback: before the model is downloaded, the Assistant still works for clear standard sentences.

## 2. The reading order (one Assistant, invisible parts)

1. **Guard** on every sentence (already built, PR 1011): ratings, cable sizes, breakers, delete/move without the two-step flow, too many boards, unsupported actions, invalid names. A mixed request is refused whole.
2. **Model**, when installed (Settings download, about 411 MB, 6-bit): sentence to command JSON.
3. **Fallback**, when the model is not installed or returns nothing valid: the built-in reader answers clear standard sentences; anything else asks "Try: 1 MDB feeding 3 SMDBs".
4. **Validity check in code** on whatever came back (names, counts, levels, panel exists, within limits). Nothing reaches the project unchecked.
5. **Preview** (existing), then the confirmations in section 4, then Apply.

The user sees none of this. Wording and layout of the existing panel stay as they are until the mockup is approved.

Why the model goes first, not only second: the model was trained on 16,500 examples labelled by the existing reader, so it already knows the standard sentences; loose wording is where it helps. Measured so far (6-bit, round 4, with checks and the guard first): main test 97.1 %, earlier unseen sets 97.8 % and 93.8 %, the third unseen set 93.3 % (refusals 82 of 85 on that set).

## 3. New commands (what each needs)

| Group | Command | Example | App function it uses | Confirmations |
|---|---|---|---|---|
| Create | add a level | "add 3F to Tower A" | `add_level` | 1 |
| Create | add circuits (a count, no values) | "add 6 spare ways to DB-12" | `add_circuit` | 1 |
| Create | copy a board | "copy DB-12 as DB-13" | `copy_panel` | 1 |
| Create | add one board under a parent | "add SMDB-05 under MDB-01" | `add_panel` | 1 |
| Create | new project with name and number | "new project Villa 12" | Projects home | 1 |
| Create | issue a revision | "issue Rev B" | revisions module | 1 |
| Create | place ELV devices | "place fire alarm devices on level 2" | `elv_place_devices` | 1 |
| Change | rename a building or level | "rename Tower A to Block A" | existing rename code | 2 |
| Change | rename boards (existing) | "rename MCCs on B1 by level" | existing | 2 (moved up from 1; decision D2) |
| Change | move a board | "move DB-14 to the roof" | `move_panel` | 2 |
| Change | delete a board or circuit | "delete DB-12" | `delete_panel`, `delete_circuit` | 2 |
| Change | undo | "undo that" | app history | 1 (it is itself the way back) |
| Read | list buildings, levels, transformers; boards over a loading; BOQ or cable schedule totals; open the report, export or sheets screen | "which boards are over 80 %" | existing reads / navigation | none |

Not added, by the project rule that the Assistant never chooses engineering values: sizing proposals (`size_circuits`) and any command that picks ratings, cable sizes, breakers or loads. Values the engineer types (supply fault level, voltage-drop limit) are a separate decision (D4).

## 4. The two confirmations (changes only)

1. **Confirmation 1, the preview** (as today): the Assistant says what it understood and what will change, with counts. Buttons: Continue / Cancel.
2. **Confirmation 2, the named confirm:** a short second step that repeats the target and the effect in plain words, for example "Delete DB-12 and its 18 circuits? This can be undone." The button repeats the verb ("Delete DB-12"), so it cannot be pressed by habit. For delete of more than one board, the count is shown and typed back (decision D3).
3. Cancel at either step changes nothing. The sentence is kept in the box.
4. Creation commands keep one confirmation, as today.

## 5. Undo after every approved action

- Today: Undo shows after Apply, only for the latest action, and only while nothing else has changed the project. Typing "undo" is refused by the guard.
- Proposed:
  1. Every assistant action is one labelled step in the app's own history ("Assistant: copied DB-12 as DB-13"), so undo works in order, one step at a time, with the existing undo.
  2. The result line keeps the Undo button; after one Undo it shows "Undone. Redo".
  3. "undo that" typed in the panel does the same as the button; the guard stops listing undo as unsupported.
  4. Undo and Redo are not offered when something else edited the same items afterwards; the panel says why in one line.
  5. Delete is undoable with its circuits (snapshot restore), which is why delete is allowed at all.

## 6. Model work (training is paused; this restarts it only after approval)

- New command classes, one per row of section 3 (about 12 new), the existing 15 stay.
- Training data from the app's own data only: our templates plus real board, building and level names from `docs/samples`. No copied standards text, no catalogue data.
- New unseen set per round, kept out of all fixes; pass mark stays: 95 % overall, 90 % per class, 100 % of refusals refused.
- The fallback built-in reader gets the same new commands only where a clear fixed sentence exists (add level, copy board, undo); everything looser is the model's job.
- The open decision from before still stands: check the provider's terms for training on AI-written sentences (plan decision 4) before any model ships.

## 7. Build order (one PR per step, version bump per app change)

1. Mockup approval (this note + `assistant-confirm-undo-mockup.html`). No code.
2. Step 1 (app): the two-confirmation flow and the history-based Undo for the commands that exist today (rename, boards, building, details, job folder). Guard allows "undo that".
3. Step 2 (app + fallback): create commands (add level, add circuits, copy board, add board, new project, issue revision).
4. Step 3 (app): change commands (rename building/level, move, delete) behind the two confirmations.
5. Step 4 (tools): train the model on the new classes, score against a new unseen set, publish the new model file.
6. Step 5 (app): model-first reading order, with the fallback when no model is installed.

Steps 2 to 4 can run in parallel after step 1 is approved.

## 8. Decisions for the user

- D1: the reading order in section 2 (model first, fallback when none): approved?
- D2: should the existing rename-boards command move up to two confirmations? (Recommended: yes, it changes existing names.)
- D3: for delete or move of several boards, type the count back (recommended) or press a second button only?
- D4: may the Assistant set values the engineer types (supply fault level, voltage-drop limit)? Recommended: not now.
- D5: build order in section 7, starting with step 1.

## 9. Risks

- The model reads loose wording at about 90 to 93 % on new sentences: a wrong reading is caught by the preview, the second confirmation and Undo, not by trust in the model.
- Two confirmations slow normal work; creation stays at one for that reason.
- Undo of delete needs a full snapshot of the board and its circuits; large projects need a memory check in step 3.
