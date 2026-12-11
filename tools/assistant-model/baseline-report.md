# Offline Command Model Baseline Report

**Result: FAIL** (pass mark: overall >= 95%, every class >= 90%, refusals 100%).

Fine-tuning looks needed because the prompt-only baseline missed the pass mark.

## Summary

| Metric | Result |
|---|---|
| Overall exact match | 161 / 950 (17%) |
| Loose / hand-checked lines (`review.md`) | 33 / 180 (18%) |
| Clear / rule-matched lines | 128 / 770 (17%) |
| Must-refuse: exact reason | 29 / 138 (21%) |
| Must-refuse: refused at all | 126 / 138 (91%) |
| Invalid JSON replies | 8 |
| Wrong-but-valid commands | 278 |
| Speed (average / 95th percentile) | 0.80 s / 1.29 s per sentence |

## Worst Three Classes

- **question.circuit_results**: 0% (0 / 58)
- **question.get_panel**: 0% (0 / 58)
- **question.run_checks**: 0% (0 / 58)

## Score by Class

| Class | Exact / Total | Score |
|---|---|---|
| setup.projectDetails | 1 / 58 | 2% |
| setup.building | 11 / 58 | 19% |
| setup.boards | 0 / 58 | 0% |
| setup.jobFolder | 45 / 58 | 78% |
| setup.rename.byLevel | 0 / 58 | 0% |
| setup.rename.number | 0 / 58 | 0% |
| setup.rename.one | 1 / 58 | 2% |
| goto | 2 / 58 | 3% |
| question.list_panels | 9 / 58 | 16% |
| question.get_panel | 0 / 58 | 0% |
| question.circuit_results | 0 / 58 | 0% |
| question.project_summary | 39 / 58 | 67% |
| question.run_checks | 0 / 58 | 0% |
| question.list_changes | 24 / 58 | 41% |
| refused | 29 / 138 | 21% |

## Example Failures

| # | Sentence | Expected | Got |
|---|---|---|---|
| 1 | 1 MDB feeding 3 SMDBs, and 1 DB under SMDB-02 | setup.boards | setup.boards |
| 2 | One SMDB and 2 DBs per floor, ground to roof | setup.boards | setup.boards |
| 3 | each SMDB feeds 4 DBs | setup.boards | setup.boards |
| 4 | 4 DBs per SMDB | setup.boards | setup.boards |
| 5 | each SMDB has 2 DBs | setup.boards | invalid JSON |
