# LV Design Studio development rules

LV Design Studio is an offline desktop app for LV electrical design and calculation. It uses Electron, React 18, TypeScript, Vite, Vitest, and Python engines under `engines/python`. The base branch is `main`.

## Start of a session: read little

- This file is the only start-up reading. Do not read `README.md`, `docs/notes/Status - archive to 2026-10-21.md` or `src/model/whatsNew.ts` to learn the app.
- Find the module for the task in `docs/architecture/00-index.md`, then read only that module's document (`docs/architecture/NN-<module>.md`): it lists the files, functions and links. Never read `docs/architecture/99-integration-map.md` in full; search it with `rg`.
- Do not read a large source file whole (`src/components/cad/CadPage.tsx`, `src/App.tsx`, `src/components/Ribbon.tsx`, `src/components/SystemDiagram.tsx`, `src/styles.css`): find the function with `rg -n` and read its line range.
- While working, run the test file of the touched module (`npx vitest run <file> --reporter=dot`); run the full `npm test` once before the PR.

## Do not change UI or UX

- Do not change the existing layout, styling, components, colours, spacing, wording, navigation, or interaction flow. This includes `src/styles.css`, `src/theme/`, and visual JSX.
- Record proposed UI/UX improvements in `docs/notes/Future development/UI UX proposals - <date>.md` and wait for approval.
- Keep PDF and report output black-and-white. Describe a mockup and wait for approval before implementing a new report format.
- Every report and export must read as a well-structured, professional submission document to industry practice: show the information an engineer, contractor or approving authority needs, not every value the app calculates. Put supporting detail in an optional appendix or leave it out; no internal ids, debug text, always-blank columns or excess decimals.

## No copyrighted material

- Never copy copyrighted material into the app's code, data, docs, reports, templates or model training data: text, clauses, tables, figures or worked examples from standards (IEC, BS EN, IEEE, NFPA and others), manufacturer catalogues and datasheets, books, courses or other people's documents.
- Name a standard, clause or table only to identify the method (see `NOTICE.md`, Standards). Write the method in our own words and work out the values ourselves.
- Build model training data (`tools/assistant-model`) only from the app's own data and our own templates and examples, and record where each dataset comes from. Use data made with an AI tool (for example Gemini CLI or Claude) only within that tool's terms.
- Use third-party code, fonts, icons and data only under a licence that keeps the app MIT OR Apache-2.0, and list anything new in `NOTICE.md`.
- Look for copyright risk in every task, in new and existing files. If something may be copyrighted or its licence is unclear, do not use it: flag it in the PR description and wait for the user's decision.

## Allowed improvements

- Improve calculation engines in `src/calc`, `src/engines`, and `engines/python`: correctness, standards compliance, edge cases, and validation.
- Improve the data model, database, import/export (Excel, DOCX, PDF), and headless CLI (`src/headless`, `npm run build:cli`).
- Improve performance, memory use, bug fixes, error handling, type safety, dead code, and refactors that preserve visible behaviour.
- Add unit and regression tests for all touched behaviour.
- Apply dependency and security updates within the existing semver ranges when `npm audit` reports new advisories.
- Limit CAD/floor-plan work to 2D plan geometry. Defer 3D and elevations until a BIM link exists.

## Command-only workflow

- Never launch the app, click through the UI, take screenshots, or run browser automation.
- Documentation exception: `npm run manual:capture` may launch the built app in a hidden,
  offline Electron window using only the committed demonstration project. It may capture the
  declared manual views, but must not click controls, use network access, or read user projects.
- Verify with `npm run typecheck && npm run lint && npm test`.
- Run `npm run test:pdf` only after changing PDF output, and `npm run bench` only for performance work.
- Read narrowly with `rg`/`grep` and line ranges. Do not inspect or dump `node_modules`, `dist`, `release`, lockfiles, or build output.
- Keep diffs small and focused: one topic per branch and PR. Do not reformat untouched code.
- Match surrounding code style, naming, and comment density.
- Keep reports short: what changed, which files, and test results. Round numeric results to one or two decimal places.

## Git workflow

- Other sessions share this folder. Start work from the latest main with `git fetch origin main && git checkout -b <topic> origin/main`.
- Commit, push, and open a PR. Never merge; the user merges on GitHub.
- Before deleting a branch, confirm that its PR is `MERGED`. Stop if it remains open.
- Leave the version number alone in a normal PR: no edits to `package.json` or `package-lock.json` versions, the README version line or `src/model/whatsNew.ts`. A change that users will notice adds its own note file in `release-notes/` (format in `release-notes/README.md`); no version in the PR title.
- A release is its own PR, only when the user asks for one: run `npm run release:prepare` on a branch from the latest main. It gathers the waiting notes into What's new, raises the minor version once, updates the README and deletes the notes it used.
- If CI's security job fails on a new npm advisory, run `npm update` within range and commit the fix to the same PR.

## Future ideas

Put future-development ideas and anything requiring a user decision in `docs/notes/Future development/` as Markdown. Do not implement them without approval.
