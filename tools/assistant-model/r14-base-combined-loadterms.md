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
| Overall exact match | 144 / 305 (47%) |
| Loose / hand-checked lines (`review.md`) | 0 / 0 (0%) |
| Clear / rule-matched lines | 144 / 305 (47%) |
| Must-refuse: exact reason | 65 / 65 (100%) |
| Must-refuse: refused at all | 65 / 65 (100%) |
| Invalid JSON replies | 1 |
| Wrong-but-valid commands | 140 |
| Speed (average / 95th percentile) | 0.46 s / 0.75 s per sentence |

## Worst Three Classes

- **question.load_demand**: 22% (43 / 192)
- **question.get_panel**: 75% (18 / 24)
- **question.project_summary**: 75% (18 / 24)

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
| question.get_panel | 18 / 24 | 75% |
| question.circuit_results | 0 / 0 | 0% |
| question.project_summary | 18 / 24 | 75% |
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
| question.load_demand | 43 / 192 | 22% |

## Example Failures

1. **[question.get_panel]** i want max dem load on DB-7512
   - Expected: `{"v":1,"type":"question","question":{"tool":"get_panel","panel":"DB-7512"}}`
   - Got: `{"v":1,"type":"question","question":{"tool":"load_demand","panel":"DB-7512","diversity":true}}`
2. **[question.project_summary]** pl T.C.L of the project
   - Expected: `{"v":1,"type":"question","question":{"tool":"project_summary"}}`
   - Got: `{"v":1,"type":"question","question":{"tool":"load_demand","level":"T.C"}}`
3. **[question.load_demand]** report the T.C.L of SMDB-7685
   - Expected: `{"v":1,"type":"question","question":{"tool":"load_demand","panel":"SMDB-7685","measure":"connected"}}`
   - Got: `{"v":1,"type":"question","question":{"tool":"get_panel","panel":"SMDB-7685"}}`
4. **[question.get_panel]** display mdl on DB-7640
   - Expected: `{"v":1,"type":"question","question":{"tool":"get_panel","panel":"DB-7640"}}`
   - Got: `{"v":1,"type":"goto","words":[],"panel":"DB-7640"}`
5. **[question.project_summary]** display the mdl for the development
   - Expected: `{"v":1,"type":"question","question":{"tool":"project_summary"}}`
   - Got: `{"v":1,"type":"question","question":{"tool":"load_demand","diversity":true}}`
6. **[question.load_demand]** could you tell me the sum of connected loads of MDB-7505
   - Expected: `{"v":1,"type":"question","question":{"tool":"load_demand","panel":"MDB-7505","measure":"connected"}}`
   - Got: `{"v":1,"type":"question","question":{"tool":"project_summary"}}`
7. **[question.get_panel]** DB 7788 M D L
   - Expected: `{"v":1,"type":"question","question":{"tool":"get_panel","panel":"DB-7788"}}`
   - Got: `{"v":1,"type":"setup","command":{"kind":"get_panel","panel":"DB-7788"}}`
8. **[question.project_summary]** i want the M D L for the project
   - Expected: `{"v":1,"type":"question","question":{"tool":"project_summary"}}`
   - Got: `{"v":1,"type":"question","question":{"tool":"load_demand","boardType":"MDB"}}`
9. **[question.load_demand]** read the connected kW of DB-7640
   - Expected: `{"v":1,"type":"question","question":{"tool":"load_demand","panel":"DB-7640","measure":"connected"}}`
   - Got: `{"v":1,"type":"question","question":{"tool":"get_panel","panel":"DB-7640"}}`
10. **[question.get_panel]** u M D L SMDB 7685 asap
   - Expected: `{"v":1,"type":"question","question":{"tool":"get_panel","panel":"SMDB-7685"}}`
   - Got: `{"v":1,"type":"goto","words":[],"panel":"SMDB-7685","view":"documents"}`
11. **[question.project_summary]** look up the M D L for the project
   - Expected: `{"v":1,"type":"question","question":{"tool":"project_summary"}}`
   - Got: `{"v":1,"type":"question","question":{"tool":"load_demand","boardType":"MDB"}}`
12. **[question.load_demand]** report the sum of connected loads of MCC-7730
   - Expected: `{"v":1,"type":"question","question":{"tool":"load_demand","panel":"MCC-7730","measure":"connected"}}`
   - Got: `{"v":1,"type":"question","question":{"tool":"project_summary"}}`
13. **[question.get_panel]** gimme M D L MDB 7505 asap
   - Expected: `{"v":1,"type":"question","question":{"tool":"get_panel","panel":"MDB-7505"}}`
   - Got: `{"v":1,"type":"goto","words":[],"panel":"MDB-7505"}`
14. **[question.project_summary]** u mdl of the job
   - Expected: `{"v":1,"type":"question","question":{"tool":"project_summary"}}`
   - Got: `{"v":1,"type":"question","question":{"tool":"load_demand","level":"M"}}`
15. **[question.load_demand]** i want conn load on MCC-7730
   - Expected: `{"v":1,"type":"question","question":{"tool":"load_demand","panel":"MCC-7730","measure":"connected"}}`
   - Got: `{"v":1,"type":"question","question":{"tool":"get_panel","panel":"MCC-7730"}}`
