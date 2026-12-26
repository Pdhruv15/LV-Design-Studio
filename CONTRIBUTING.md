# Contributing to LV Design Studio

Thank you for helping. You do not need to write code: a clear problem report, a hand-checked calculation or a
reference to a published data source is just as useful.

## Where to go

| You want to | Use |
| --- | --- |
| Ask how to do something | [Discussions → Q&A](https://github.com/Pdhruv15/LV-Design-Studio/discussions/categories/q-a) |
| Talk over an idea | [Discussions → Ideas](https://github.com/Pdhruv15/LV-Design-Studio/discussions/categories/ideas) |
| Report a problem, a wrong result, or suggest data or a feature | [Open an issue](https://github.com/Pdhruv15/LV-Design-Studio/issues/new/choose) |
| Report a security problem | [SECURITY.md](SECURITY.md), not a public issue |

Everyone taking part follows the [code of conduct](CODE_OF_CONDUCT.md).

## Before you share a file

Issues, discussions and pull requests are public. Never post a client's project, drawing, logo, site or plot
number. Use **Project → Share sample** to make an anonymized copy, then read it before you attach it. The
checklist is in [docs/privacy.md](docs/privacy.md).

## Checking a calculation

Give the inputs, the app's result, the result you expect and how you worked it out. Name the standard, clause or
table that sets the method, with its edition. Do not paste text or tables from a standard. What each study does
and leaves out is in [calculation methods](docs/engineering/calculation-methods.md).

## Sharing engineering data

Authority rules, cable and breaker data and schedule formats need a source that others can check: the document's
title, issuer, edition or date, and a public link if there is one. Describe the values in your own words. Do not
upload a catalogue, a standard or another firm's document.

## Contributing code

1. For anything larger than a small fix, open an issue first so the approach can be agreed.
2. Fork the repository and branch from `main`. The README has the [setup](README.md#setup).
3. Find the module in the [architecture index](docs/architecture/00-index.md) and read its document.
4. Keep to one topic per pull request, match the code around it and leave untouched code as it is.
5. Add or update tests. For a calculation, work out the expected value by hand and show the working in the test.
6. Run the checks:

   ```bash
   npm run typecheck && npm run lint && npm test
   npm run check:privacy
   ```

7. Open the pull request and fill in the template. The maintainer reviews and merges.

Changes to the screens or to a report's layout need approval first: describe them in an issue, with a sketch if
you can. The full development rules are in [AGENTS.md](AGENTS.md).

Set Git to use your GitHub no-reply address, because commit addresses are public
([how](docs/privacy.md#contributing-keeping-the-repository-clean)).

## Licence

Unless you state otherwise, your contribution is dual-licensed under the [MIT License](LICENSE-MIT) and the
[Apache License 2.0](LICENSE-APACHE), like the rest of the project. Submit only work you have the right to
share, and list any new third-party code, font, icon or data in [NOTICE.md](NOTICE.md).
