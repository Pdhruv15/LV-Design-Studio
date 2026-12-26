# MCP server: live link and shared commands

Date: 2026-12-16. Status: **steps 1 to 7 built** (step 4 was PR 1018). Step 5's Settings switch was approved on 2026-12-19 (`docs/mockups/live-link-switch-mockup.html`, M5 as recommended). Step 6 (changes in the open app, with Ask each time and Auto per project) was approved on 2026-12-26 and built in v2.665.

## 1. Where it stands

The app already has an MCP server: `lvds mcp` (`src/headless/mcp.ts`, module 31). It offers the tool list over stdio, is read-only unless started with `--write`, previews every change, turns value changes into proposals, keeps a backup and change log (`undo_change`), hides names by default and treats text in results as data. The MCP SDK in use (1.32.2) is the newest release.

This plan does not build a second server. It closes four gaps:

1. **Live link.** The server works on saved project files only. It refuses to write while the app has unsaved changes, and the engineer sees a change only after opening the project again.
2. **One command layer.** The Project Assistant's commands (boards, building and levels, project details, renames) were not MCP tools, and its rules (no engineering values, 50-board limit, name rules) did not apply to MCP calls.
3. **Confirmation in the app.** On MCP the AI program is trusted to show the preview and ask. Nothing makes the engineer press a button in the app.
4. **Client setup.** One written guide for the AI programs people use, kept out of the app's own text (the app names no AI product).

## 2. New tools

| Tool | Kind | What it does |
|---|---|---|
| `check_command` | read | Checks one Assistant command JSON: taken or refused, create (1 confirmation) or change (2) |
| `run_command` | write | Runs one Assistant command on a project with the Assistant's checks and preview; a change to what exists needs the preview summary typed back as `confirm` |
| `mv_schedule` | read | The MV side tab's substation schedule (added since the tools were first written) |
| `app_status` | read | Open project, unsaved changes, results older than the last change (live link) |
| `run_calculations` | read | Runs the calculations on the open project (live link) |
| `go_to` | read | Opens a board or view in the app (live link, `resolveGoto`) |
| `undo_last` | write | Undoes the last AI step in the app's history (live link, needs the PR 1018 Undo) |

Resources (read-only context): the project list, and for one project its summary, panels, open checks and change log.

## 3. How writes stay safe

1. `src/assistant/policy.ts` holds, per command, create or change, the number of confirmations and the limits. The Assistant panel, the offline model and MCP all go through it.
2. No command sets ratings, cable sizes, breakers or loads. `size_circuits` and `propose_changes` keep writing proposals the engineer accepts in Reports, Changes.
3. Live mode: the change shows as the Assistant's preview card in the app; one press to create, the named second confirmation to change; the tool call waits and returns applied, declined or timed out.
4. File mode (app closed): preview, then apply; a change to what exists needs `confirm`; backup, change log, `undo_change`.
5. Each applied AI step is one labelled step in the app's history.

## 4. Connection

`lvds mcp` stays on stdio. When the desktop app runs with the live link turned on, `lvds mcp` passes calls to it over a local socket (a named pipe on Windows) with a token the app writes at each launch; otherwise it works on the files as now. The web app has no live link for now. The local HTTP API (`lvds serve`) stays for Excel and Python.

## 5. Build order (one PR per step)

1. This note. No code.
2. Shared policy `src/assistant/policy.ts` with tests. No screen change; the guard and panel adopt it after PR 1018 merges.
3. `run_command`, `check_command`, `mv_schedule` in file mode, with tests (v2.482).
4. Wait for PR 1018 (two confirmations and history Undo).
5. Live link, read side: socket, `app_status`, `run_calculations`, `go_to`, read tools on the open project. Settings switch, off by default. Built in v2.529: `electron/liveLink.cjs`, `src/model/liveLink.ts`, `src/headless/live.ts`, `liveTools.ts`; the read tools take project `@open`.
6. Live link, write side: MCP changes as the Assistant's preview card, `undo_last`. Mockup first. Built in v2.665 with an Auto mode per project, approved on 2026-12-26 (see `UI UX proposals - 2026-12-26 - MCP changes in the open project.md`).
7. Resources.
8. Client setup guide and a packaged-app check of a live-mode MCP session in CI.
9. Measure tool calls and tokens on a G+10 test project.

## 6. Decisions for the user

- M1: add the live link (recommended), or stay with files only?
- M2: in live mode, the engineer confirms in the app every time (recommended)?
- M3: keep the MCP value proposals although the Assistant refuses values (recommended: keep)?
- M4: desktop only for now (recommended), or a browser bridge for the web app later?
- M5: live link behind a Settings switch, off by default (recommended; needs a mockup)?
