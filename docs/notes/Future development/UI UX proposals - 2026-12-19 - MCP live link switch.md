# UI UX proposal: MCP live link switch

Date: 2026-12-19. Status: **approved** on 2026-12-19, built in v2.519 (MCP plan step 5, decision M5).
Mockup: `docs/mockups/live-link-switch-mockup.html`.

## What changes on screen

One new block at the end of Profile & preferences → Appearance & saving. Nothing else on the screen changes.

- Heading: AI programs (MCP).
- Checkbox: "Let an AI program read the project open in this window (live link)". Off by default on every computer; saved with the other preferences on this computer.
- Help text: what an AI program can do while it is on (see the open project with unsaved changes, run the calculations, open a board or view), that it cannot change the project, and that names stay hidden.
- Status line: Off, On with no AI program connected, or On with the number connected.
- Web app: the checkbox is greyed out, with "Desktop app only" (decision M4).

## How it works

- While on, the desktop app listens on this computer only (a socket file in its data folder, a named pipe on Windows) and writes a new random key to `live-link.json` there at each start, readable by this user only. `lvds mcp` reads that file and sends the key with each request. Turning the switch off ends every connection and removes the key.
- Read only. `app_status`, `run_calculations` (as Run / F5) and `go_to` are new core tools; the read tools take project `@open`. Tools that change a project refuse `@open`: changes in the open app are step 6, with its own mockup.
