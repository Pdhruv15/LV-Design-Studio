# Dependency overrides and accepted advisories

Review by: **2027-01-17** (enforced by `src/model/dependencyOverrides.test.ts`, which fails after this
date until the entries below are reviewed and the date moved).

`npm audit --omit=dev` and `npm audit` are checked against the temporary acceptance in
`security/audit-allowlist.json`. Never run `npm audit fix --force` here: it downgrades `exceljs` to
3.4.0 and `electron-builder` to 26.5.0.

## Overrides

| Override | Why | Reachability before the fix | Remove when |
| --- | --- | --- | --- |
| `exceljs` → `uuid` **11.1.1** | GHSA-w5hq-g745-h8pq: uuid < 11.1.1 misses a buffer bounds check in v3 / v5 / v6 when the caller passes `buf`. exceljs 4.4.0 (latest stable) pins `uuid ^8.3.0`. | Not reachable: exceljs only calls `uuid.v4()` with no arguments (`lib/xlsx/xform/sheet/cf-ext/cf-rule-ext-xform.js`). | exceljs releases a version depending on uuid ≥ 11.1.1. |
| `@electron/get` → `global-agent` **4.1.3** | GHSA-hp3w-g68c-fv3c: every `sprintf-js` version is open to a denial of service through unbounded precision specifiers. It came in through electron-builder → app-builder-lib → @electron/get 3 → global-agent 3 → roarr 2 → sprintf-js. global-agent 4 no longer uses roarr. | Build time only (packaging; nothing in the shipped app). Reached only with `ELECTRON_GET_USE_PROXY` set, and the format strings are the libraries' own log messages. | app-builder-lib depends on an @electron/get without global-agent 3 (electron-builder 26.17.0 still uses @electron/get ^3). |
| `tar` **8.2.3** (for `tar@^7.5.4`, `tar@^7.5.7`) | About 18 node-tar advisories (GHSA-25mm-r35j-6hgm, GHSA-mhqm-9wj8-w7r4 and others, symlink escapes and PAX header parsing) affect tar up to 8.0.1, and eight more published on 2026-12-29 and 2026-12-30 (two high: GHSA-q6pp-gp3x-fc7h, GHSA-qxp6-2fh7-hvwj) affect it up to 8.2.0. node-gyp 12 and app-builder-lib 26 depend on `tar ^7`. | Build time only (rebuilding native modules and packaging); tar reads archives that tooling downloads, never project files, and is not in the shipped app. | electron-builder and node-gyp depend on tar 8.2.1 or later. |
| `minimatch` **11.0.31** (for `minimatch@^10.2.5`, `minimatch@^9.0.3`) | GHSA-c859-jr93-m5j4: `minimatch.escape()` output does not match the literal input (versions 7.0.0 to 11.0.7). GHSA-p9q2-3w37-w9wr: slow pattern compilation (versions 11.0.0 to 11.0.24). app-builder-lib and @electron/universal use 10.x and 9.x. | Build time only; they match the repository's own packaging globs. | app-builder-lib and @electron/universal depend on minimatch 11.0.25 or later. |
| `shell-quote` **1.11.0** | Earlier override, kept as it was. | — | — |

uuid 11 is the last major that still ships CommonJS (`require('uuid')`, which exceljs uses); 12 and
later are ESM only, so do not raise the override past 11.x while exceljs is CommonJS.

## Accepted (not visible to npm audit)

- **uuid 8 inside exceljs's browser bundle.** The renderer imports exceljs through its prebuilt
  `dist/exceljs.min.js` (the package's `browser` field), which embeds its own copy of uuid 8; an
  npm override cannot change it. Accepted until the review date: the bundle only calls `v4()` without
  a buffer, the affected v3 / v5 / v6 paths are never used. The main process (LV Database workbooks)
  uses the Node build and gets the overridden uuid 11.1.1.

## Temporarily allowlisted

None. `security/audit-allowlist.json` is empty.

## Checked with the overrides and allowlist (2026-10-31)

- Dependency audit, lint, typecheck, unit tests, `npm run build`.
- ExcelJS round trip (Node) with a conditional format whose ID comes from `uuid.v4()`.
- `global-agent` 4.1.3 exposes `bootstrap()` as @electron/get 3 calls it.
- `electron-builder --mac dir --arm64` (unsigned) with `ELECTRON_GET_USE_PROXY=1`: packaged; the app
  contains uuid 11.1.1 and no sprintf-js / roarr / global-agent; ExcelJS works in the packaged runtime.

## At the review

Run `npm outdated exceljs electron-builder app-builder-lib @electron/get uuid global-agent`,
`npm audit --omit=dev` and `npm audit`. Drop an override once upstream no longer needs it; otherwise
re-check reachability, update this page and move the review date (at most three months).
