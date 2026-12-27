# Testing and commissioning pack: plan (2026-12-27)

Status: proposal, waiting for the owner's approval. Nothing is built.
Mockup: `docs/mockups/testing-pack-mockup.html` and `.png`.

## What it is for

After installation every board, cable and circuit is tested, and the results are handed over. Today the design values are
copied by hand to a test form. The app already holds them, so it can print the sheets with the design side filled in,
take the site readings, and say which pass, which fail, and which must be tested again because the design changed.

## What the app has, and what is missing (checked at v2.678)

- **Has:** cable size, length and protective conductor; breaker and tripping current; ELCB groups; Zs from the source
  (`evaluateEarthing`); the earth pit tests with date, name and limit (`setPitTest`); a "Test records" project folder.
- **Missing:** a place for any other site reading, its limits, test sheets, and the comparison.
- **Not kept in the app today:** the settings of adjustable breakers as a full list. The board sheet asks for them to be
  checked against the reviewed settings; a settings schedule is a separate feature.

## Tests

| Item | Design side, filled in | Typed on site | Pass when |
|---|---|---|---|
| Board | rating, IP, outgoing cables | inspection list, insulation of the busbars | every item Yes, insulation at the limit or above |
| Cable to a board or equipment | size, length, breaker, design Zs | insulation, continuity, Zs | insulation and Zs within the limits |
| Final circuit | size, length, breaker, ELCB, R1 + R2 | R1 + R2, insulation, polarity, Zs | all within the limits |
| ELCB and RCBO | rating, leakage current, S-type | trip time | within the limit for its type |
| Earth pit | limit | resistance, date, name | as the Earth pits page: one record, shown in both places |
| Transformer | rating, ratio, vector group | insulation, ratio, winding resistance, tap position | recorded; no limit but insulation until the owner gives one |

## Limits

Starting values, typed over in the Test limits window for each project, with a Source box for the standard used:

- Insulation at least 1.0 MΩ at 500 V DC.
- Zs measured cold at most 2/3 of U0 / Ia, Ia being the current that trips the breaker at once. The app's own maximum Zs
  is for a hot cable, so a cold reading must not be compared with it directly.
- ELCB trip time at the rated leakage current at most 300 ms; S-type 130 to 500 ms.
- R1 + R2 more than 20 % above the design is marked "Check length". It is not a fail.

The first three are the usual values of IEC 60364-6 and IEC 61008, written from memory. **They must be checked
against a licensed copy before step 1 is merged.**

A circuit with an ELCB is judged against the breaker's Zs limit too. When only the ELCB makes it pass, the result says so.

## Rules

1. A reading never changes the design, a calculation or a report that exists today.
2. Each reading keeps the design it was tested against (cable, length, breaker, ELCB). When one of these changes, the
   result becomes "Test again" and the old reading is kept.
3. Not tested is never shown as passed, and a blank is never taken as zero. ">200" is accepted as typed.
4. A deleted circuit's reading is listed under Open items until the engineer removes it.
5. Names, companies, signatures and dates print blank unless typed.

## Data model

One optional field, so old project files open as they are:

```ts
Project.testing?: {
  limits?: { insulationMohm?: number; zsShare?: number; rcdMs?: number; rcdSMs?: [number, number]; r1r2OverPct?: number; sources?: Record<string, string> };
  instruments?: { id: string; name: string; serial?: string; calibratedTo?: string }[];
  records?: Record<string, TestRecord>; // key: "board:ID", "cable:ID", "circuit:ID", "elcb:board:first way", "tx:ID"
}
interface TestRecord { values: Record<string, string>; date?: string; by?: string; instruments?: string[]; design: string }
```

Earth pit readings stay where they are, in the earthing plan.

## Steps, one pull request each

| Step | What the engineer gets | Main files | Size | Needs |
|---|---|---|---|---|
| 1 | The list of tests, limits and results; tested, but no screen | new `src/model/testing.ts` | M | limits checked |
| 2 | The Testing page: Circuits and ELCBs, Test limits window | new `src/components/docs/TestingView.tsx`, `views.ts`, `Ribbon.tsx` | L | 1 |
| 3 | Test pack in PDF: blank for the site, or filled | new `src/docs/testReport.ts`, `outputRoles.ts` | M | 1 |
| 4 | Boards, Cables, Earth pits, Transformers and Open items on the page and in the pack | the files of 2 and 3 | L | 2, 3 |
| 5 | Site sheets in Excel, and Read site results with a list to tick before anything changes | new `src/docs/testWorkbook.ts` | M | 4 |

Steps 1 to 3 already give a useful pack for final circuits. Step 5 follows the compliance sheet: design side locked
without a password, readings open.

Checks for every step: demonstration, villa and tower-size projects; no change in today's PDF, Word and Excel outputs;
the page stays quick with 2,000 circuits.

## Decisions for the owner

| No. | Question | Recommended |
|---|---|---|
| D1 | Where is the page? | Documents tab, a button "Testing" at the end |
| D2 | Limits | The starting values above, typed over for each project |
| D3 | Longer cable than designed | "Check length" above 20 %, not a fail |
| D4 | Design changed after the test | "Test again", old reading kept |
| D5 | Insulation of a final circuit | One lowest reading; ten readings only for board busbars |
| D6 | Is testing part of design readiness? | No: it is after design, so it must not hold up an issue |
| D7 | Site readings back from Excel | Yes, step 5, with a tick list first |
| D8 | Later, not in this plan | Generator, UPS, PFC, solar PV, lighting levels, ELV systems, breaker settings schedule |
