# Security policy

## Reporting a vulnerability

Please do not describe a security problem in a public issue or discussion. Report it privately with
[Report a vulnerability](https://github.com/Pdhruv15/LV-Design-Studio/security/advisories/new) on GitHub.

Include the version, the operating system, the steps to reproduce it and what an attacker could do. Use a made-up
project, and leave out passwords, tokens and client data.

## Versions covered

Fixes go into `main`, the browser app and the next beta release. Older betas are not patched, so please check that
the problem is still there in the latest one.

## Examples

- A project, drawing or spreadsheet that runs code or reads other files when it is opened.
- Access to the local API (`lvds serve`) without its token, or from another computer.
- Project data leaving the computer without the user asking for it.

Project files are not encrypted by the app, and the beta installers are unsigned. Both are known and documented
([privacy](docs/privacy.md), [beta releases](docs/beta-releases.md)).

A wrong calculation result is not a security problem: use the
[calculation form](https://github.com/Pdhruv15/LV-Design-Studio/issues/new?template=calculation.yml).
