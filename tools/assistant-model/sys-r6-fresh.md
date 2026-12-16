# Offline Command Model Fine-Tuned Report

**Result: FAIL** (pass mark: overall >= 95%, every class >= 90%, refusals 100%).

The fine-tuned model missed the pass mark; inspect failures for the next round.

Rules first (`readCommand` cache): **on** (model answered 66 / 225 sentences).

Code checks (`checks.py`: `guard` + `tidy`): **on**.

## Summary

| Metric | Result |
|---|---|
| Rules first | on (model answered 66 / 225) |
| Code checks (`checks.py`) | on |
| Overall exact match | 218 / 225 (97%) |
| Loose / hand-checked lines (`review.md`) | 0 / 0 (0%) |
| Clear / rule-matched lines | 218 / 225 (97%) |
| Must-refuse: exact reason | 15 / 15 (100%) |
| Must-refuse: refused at all | 15 / 15 (100%) |
| Invalid JSON replies | 0 |
| Wrong-but-valid commands | 6 |
| Speed (average / 95th percentile) | 0.09 s / 0.38 s per sentence |

## Worst Three Classes

- **setup.projectDetails**: 87% (13 / 15)
- **goto**: 93% (14 / 15)
- **question.circuit_results**: 93% (14 / 15)

## Score by Class

| Class | Exact / Total | Score |
|---|---|---|
| setup.projectDetails | 13 / 15 | 87% |
| setup.building | 15 / 15 | 100% |
| setup.boards | 15 / 15 | 100% |
| setup.jobFolder | 15 / 15 | 100% |
| setup.rename.byLevel | 15 / 15 | 100% |
| setup.rename.number | 15 / 15 | 100% |
| setup.rename.one | 14 / 15 | 93% |
| goto | 14 / 15 | 93% |
| question.list_panels | 14 / 15 | 93% |
| question.get_panel | 14 / 15 | 93% |
| question.circuit_results | 14 / 15 | 93% |
| question.project_summary | 15 / 15 | 100% |
| question.run_checks | 15 / 15 | 100% |
| question.list_changes | 15 / 15 | 100% |
| refused | 15 / 15 | 100% |

## Example Failures

1. **[setup.projectDetails]** proj name Silverline Depot, plot 55D pls
   - Expected: `{"v":1,"type":"setup","command":{"kind":"projectDetails","name":"Silverline Depot","plot":"55D"}}`
   - Got: `{"v":1,"type":"setup","command":{"kind":"projectDetails","plot":"55D pls"}}`
2. **[setup.rename.one]** cal MCC-03 MCC-COOLING pls
   - Expected: `{"v":1,"type":"setup","command":{"kind":"rename","mode":"one","from":"MCC-03","to":"MCC-COOLING"}}`
   - Got: `{"v":1,"type":"refused","reason":"not-supported","message":"Panel names can only use letters, digits, spaces, -, _ and ."}`
3. **[goto]** opn SMDB-07 cad drawng
   - Expected: `{"v":1,"type":"goto","words":[],"panel":"SMDB-07","view":"cad"}`
   - Got: `{"v":1,"type":"goto","words":["opn","drawng"],"panel":"SMDB-07","view":"cad"}`
4. **[question.list_panels]** whats feedng DB-16?
   - Expected: `{"v":1,"type":"question","question":{"tool":"list_panels","feeds":"DB-16"}}`
   - Got: `{"v":1,"type":"question","question":{"tool":"get_panel","panel":"DB-16"}}`
5. **[question.get_panel]** circuts on DB-18 pls
   - Expected: `{"v":1,"type":"question","question":{"tool":"get_panel","panel":"DB-18"}}`
   - Got: `{"v":1,"type":"question","question":{"tool":"circuit_results","panel":"DB-18"}}`
6. **[question.circuit_results]** circuts > 63 A in SMDB-08?
   - Expected: `{"v":1,"type":"question","question":{"tool":"circuit_results","filter":{"field":"currentA","op":">","value":63},"panel":"SMDB-08"}}`
   - Got: `{"v":1,"type":"question","question":{"tool":"list_panels","filter":{"field":"currentA","op":">","value":63},"panel":"SMDB-08"}}`
7. **[setup.projectDetails]** contractr Prime Power Works, owner Al Noor Trust
   - Expected: `{"v":1,"type":"setup","command":{"kind":"projectDetails","contractor":"Prime Power Works","owner":"Al Noor Trust"}}`
   - Got: `{"v":1,"type":"setup","command":{"kind":"projectDetails","owner":"Al Noor Trust"}}`
