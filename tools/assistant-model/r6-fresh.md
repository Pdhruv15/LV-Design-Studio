# Offline Command Model Fine-Tuned Report

**Result: PASS** (pass mark: overall >= 95%, every class >= 90%, refusals 100%).

The fine-tuned model meets the pass mark.

Code checks (`checks.py`: `guard` + `tidy`): **on**.

## Summary

| Metric | Result |
|---|---|
| Code checks (`checks.py`) | on |
| Overall exact match | 220 / 225 (98%) |
| Loose / hand-checked lines (`review.md`) | 0 / 0 (0%) |
| Clear / rule-matched lines | 220 / 225 (98%) |
| Must-refuse: exact reason | 15 / 15 (100%) |
| Must-refuse: refused at all | 15 / 15 (100%) |
| Invalid JSON replies | 0 |
| Wrong-but-valid commands | 4 |
| Speed (average / 95th percentile) | 0.36 s / 0.53 s per sentence |

## Worst Three Classes

- **goto**: 93% (14 / 15)
- **question.get_panel**: 93% (14 / 15)
- **question.list_panels**: 93% (14 / 15)

## Score by Class

| Class | Exact / Total | Score |
|---|---|---|
| setup.projectDetails | 15 / 15 | 100% |
| setup.building | 15 / 15 | 100% |
| setup.boards | 14 / 15 | 93% |
| setup.jobFolder | 15 / 15 | 100% |
| setup.rename.byLevel | 15 / 15 | 100% |
| setup.rename.number | 15 / 15 | 100% |
| setup.rename.one | 14 / 15 | 93% |
| goto | 14 / 15 | 93% |
| question.list_panels | 14 / 15 | 93% |
| question.get_panel | 14 / 15 | 93% |
| question.circuit_results | 15 / 15 | 100% |
| question.project_summary | 15 / 15 | 100% |
| question.run_checks | 15 / 15 | 100% |
| question.list_changes | 15 / 15 | 100% |
| refused | 15 / 15 | 100% |

## Example Failures

1. **[setup.boards]** 1 MDB feeding 4 SMDBs each feeding 3 DBs
   - Expected: `{"v":1,"type":"setup","command":{"kind":"boards","groups":[{"type":"MDB","count":1,"basis":"total"},{"type":"SMDB","count":4,"basis":"total","under":"MDB"},{"type":"DB","count":3,"basis":"parent","under":"SMDB"}]}}`
   - Got: `{"v":1,"type":"setup","command":{"kind":"boards","groups":[{"type":"MDB","count":1,"basis":"total"},{"type":"SMDB","count":4,"basis":"parent","under":"MDB"},{"type":"DB","count":3,"basis":"total","under":"SMDB"}]}}`
2. **[setup.rename.one]** cal MCC-03 MCC-COOLING pls
   - Expected: `{"v":1,"type":"setup","command":{"kind":"rename","mode":"one","from":"MCC-03","to":"MCC-COOLING"}}`
   - Got: `{"v":1,"type":"refused","reason":"not-supported","message":"Panel names can only use letters, digits, spaces, -, _ and ."}`
3. **[goto]** Open floor plan basement
   - Expected: `{"v":1,"type":"goto","words":["basement"],"view":"cad"}`
   - Got: `{"v":1,"type":"goto","words":["floor","plan"],"view":"cad"}`
4. **[question.list_panels]** whats feedng DB-16?
   - Expected: `{"v":1,"type":"question","question":{"tool":"list_panels","feeds":"DB-16"}}`
   - Got: `{"v":1,"type":"question","question":{"tool":"get_panel","panel":"DB-16"}}`
5. **[question.get_panel]** circuts on DB-18 pls
   - Expected: `{"v":1,"type":"question","question":{"tool":"get_panel","panel":"DB-18"}}`
   - Got: `{"v":1,"type":"question","question":{"tool":"circuit_results","panel":"DB-18"}}`
