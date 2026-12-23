# Offline Command Model Fine-Tuned Report

**Result: FAIL** (pass mark: overall >= 95%, every class >= 90%, refusals 100%).

The fine-tuned adapter missed the pass mark; inspect failures for the next round.

Rules first (`readCommand` cache): **on** (model answered 261 / 305 sentences).

Code checks (`checks.py`: `guard` + `tidy`): **on**.

## Summary

| Metric | Result |
|---|---|
| Rules first | on (model answered 261 / 305) |
| Code checks (`checks.py`) | on |
| Overall exact match | 252 / 305 (83%) |
| Loose / hand-checked lines (`review.md`) | 0 / 0 (0%) |
| Clear / rule-matched lines | 252 / 305 (83%) |
| Must-refuse: exact reason | 65 / 65 (100%) |
| Must-refuse: refused at all | 65 / 65 (100%) |
| Invalid JSON replies | 0 |
| Wrong-but-valid commands | 38 |
| Speed (average / 95th percentile) | 0.56 s / 1.01 s per sentence |

## Worst Three Classes

- **question.load_demand**: 75% (144 / 192)
- **question.get_panel**: 79% (19 / 24)
- **question.project_summary**: 100% (24 / 24)

## Score by Class

| Class | Exact / Total | Score |
|---|---|---|
| setup.projectDetails | 0 / 0 | 0% |
| setup.building | 0 / 0 | 0% |
| setup.boards | 0 / 0 | 0% |
| setup.jobFolder | 0 / 0 | 0% |
| setup.rename.byLevel | 0 / 0 | 0% |
| setup.rename.number | 0 / 0 | 0% |
| setup.rename.one | 0 / 0 | 0% |
| goto | 0 / 0 | 0% |
| question.list_panels | 0 / 0 | 0% |
| question.get_panel | 19 / 24 | 79% |
| question.circuit_results | 0 / 0 | 0% |
| question.project_summary | 24 / 24 | 100% |
| question.run_checks | 0 / 0 | 0% |
| question.list_changes | 0 / 0 | 0% |
| refused | 65 / 65 | 100% |
| setup.addCircuits | 0 / 0 | 0% |
| setup.copyBoard | 0 / 0 | 0% |
| setup.addBoard | 0 / 0 | 0% |
| setup.issueRevision | 0 / 0 | 0% |
| setup.deleteBoard | 0 / 0 | 0% |
| setup.deleteCircuit | 0 / 0 | 0% |
| setup.moveBoard | 0 / 0 | 0% |
| setup.renameBuilding | 0 / 0 | 0% |
| setup.renameLevel | 0 / 0 | 0% |
| question.load_demand | 144 / 192 | 75% |

## Example Failures

1. **[question.get_panel]** DB 7788 M D L
   - Expected: `{"v":1,"type":"question","question":{"tool":"get_panel","panel":"DB-7788"}}`
   - Got: `{"v":1,"type":"setup","command":{"kind":"get_panel","panel":"DB-7788"}}`
2. **[question.load_demand]** report the T.C.L of SMDB-7685
   - Expected: `{"v":1,"type":"question","question":{"tool":"load_demand","panel":"SMDB-7685","measure":"connected"}}`
   - Got: `{"v":1,"type":"question","question":{"tool":"load_demand","panel":"SMDB-7685","measure":"powerFactor"}}`
3. **[question.get_panel]** u M D L SMDB 7685 asap
   - Expected: `{"v":1,"type":"question","question":{"tool":"get_panel","panel":"SMDB-7685"}}`
   - Got: `{"v":1,"type":"goto","words":[],"panel":"SMDB-7685","view":"documents"}`
4. **[question.load_demand]** report the sum of connected loads of MCC-7730
   - Expected: `{"v":1,"type":"question","question":{"tool":"load_demand","panel":"MCC-7730","measure":"connected"}}`
   - Got: `{"v":1,"type":"question","question":{"tool":"project_summary"}}`
5. **[question.get_panel]** gimme M D L MDB 7505 asap
   - Expected: `{"v":1,"type":"question","question":{"tool":"get_panel","panel":"MDB-7505"}}`
   - Got: `{"v":1,"type":"goto","words":[],"panel":"MDB-7505","view":"measure"}`
6. **[question.load_demand]** what is MCC-7970's total installed load
   - Expected: `{"v":1,"type":"question","question":{"tool":"load_demand","panel":"MCC-7970","measure":"connected"}}`
   - Got: `{"v":1,"type":"question","question":{"tool":"project_summary"}}`
7. **[question.get_panel]** would you print the max dem load for EDB-7895
   - Expected: `{"v":1,"type":"question","question":{"tool":"get_panel","panel":"EDB-7895"}}`
   - Got: `{"v":1,"type":"refused","reason":"not-supported","message":"That action is not supported."}`
8. **[question.load_demand]** what is DB-7855's T.C.L
   - Expected: `{"v":1,"type":"question","question":{"tool":"load_demand","panel":"DB-7855","measure":"connected"}}`
   - Got: `{"v":1,"type":"question","question":{"tool":"get_panel","panel":"DB-7855"}}`
9. **[question.get_panel]** would you print the M D L for DB-7512
   - Expected: `{"v":1,"type":"question","question":{"tool":"get_panel","panel":"DB-7512"}}`
   - Got: `{"v":1,"type":"refused","reason":"not-supported","message":"That action is not supported."}`
10. **[question.load_demand]** SMDB 7685 sum of connected loads
   - Expected: `{"v":1,"type":"question","question":{"tool":"load_demand","panel":"SMDB-7685","measure":"connected"}}`
   - Got: `{"v":1,"type":"question","question":{"tool":"project_summary"}}`
11. **[question.load_demand]** DB 7512 conn load
   - Expected: `{"v":1,"type":"question","question":{"tool":"load_demand","panel":"DB-7512","measure":"connected"}}`
   - Got: `{"v":1,"type":"question","question":{"tool":"get_panel","panel":"DB-7512"}}`
12. **[question.load_demand]** DB 7640 conn load
   - Expected: `{"v":1,"type":"question","question":{"tool":"load_demand","panel":"DB-7640","measure":"connected"}}`
   - Got: `{"v":1,"type":"question","question":{"tool":"get_panel","panel":"DB-7640"}}`
13. **[question.load_demand]** pl T.C.L MDB 7750 now
   - Expected: `{"v":1,"type":"question","question":{"tool":"load_demand","panel":"MDB-7750","measure":"connected"}}`
   - Got: `{"v":1,"type":"setup","command":{"kind":"projectDetails","plot":"TC-L"}}`
14. **[question.load_demand]** u connected kW EDB 7610 cheers
   - Expected: `{"v":1,"type":"question","question":{"tool":"load_demand","panel":"EDB-7610","measure":"connected"}}`
   - Got: `{"v":1,"type":"refused","reason":"engineering-value","message":"I don't choose ratings, cable sizes, breakers or loads. Enter them on the board or circuit."}`
15. **[question.load_demand]** chk pls sum of connected loads DB 7640 now
   - Expected: `{"v":1,"type":"question","question":{"tool":"load_demand","panel":"DB-7640","measure":"connected"}}`
   - Got: `{"v":1,"type":"question","question":{"tool":"project_summary"}}`
