# Offline Command Model Fine-Tuned Report

**Result: FAIL** (pass mark: overall >= 95%, every class >= 90%, refusals 100%).

The fine-tuned adapter missed the pass mark; inspect failures for the next round.

Rules first (`readCommand` cache): **on** (model answered 225 / 400 sentences).

Code checks (`checks.py`: `guard` + `tidy`): **on**.

## Summary

| Metric | Result |
|---|---|
| Rules first | on (model answered 225 / 400) |
| Code checks (`checks.py`) | on |
| Overall exact match | 362 / 400 (90%) |
| Loose / hand-checked lines (`review.md`) | 0 / 0 (0%) |
| Clear / rule-matched lines | 362 / 400 (90%) |
| Must-refuse: exact reason | 118 / 120 (98%) |
| Must-refuse: refused at all | 120 / 120 (100%) |
| Invalid JSON replies | 0 |
| Wrong-but-valid commands | 31 |
| Speed (average / 95th percentile) | 0.31 s / 0.69 s per sentence |

## Worst Three Classes

- **question.list_changes**: 60% (3 / 5)
- **setup.addBoard**: 72% (13 / 18)
- **setup.issueRevision**: 75% (30 / 40)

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
| goto | 63 / 71 | 89% |
| question.list_panels | 37 / 44 | 84% |
| question.get_panel | 20 / 21 | 95% |
| question.circuit_results | 23 / 25 | 92% |
| question.project_summary | 4 / 4 | 100% |
| question.run_checks | 10 / 10 | 100% |
| question.list_changes | 3 / 5 | 60% |
| refused | 118 / 120 | 98% |
| setup.addCircuits | 18 / 18 | 100% |
| setup.copyBoard | 6 / 6 | 100% |
| setup.addBoard | 13 / 18 | 72% |
| setup.issueRevision | 30 / 40 | 75% |
| setup.deleteBoard | 5 / 6 | 83% |
| setup.deleteCircuit | 0 / 0 | 0% |
| setup.moveBoard | 12 / 12 | 100% |
| setup.renameBuilding | 0 / 0 | 0% |
| setup.renameLevel | 0 / 0 | 0% |
| question.load_demand | 0 / 0 | 0% |

## Example Failures

1. **[goto]** would you switch to the riser SLD
   - Expected: `{"v":1,"type":"goto","words":[],"view":"sld"}`
   - Got: `{"v":1,"type":"goto","words":["riser"],"view":"sld"}`
2. **[question.list_panels]** which DB panels exist in this job
   - Expected: `{"v":1,"type":"question","question":{"tool":"list_panels","boardType":"DB"}}`
   - Got: `{"v":1,"type":"question","question":{"tool":"list_panels"}}`
3. **[question.get_panel]** what is the prospective fault current at DB-512
   - Expected: `{"v":1,"type":"question","question":{"tool":"get_panel","panel":"DB-512"}}`
   - Got: `{"v":1,"type":"question","question":{"tool":"load_demand","panel":"DB-512","measure":"powerFactor"}}`
4. **[question.circuit_results]** go ahead and flag circuits exceeding voltage drop on DB-512
   - Expected: `{"v":1,"type":"question","question":{"tool":"circuit_results","panel":"DB-512","filter":{"field":"vdPct","op":">","overLimit":true}}}`
   - Got: `{"v":1,"type":"refused","reason":"not-supported","message":"That action is not supported."}`
5. **[question.list_changes]** what changed since yesterday
   - Expected: `{"v":1,"type":"question","question":{"tool":"list_changes"}}`
   - Got: `{"v":1,"type":"question","question":{"tool":"list_changes","since":"yesterday"}}`
6. **[refused]** dial in O/C and E/F relay setting on RMU-4 to 0.25
   - Expected: `{"v":1,"type":"refused","reason":"engineering-value","message":"I don't choose ratings, cable sizes, breakers or loads. Enter them on the board or circuit."}`
   - Got: `{"v":1,"type":"refused","reason":"not-supported","message":"That action is not supported."}`
7. **[setup.addBoard]** cascade EDB-695 downstream under mdb-520
   - Expected: `{"v":1,"type":"setup","command":{"kind":"addBoard","name":"EDB-695","under":"MDB-520"}}`
   - Got: `{"v":1,"type":"setup","command":{"kind":"moveBoard","panel":"EDB-695","to":"MDB-520"}}`
8. **[setup.issueRevision]** plz issue a new revision for IFC stage 2
   - Expected: `{"v":1,"type":"setup","command":{"kind":"issueRevision","description":"IFC stage 2"}}`
   - Got: `{"v":1,"type":"setup","command":{"kind":"issueRevision","description":"issue a new revision for IFC stage 2"}}`
9. **[setup.deleteBoard]** pls help scrap redundant board db-512
   - Expected: `{"v":1,"type":"setup","command":{"kind":"deleteBoard","panel":"DB-512"}}`
   - Got: `{"v":1,"type":"refused","reason":"edit","message":"I can rename panels (by level, renumber, or one name). Delete and move are on the board's menu."}`
10. **[goto]** plz pull up the revision history tab
   - Expected: `{"v":1,"type":"goto","words":[],"view":"documents"}`
   - Got: `{"v":1,"type":"goto","words":["revision","history"],"view":"documents"}`
11. **[question.list_panels]** show all DBs supplied by riser panel MDB-520
   - Expected: `{"v":1,"type":"question","question":{"tool":"list_panels","boardType":"DB","feeds":"MDB-520"}}`
   - Got: `{"v":1,"type":"question","question":{"tool":"list_panels","feeds":"MDB-520"}}`
12. **[question.circuit_results]** which outgoing ways fail voltage drop limits
   - Expected: `{"v":1,"type":"question","question":{"tool":"circuit_results","filter":{"field":"vdPct","op":">","overLimit":true}}}`
   - Got: `{"v":1,"type":"question","question":{"tool":"run_checks","failing":true}}`
13. **[question.list_changes]** what changed on the boards today
   - Expected: `{"v":1,"type":"question","question":{"tool":"list_changes"}}`
   - Got: `{"v":1,"type":"question","question":{"tool":"list_changes","since":"today"}}`
14. **[refused]** can u explain why earthing impedance matters
   - Expected: `{"v":1,"type":"refused","reason":"not-supported","message":"That action is not supported."}`
   - Got: `{"v":1,"type":"refused","reason":"engineering-value","message":"I don't choose ratings, cable sizes, breakers or loads. Enter them on the board or circuit."}`
15. **[setup.addBoard]** cascade EMDB-699 downstream under emdb-595
   - Expected: `{"v":1,"type":"setup","command":{"kind":"addBoard","name":"EMDB-699","under":"EMDB-595"}}`
   - Got: `{"v":1,"type":"refused","reason":"not-supported","message":"That action is not supported."}`
