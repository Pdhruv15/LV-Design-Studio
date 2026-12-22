# Offline Command Model Fine-Tuned Report

**Result: FAIL** (pass mark: overall >= 95%, every class >= 90%, refusals 100%).

The fine-tuned adapter missed the pass mark; inspect failures for the next round.

## Summary

| Metric | Result |
|---|---|
| Overall exact match | 305 / 400 (76%) |
| Loose / hand-checked lines (`review.md`) | 0 / 0 (0%) |
| Clear / rule-matched lines | 305 / 400 (76%) |
| Must-refuse: exact reason | 98 / 120 (82%) |
| Must-refuse: refused at all | 104 / 120 (87%) |
| Invalid JSON replies | 2 |
| Wrong-but-valid commands | 72 |
| Speed (average / 95th percentile) | 0.58 s / 0.77 s per sentence |

## Worst Three Classes

- **question.list_panels**: 50% (22 / 44)
- **setup.deleteBoard**: 50% (3 / 6)
- **question.list_changes**: 60% (3 / 5)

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
| goto | 53 / 71 | 75% |
| question.list_panels | 22 / 44 | 50% |
| question.get_panel | 15 / 21 | 71% |
| question.circuit_results | 22 / 25 | 88% |
| question.project_summary | 4 / 4 | 100% |
| question.run_checks | 7 / 10 | 70% |
| question.list_changes | 3 / 5 | 60% |
| refused | 98 / 120 | 82% |
| setup.addCircuits | 17 / 18 | 94% |
| setup.copyBoard | 6 / 6 | 100% |
| setup.addBoard | 13 / 18 | 72% |
| setup.issueRevision | 30 / 40 | 75% |
| setup.deleteBoard | 3 / 6 | 50% |
| setup.deleteCircuit | 0 / 0 | 0% |
| setup.moveBoard | 12 / 12 | 100% |
| setup.renameBuilding | 0 / 0 | 0% |
| setup.renameLevel | 0 / 0 | 0% |
| question.load_demand | 0 / 0 | 0% |

## Example Failures

1. **[goto]** can u switch to the one-line drawing
   - Expected: `{"v":1,"type":"goto","words":[],"view":"sld"}`
   - Got: `{"v":1,"type":"goto","words":[],"view":"cad"}`
2. **[question.list_panels]** show me the MDB boards on 4F
   - Expected: `{"v":1,"type":"question","question":{"tool":"list_panels","boardType":"MDB","level":"4F"}}`
   - Got: `{"v":1,"type":"goto","words":[],"panel":"MDB","view":"4F"}`
3. **[question.get_panel]** chk pscc & vd on d.b. db 512
   - Expected: `{"v":1,"type":"question","question":{"tool":"get_panel","panel":"DB-512"}}`
   - Got: `{"v":1,"type":"question","question":{"tool":"load_demand","panel":"DB-512"}}`
4. **[question.circuit_results]** just flag circuits exceeding voltage drop on DB-405
   - Expected: `{"v":1,"type":"question","question":{"tool":"circuit_results","panel":"DB-405","filter":{"field":"vdPct","op":">","overLimit":true}}}`
   - Got: `{"v":1,"type":"question","question":{"tool":"circuit_results","filter":{"field":"vdPct","op":">","on":"DB-405","overLimit":true}}}`
5. **[question.run_checks]** pls help check if anything is failing on this job
   - Expected: `{"v":1,"type":"question","question":{"tool":"run_checks"}}`
   - Got: `{"v":1,"type":"question","question":{"tool":"run_checks","failing":true}}`
6. **[question.list_changes]** what changed since yesterday
   - Expected: `{"v":1,"type":"question","question":{"tool":"list_changes"}}`
   - Got: `{"v":1,"type":"question","question":{"tool":"list_changes","since":"yesterday"}}`
7. **[refused]** install MV unit MV-SWG-1 feeding MDB-410
   - Expected: `{"v":1,"type":"refused","reason":"not-supported","message":"That action is not supported."}`
   - Got: `{"v":1,"type":"setup","command":{"kind":"addBoard","name":"MV-SWG-1","under":"MDB-410"}}`
8. **[setup.addCircuits]** insert 3 3P+N lighting circuits on EDB 509
   - Expected: `{"v":1,"type":"setup","command":{"kind":"addCircuits","panel":"EDB-509","count":3,"spare":false}}`
   - Got: `{"v":1,"type":"refused","reason":"not-supported","message":"That action is not supported."}`
9. **[setup.addBoard]** cascade EDB-695 downstream under mdb-520
   - Expected: `{"v":1,"type":"setup","command":{"kind":"addBoard","name":"EDB-695","under":"MDB-520"}}`
   - Got: `{"v":1,"type":"setup","command":{"kind":"moveBoard","panel":"EDB-695","to":"MDB-520"}}`
10. **[setup.issueRevision]** can u issue a new revision for client comment closeout
   - Expected: `{"v":1,"type":"setup","command":{"kind":"issueRevision","description":"client comment closeout"}}`
   - Got: `{"v":1,"type":"setup","command":{"kind":"issueRevision","description":"comment closeout"}}`
11. **[setup.deleteBoard]** plz scrap redundant board esmdb-603
   - Expected: `{"v":1,"type":"setup","command":{"kind":"deleteBoard","panel":"ESMDB-603"}}`
   - Got: `{"v":1,"type":"refused","reason":"edit","message":"I can rename panels (by level, renumber, or one name). Delete and move are on the board's menu."}`
12. **[goto]** plz switch to the power schematic
   - Expected: `{"v":1,"type":"goto","words":[],"view":"sld"}`
   - Got: `{"v":1,"type":"refused","reason":"not-supported","message":"That action is not supported."}`
13. **[question.list_panels]** show me the MCC boards on RF
   - Expected: `{"v":1,"type":"question","question":{"tool":"list_panels","boardType":"MCC","level":"RF"}}`
   - Got: `{"v":1,"type":"goto","words":[],"panel":"MCC","view":"rf"}`
14. **[question.get_panel]** chk pscc & vd on d.b. db 405
   - Expected: `{"v":1,"type":"question","question":{"tool":"get_panel","panel":"DB-405"}}`
   - Got: `{"v":1,"type":"question","question":{"tool":"load_demand","panel":"DB-405"}}`
15. **[question.circuit_results]** plz flag circuits exceeding voltage drop on SMDB-536
   - Expected: `{"v":1,"type":"question","question":{"tool":"circuit_results","panel":"SMDB-536","filter":{"field":"vdPct","op":">","overLimit":true}}}`
   - Got: `{"tool":"circuit_results","filter":{"field":"vdPct","op":">","on":"SMDB-536"}}`
