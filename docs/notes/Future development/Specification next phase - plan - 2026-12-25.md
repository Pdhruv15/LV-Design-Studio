# Specification: next phase plan (2026-12-25)

Status: approved by the owner on 2026-12-25, all eight decisions as recommended. Step 3a (section groups) is built first: PR 1214 (v2.639).
Mockup: `docs/mockups/specification-next-phase-mockup.html` and `.png`.

The seven stages of the Specification writer and the four enhancements of 2026-12-09 are on main.
What is still missing, checked in the code at `9075a14e`:

- Twelve tools on the Home tab have no action: Paste, Cut, Copy, Copy format, Bold, Italic, Underline, Highlight,
  Text colour, Align left, Bullets, Find and replace. The Insert tab is greyed.
- The Home ribbon is 2,437 px wide and has 1,828 px on a 1,952 px screen, so its right end is out of view.
- 24 project fields exist. None covers generators, UPS, MV, power factor correction, cables or ambient temperature.
- A table from a sheet is a copy. No table follows the project.
- The starter wording has 10 sections and 34 lines. It has no section for transformers, MV, motor control centres,
  generators, UPS, power factor correction, busbar trunking, solar PV or testing.
- Nothing compares the wording with the project, apart from missing field values.

## Steps, one pull request each

| Step | What the engineer gets | Main files | Size | Needs |
|---|---|---|---|---|
| 1 | About 40 more project fields (list below) | `specDoc.ts`, `specLink.ts` | M | none |
| 2 | Insert tab, and live schedules: boards, cables, transformers, load summary, a project sheet | new `specSchedules.ts`, `specDoc.ts`, `specRevisions.ts`, `SpecPage.tsx` | L | 1 |
| 3 | Fuller starter wording: General, Products, Execution, with a section for each kind of equipment | new `specStarter.ts`, `specDoc.ts` | M | 1 |
| 3a | Sections in groups: one group open at a time, a find box, a count of items to look at on each group, and previous / next section under the page | `specDoc.ts`, `SpecPage.tsx` | M | none; best before 3 |
| 4 | Match project: lists equipment without a section and sections without equipment; applies only what is ticked | new `specScope.ts`, `SpecPage.tsx` | M | 1, 3 |
| 5 | Check specification: missing data, typed values that differ from the project, sections that do not match; the same in `spec_check` | new `specCheck.ts`, `SpecPage.tsx`, `exportTools.ts` | L | 1, 4 |
| 6 | The greyed Home tools, and the new group order | `specDoc.ts`, new `specSearch.ts`, `specRevisions.ts`, `specReport.ts`, `specWord.ts`, `SpecPage.tsx` | L | none |
| 7 | Clause library beside the page; Word import keeps bullets, bold, italic and underline | `specWordRead.ts`, `SpecPage.tsx` | S | 6 |

Step 6 can go first if the greyed tools matter most.

## Data model

All additions are optional, so old project files open as they are.

```ts
// SpecClause
schedule?: { kind: 'boards' | 'cables' | 'transformers' | 'loads' | 'sheet'; sheetId?: string; sheetName?: string; boardIds?: string[] }; // step 2: rows come from the project
bullet?: boolean; align?: 'left' | 'justify'; marks?: { start: number; end: number; b?: true; i?: true; u?: true }[]; // step 6
// SpecSection
scopeKey?: string; // step 3: the kind of equipment, so a renamed section is still recognised
group?: string; // step 3a: the group it is listed under
// SpecRevision
scheduleSigs?: Record<string, string>; // step 2: hash of each live schedule at issue
```

An old revision without `scheduleSigs` shows no change for its schedules. A clause without the step 6 properties
keeps its present signature, so old revisions still compare as they do now.

## Section groups (step 3a)

The owner asked on 2026-12-25 for a section list that does not need scrolling. With 19 sections the present list is
906 px high. In groups it is 674 px at most (the six-section group open) and 439 px with all closed.

- Groups: General; Supply and MV; LV distribution; Cables and containment; Earthing and lightning; Lighting;
  ELV systems; Testing and handover. A group with no section is not shown.
- Opening a group closes the one before. Going to a clause from the check list opens the group of its section.
- The panel stays in place while the document scrolls. On a screen lower than the panel, the panel itself scrolls.
- Groups are for finding a section only. They do not print, and they change no section order or number.
- A new section joins the open group. A section of an older or imported specification is placed by its title, or
  under Other sections. The counts of items to look at come with step 5; before that they count missing data.

## Rules found while checking the plan

1. **Use the app's own schedule data.** `cableSchedule` and `equipmentSchedule` (`src/docs/schedules.ts`),
   `txSchedule` and `rmuSchedule` (`src/docs/mvSchedules.ts`) exist. Do not compute the rows a second time.
2. **Leave out internal columns.** The equipment schedule carries Manufacturer and Model, and the cable schedule
   carries Status. A specification table shows neither.
3. **Agree with the drawings.** An ATS with no rating typed is drawn with the board rating, open transition and
   AC-33B (`atsOf`, `src/model/changeover.ts`), and a transformer with no vector group is taken as Dyn11. A field
   reads the same helper as the drawing. Otherwise the specification prints DATA REQUIRED beside a drawing that
   shows a value (decision 4).
4. **Compare a typed value with every board**, not only the main one. "630 A" is right if any board in the project
   is 630 A. Match the unit exactly, and never edit without a click.
5. **A template keeps no project ids.** `boardIds` and `sheetId` are dropped when a schedule is saved as a template.
6. **Never cut a live schedule.** The 200-row limit is for typed tables. Changing a longer live schedule to a typed
   table must be refused with a message.
7. **Standby generators, generators that are the supply, and MV generators are three fields**, not one count.
8. **Motor control centres need a section.** The demonstration project has one.
9. **Load-bank steps, test values and utility rules are not in the starter wording.** The engineer enters them.
10. The note on the Review tab says that a moved clause and a changed project value are not changes. Both have been
    listed since v2.456 and v2.460. Correct it in the first step that touches the page.

## The unmerged draft

`src/model/specScope.ts` on `feat/spreadsheet-live-formulas` should not be merged as it is. Its wording uses fields
that main does not have, it finds sections by title, it changes the document without asking, and it misses MV sources,
power factor correction and solar PV circuits. Step 4 keeps its good parts: it never deletes wording, it puts new sections before the
appendices, and its ids do not clash.

## Fields for step 1

Each source property was type-checked against `Project`.

| Group | Fields | Source |
|---|---|---|
| Project | project number, plot number, area, built-up area, completion, ambient, ground temperature, soil resistivity, voltage drop limit, standards entered by the engineer | `info`, `ambientC`, `groundTempC`, `soilResistivityKmW`, `vdLimitPct`, `standards` |
| Main switchboard | incomer device, breaking capacity, surge protection, CT ratio, bus couplers | `boards[]`, `ties` |
| Transformers | count, ratings, total kVA, ratio, impedance, vector group | `boards[]`, `feeders[].inlineTx` |
| MV | voltage, fault current, switchboard withstand and time, neutral earthing, RMU count, type, rating, withstand, tee-off | `gridSources`, `rmus` |
| Generators | standby count and ratings, changeover, ATS rating, transition, category; supply and MV generators apart | `boards[].standby`, `boards[].supply`, `mvSources` |
| UPS | count, ratings | `boards[].upsKva`, `upsSystems` |
| Power factor correction | total kvar, steps, detuning | `feeders[]` with `loadType: 'capacitor'` |
| Cables and containment | cable types, tray type, spare capacity, support spacing | `feeders[].cableType`, `trays.settings` |
| Earthing | electrode length, transformer and generator star-point conductors, earth riser | `earthingPlan` |

Several units print as "2 × 1,500 kVA, 1 × 1,000 kVA". Study targets (`studySettings`) are left for later.

## Decisions for the owner (all approved as recommended, 2026-12-25)

| # | Question | Recommendation |
|---|---|---|
| 1 | Highlight and Text colour | Replace with Justify and Clear format. Exports are black and white, and grey shading already marks revisions. |
| 2 | Home ribbon wider than the screen | Move Tables and pictures to Insert, drop Export Word from Home (it is on the other tabs), and put Styles last. |
| 3 | Bold, italic, underline | On the selected words; on the whole clause when nothing is selected. |
| 4 | A value the drawings assume (ATS transition, vector group) | Print the value the drawing shows. |
| 5 | A live schedule that changes after issue | List it as Value changed. |
| 6 | New starter wording in existing projects | Never changed by itself. It is used for a project whose specification was never edited, and when Starter wording is pressed. |
| 7 | Match project | Never automatic. The summary line shows a count and the engineer ticks the changes. |
| 8 | Finding a section: collapsible groups (A) or tabs (B) | Groups. All groups stay in view, names have room, and the ticks stay where they are now. |

## Tests

Each step adds tests to the files that exist: `specDoc`, `specRevisions`, `specTemplates`, `specReport` (which also
holds the Word export tests), `specWordRead`, `specTools` and `SpecPage`. Each new model file gets its own. One test
checks that every field in the starter wording exists. One checks that an old project with issued revisions gives the
same change list as before.
