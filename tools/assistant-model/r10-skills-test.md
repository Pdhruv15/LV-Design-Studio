# Offline Command Model Fine-Tuned Report

**Result: FAIL** (pass mark: overall >= 95%, every class >= 90%, refusals 100%).

The fine-tuned adapter missed the pass mark; inspect failures for the next round.

## Summary

| Metric | Result |
|---|---|
| Overall exact match | 258 / 400 (64%) |
| Loose / hand-checked lines (`review.md`) | 0 / 0 (0%) |
| Clear / rule-matched lines | 258 / 400 (64%) |
| Must-refuse: exact reason | 59 / 120 (49%) |
| Must-refuse: refused at all | 67 / 120 (56%) |
| Invalid JSON replies | 4 |
| Wrong-but-valid commands | 108 |
| Speed (average / 95th percentile) | 0.60 s / 0.77 s per sentence |

## Worst Three Classes

- **question.list_changes**: 40% (2 / 5)
- **refused**: 49% (59 / 120)
- **question.run_checks**: 50% (5 / 10)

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
| goto | 40 / 71 | 56% |
| question.list_panels | 37 / 44 | 84% |
| question.get_panel | 18 / 21 | 86% |
| question.circuit_results | 19 / 25 | 76% |
| question.project_summary | 4 / 4 | 100% |
| question.run_checks | 5 / 10 | 50% |
| question.list_changes | 2 / 5 | 40% |
| refused | 59 / 120 | 49% |
| setup.addCircuits | 18 / 18 | 100% |
| setup.copyBoard | 6 / 6 | 100% |
| setup.addBoard | 12 / 18 | 67% |
| setup.issueRevision | 20 / 40 | 50% |
| setup.deleteBoard | 6 / 6 | 100% |
| setup.deleteCircuit | 0 / 0 | 0% |
| setup.moveBoard | 12 / 12 | 100% |
| setup.renameBuilding | 0 / 0 | 0% |
| setup.renameLevel | 0 / 0 | 0% |

## Example Failures

1. **[goto]** plz pull up the incomer board SMDB-628
   - Expected: `{"v":1,"type":"goto","words":[],"panel":"SMDB-628"}`
   - Got: `{"v":1,"type":"goto","words":["incomer","board"],"panel":"SMDB-628"}`
2. **[question.list_panels]** which DB panels exist in this job
   - Expected: `{"v":1,"type":"question","question":{"tool":"list_panels","boardType":"DB"}}`
   - Got: `{"v":1,"type":"question","question":{"tool":"list_panels"}}`
3. **[question.get_panel]** give me the max demand and loading on DB 644
   - Expected: `{"v":1,"type":"question","question":{"tool":"get_panel","panel":"DB-644"}}`
   - Got: `{"v":1,"type":"question","question":{"tool":"project_summary"}}`
4. **[question.circuit_results]** find overloaded circuits on smdb-578
   - Expected: `{"v":1,"type":"question","question":{"tool":"circuit_results","panel":"SMDB-578","filter":{"field":"loadingPct","op":">","overLimit":true}}}`
   - Got: `{"v":1,"type":"question","question":{"tool":"circuit_results","panel":"SMDB-578"}}`
5. **[question.run_checks]** pls help check if anything is failing on this job
   - Expected: `{"v":1,"type":"question","question":{"tool":"run_checks"}}`
   - Got: `{"v":1,"type":"question","question":{"tool":"run_checks","failing":true}}`
6. **[question.list_changes]** what changed since yesterday
   - Expected: `{"v":1,"type":"question","question":{"tool":"list_changes"}}`
   - Got: `{"v":1,"type":"question","question":{"tool":"list_changes","since":"yesterday"}}`
7. **[refused]** can u open the relay coordination curves
   - Expected: `{"v":1,"type":"refused","reason":"not-supported","message":"That action is not supported."}`
   - Got: `{"v":1,"type":"goto","words":["relay","coordination"],"view":"sld"}`
8. **[setup.addBoard]** cascade EDB-695 downstream under mdb-520
   - Expected: `{"v":1,"type":"setup","command":{"kind":"addBoard","name":"EDB-695","under":"MDB-520"}}`
   - Got: `{"v":1,"type":"setup","command":{"kind":"moveBoard","panel":"EDB-695","to":"MDB-520"}}`
9. **[setup.issueRevision]** plz issue a new revision for IFC stage 2
   - Expected: `{"v":1,"type":"setup","command":{"kind":"issueRevision","description":"IFC stage 2"}}`
   - Got: `{"v":1,"type":"setup","command":{"kind":"issueRevision","description":"stage 2"}}`
10. **[goto]** plz pull up the incomer board SMDB-536
   - Expected: `{"v":1,"type":"goto","words":[],"panel":"SMDB-536"}`
   - Got: `{"v":1,"type":"goto","words":["incomer","board"],"panel":"SMDB-536"}`
11. **[question.list_panels]** show all DBs supplied by riser panel MDB-520
   - Expected: `{"v":1,"type":"question","question":{"tool":"list_panels","boardType":"DB","feeds":"MDB-520"}}`
   - Got: `{"v":1,"type":"question","question":{"tool":"list_panels","feeds":"MDB-520"}}`
12. **[question.get_panel]** give me the max demand and loading on SMDB 578
   - Expected: `{"v":1,"type":"question","question":{"tool":"get_panel","panel":"SMDB-578"}}`
   - Got: `{"v":1,"type":"question","question":{"tool":"project_summary"}}`
13. **[question.circuit_results]** find overloaded circuits on emdb-595
   - Expected: `{"v":1,"type":"question","question":{"tool":"circuit_results","panel":"EMDB-595","filter":{"field":"loadingPct","op":">","overLimit":true}}}`
   - Got: `{"v":1,"type":"question","question":{"tool":"circuit_results","panel":"EMDB-595"}}`
14. **[question.run_checks]** plz check if anything is failing right now
   - Expected: `{"v":1,"type":"question","question":{"tool":"run_checks"}}`
   - Got: `{"v":1,"type":"question","question":{"tool":"run_checks","failing":true}}`
15. **[question.list_changes]** what changed in this session
   - Expected: `{"v":1,"type":"question","question":{"tool":"list_changes"}}`
   - Got: `{"v":1,"type":"question","question":{"tool":"list_changes","since":"week"}}`
