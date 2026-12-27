# Specification: styles, references, tables, choices and data sheets (2026-12-27)

Status: the owner chose these five on 2026-12-27 and asked to see the app and the output first. Step 1 is built (pull request 1245).
Later the same day the owner added design parameters, the standards register, the wording check and review comments
(steps 1a, 6, 7 and 8 below), and moved clause references to a tab beside Sections.
Mockup: `docs/mockups/specification-formatting-mockup.html` and `.png`. Sample page: `docs/mockups/specification-formatting-sample-page.pdf`.

## What each one gives

| Feature | Today | After |
|---|---|---|
| Clause reference | "see clause 4.2.1" is typed and goes wrong when the numbers change | A reference to a clause, heading, table or figure follows its number, in the page, PDF and Word |
| Document styles | Arial, fixed sizes | Font, sizes, line spacing, section title, number column, table heading; kept as an office style |
| Tables | Equal columns, plain cells | Column widths, merged cells, alignment, bold cells, a note row, a landscape page |
| Choice | Typed as [bare / tinned], easily left in | One option is picked from a list; an open choice is reported before issue |
| Data sheet | None | A page per transformer, generator, UPS or main switchboard: required values from the project, a blank column for the offer |

## Rules

1. A specification that uses none of these prints as it does today, in PDF and Word. Each step compares the output of
   seven projects before and after.
2. A reference is kept by the clause's id, not its number. When the clause is deleted, or its section is not included, it
   prints REFERENCE REQUIRED and is listed in Check specification.
3. An open choice prints CHOICE REQUIRED with its options. A project value always wins over a choice: use a field when
   the project has the value.
4. A data sheet never makes up a value: what the project does not have prints DATA REQUIRED. Items only the maker knows
   are left for the contractor.
5. Issued revisions keep comparing. A reference whose number moved is Value changed, not Changed; a table that only got
   a new width is not a change of wording.
6. Saved clauses and other projects: a reference outside the saved clauses becomes REFERENCE REQUIRED, since the
   clause it meant is not there.
7. The compliance sheet shows references and choices as plain text.
8. The Word file names the chosen font. The PDF can only use a font that is on the computer, so only those are offered.

## Data model (all optional; old files open as they are)

```ts
// in a clause's text, beside {{field}}
{{ref.C93}}  {{ref.C93.no}}        // "clause 4.2.1", or the number only
{{choice:K1}}                      // SpecClause.choices: { id: string; options: string[]; picked?: number }[]
SpecTable: widths?: number[]; merges?: [row, col, rows, cols][]; cells?: Record<string, { align?: 'left' | 'center' | 'right'; b?: true }>; note?: string
SpecClause: landscape?: true       // the table and its caption on a landscape page
SpecSetup: style?: { font?: string; textPt?: number; line?: number; title?: 'plain' | 'capitals-line'; headPt?: number; noMm?: number; tableHead?: 'plain' | 'grey' }
SpecClause (kind 'table'): dataSheet?: { kind: 'transformer' | 'generator' | 'ups' | 'switchboard'; itemId: string }
```

## Steps, one pull request each

| Step | Feature | Main files | Size | Needs |
|---|---|---|---|---|
| 1 | Clause references, and the check | `specDoc.ts`, new `specRefs.ts`, `specCheck.ts`, `specRevisions.ts`, `specTemplates.ts`, `SpecPage.tsx` | L | none |
| 1a | Design parameters: values set once, inserted in any clause | `specDoc.ts`, new `specParams.ts`, `specTemplates.ts`, `SpecPage.tsx` | M | 1 |
| 2 | Document styles and the office style | `specDoc.ts`, new `specStyle.ts`, `specReport.ts`, `specWord.ts`, `SpecPage.tsx` | M | none |
| 3 | Tables | `specBlocks.ts`, `specReport.ts`, `specWord.ts`, `SpecPage.tsx` | L | none |
| 4 | Choices, and the check | `specDoc.ts`, `specCheck.ts`, `SpecPage.tsx` | M | 1 |
| 5 | Data sheets | new `specDataSheets.ts`, `specReport.ts`, `specWord.ts`, `SpecPage.tsx` | L | 2, 3 |
| 6 | Standards register | new `specStandards.ts`, `specCheck.ts`, `specReport.ts`, `specWord.ts`, `SpecPage.tsx` | M | 3 |
| 7 | Wording check | new `specWording.ts`, `specCheck.ts`, `SpecPage.tsx` | M | none |
| 8 | Review comments | new `specComments.ts`, `specCheck.ts`, `SpecPage.tsx` | M | none |

Before each merge the owner is shown the page and one printed page of that step.

### Step 1a, design parameters

Mockup: `docs/mockups/specification-design-parameters-mockup.png`. A button on the Specification tab opens the card.

- **From the project settings** (read only): voltage, frequency, ambient and ground temperature, soil resistivity, voltage
  drop limit, MV voltage. They are never typed again, so the specification agrees with the calculations.
- **Set for this specification**: name, value, unit. They change no calculation. The app suggests names, never values.
- Used through Insert field. An empty one prints DATA REQUIRED; a changed one shows as Value changed in the next revision.
- A saved clause carries the name and unit of its parameters to another project, not the value.

### Steps 6 to 8, in outline (a mockup of each comes first)

- **Standards register**: each standard once with its year; a printed Standards list; the check finds a standard that is
  not in the list or has another year. The years are the engineer's: the app is offline and cannot confirm an edition.
- **Wording check**: in Check specification, finds weak or open wording ("should", "as required", "or equal", "etc.",
  "TBC") and repeated clauses. It reports; it never rewrites.
- **Review comments**: notes on a clause with a name and Open or Closed. Never printed; the check warns of open ones.

Later, if wanted: specification against the drawings, scope of work table, approved makes list, definitions and
abbreviations, compare two specifications.

## Decisions

| No. | Question | Recommended |
|---|---|---|
| D1 | Look of existing specifications | Unchanged; the office style is chosen per document |
| D2 | Export Word and Export PDF on the Insert tab | Taken off that tab to make room, as was done on Home; they stay on File, Specification and Review |
| D3 | Where a data sheet goes | An appendix, one page each |
| D4 | Colours of references and choices | On the screen only; the output stays black and white |
| D5 | Where the office style is kept | On this computer, as the clause library is |
