# Rule Reader Baseline Score

Deterministic evaluation of `readCommand` (`src/assistant/reader.ts`) on `testset.jsonl`.

## Summary

| Metric | Exact / Total | Score |
|---|---|---|
| Overall | 770 / 950 | 81% |
| Refusals | 98 / 138 | 71% |
| Unclear misses | 172 / 950 | 18% |
| Wrong-but-valid misses | 8 / 950 | 1% |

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
| refused | 98 | 38 | 2 | 138 | 71% |

## Refusals Breakdown

| Reason | Exact / Total | Score |
|---|---|---|
| engineering-value | 67 / 79 | 85% |
| edit | 19 / 29 | 66% |
| too-many | 9 / 15 | 60% |
| not-supported | 3 / 15 | 20% |
