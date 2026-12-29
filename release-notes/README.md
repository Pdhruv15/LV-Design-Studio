# Release notes waiting for the next release

A change that users will notice adds one file here, named after its topic: `cad-overkill-arcs.json`. One file is one line of the What's new window. A change with nothing to show users (tests, refactoring, documents) adds none.

```json
{
  "title": "OVERKILL cleans up arcs too",
  "text": "OVERKILL now removes duplicate arcs and merges overlapping or touching ones.",
  "action": "cad",
  "actionLabel": "Open Design CAD"
}
```

- `title` and `text` are required, each on one line, in plain words for the user.
- `action` and `actionLabel` are optional and go together: the page the button opens (`WhatsNewAction` in `src/model/whatsNew.ts`) and the words on it.
- Check a note with `npm run release:check`; the tests check it too.

## Making a release

1. Branch from the latest main and run `npm run release:prepare`. It gathers the waiting notes, in file name order, into a new entry in `src/model/whatsNew.ts`, raises the minor version once in `package.json` and `package-lock.json`, updates the README and deletes the notes it used.
2. Open the result as a pull request of its own, with the usual checks.
