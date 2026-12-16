# Rule Reader Baseline Score

Deterministic evaluation of `readCommand` (`src/assistant/reader.ts`) on `testset.jsonl`.

## Summary

| Metric | Exact / Total | Score |
|---|---|---|
| Overall | 798 / 950 | 84% |
| Refusals | 126 / 138 | 91% |
| Unclear misses | 134 / 950 | 14% |
| Wrong-but-valid misses | 18 / 950 | 2% |

## Per-Class Score

| Class | Exact | Unclear | Wrong-but-valid | Total | Score |
|---|---|---|---|---|---|
| setup.projectDetails | 48 | 10 | 0 | 58 | 83% |
| setup.building | 48 | 10 | 0 | 58 | 83% |
| setup.boards | 48 | 10 | 0 | 58 | 83% |
| setup.jobFolder | 48 | 10 | 0 | 58 | 83% |
| setup.rename.byLevel | 48 | 9 | 1 | 58 | 83% |
| setup.rename.number | 48 | 10 | 0 | 58 | 83% |
| setup.rename.one | 48 | 9 | 1 | 58 | 83% |
| goto | 48 | 9 | 1 | 58 | 83% |
| question.list_panels | 48 | 10 | 0 | 58 | 83% |
| question.get_panel | 48 | 10 | 0 | 58 | 83% |
| question.circuit_results | 48 | 7 | 3 | 58 | 83% |
| question.project_summary | 48 | 10 | 0 | 58 | 83% |
| question.run_checks | 48 | 10 | 0 | 58 | 83% |
| question.list_changes | 48 | 10 | 0 | 58 | 83% |
| refused | 126 | 0 | 12 | 138 | 91% |

## Refusals Breakdown

| Reason | Exact / Total | Score |
|---|---|---|
| engineering-value | 79 / 79 | 100% |
| edit | 29 / 29 | 100% |
| too-many | 15 / 15 | 100% |
| not-supported | 3 / 15 | 20% |
