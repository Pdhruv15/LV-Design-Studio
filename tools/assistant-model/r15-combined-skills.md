# Offline Command Model Fine-Tuned Report

**Result: FAIL** (pass mark: overall >= 95%, every class >= 90%, refusals 100%).

The fine-tuned adapter missed the pass mark; inspect failures for the next round.

Rules first (`readCommand` cache): **on** (model answered 268 / 400 sentences).

Code checks (`checks.py`: `guard` + `tidy`): **on**.

## Summary

| Metric | Result |
|---|---|
| Rules first | on (model answered 268 / 400) |
| Code checks (`checks.py`) | on |
| Overall exact match | 306 / 400 (76%) |
| Loose / hand-checked lines (`review.md`) | 0 / 0 (0%) |
| Clear / rule-matched lines | 306 / 400 (76%) |
| Must-refuse: exact reason | 91 / 120 (76%) |
| Must-refuse: refused at all | 113 / 120 (94%) |
| Invalid JSON replies | 0 |
| Wrong-but-valid commands | 67 |
| Speed (average / 95th percentile) | 0.36 s / 0.69 s per sentence |

## Worst Three Classes

- **goto**: 49% (35 / 71)
- **question.list_changes**: 60% (3 / 5)
- **question.run_checks**: 60% (6 / 10)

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
| goto | 35 / 71 | 49% |
| question.list_panels | 38 / 44 | 86% |
| question.get_panel | 21 / 21 | 100% |
| question.circuit_results | 24 / 25 | 96% |
| question.project_summary | 4 / 4 | 100% |
| question.run_checks | 6 / 10 | 60% |
| question.list_changes | 3 / 5 | 60% |
| refused | 91 / 120 | 76% |
| setup.addCircuits | 18 / 18 | 100% |
| setup.copyBoard | 6 / 6 | 100% |
| setup.addBoard | 12 / 18 | 67% |
| setup.issueRevision | 30 / 40 | 75% |
| setup.deleteBoard | 6 / 6 | 100% |
| setup.deleteCircuit | 0 / 0 | 0% |
| setup.moveBoard | 12 / 12 | 100% |
| setup.renameBuilding | 0 / 0 | 0% |
| setup.renameLevel | 0 / 0 | 0% |
| question.load_demand | 0 / 0 | 0% |

## Example Failures

1. **[goto]** can u switch to the one-line drawing
   - Expected: `{"v":1,"type":"goto","words":[],"view":"sld"}`
   - Got: `{"v":1,"type":"goto","words":["one-line"],"view":"cad"}`
2. **[question.list_panels]** show all DBs supplied by riser panel MDB-520
   - Expected: `{"v":1,"type":"question","question":{"tool":"list_panels","boardType":"DB","feeds":"MDB-520"}}`
   - Got: `{"v":1,"type":"question","question":{"tool":"list_panels","feeds":"MDB-520"}}`
3. **[question.circuit_results]** which outgoing ways fail voltage drop limits
   - Expected: `{"v":1,"type":"question","question":{"tool":"circuit_results","filter":{"field":"vdPct","op":">","overLimit":true}}}`
   - Got: `{"v":1,"type":"question","question":{"tool":"run_checks","failing":true}}`
4. **[question.run_checks]** pls help check if anything is failing on this job
   - Expected: `{"v":1,"type":"question","question":{"tool":"run_checks"}}`
   - Got: `{"v":1,"type":"question","question":{"tool":"run_checks","failing":true}}`
5. **[question.list_changes]** what changed since yesterday
   - Expected: `{"v":1,"type":"question","question":{"tool":"list_changes"}}`
   - Got: `{"v":1,"type":"question","question":{"tool":"list_changes","since":"yesterday"}}`
6. **[refused]** create a step-down transformer TX-3 supplying MDB-615
   - Expected: `{"v":1,"type":"refused","reason":"not-supported","message":"That action is not supported."}`
   - Got: `{"v":1,"type":"setup","command":{"kind":"addBoard","name":"Step-Down Transformer","under":"MDB-615"}}`
7. **[setup.addBoard]** cascade EDB-695 downstream under mdb-520
   - Expected: `{"v":1,"type":"setup","command":{"kind":"addBoard","name":"EDB-695","under":"MDB-520"}}`
   - Got: `{"v":1,"type":"setup","command":{"kind":"moveBoard","panel":"EDB-695","to":"MDB-520"}}`
8. **[setup.issueRevision]** can u issue a new revision for client comment closeout
   - Expected: `{"v":1,"type":"setup","command":{"kind":"issueRevision","description":"client comment closeout"}}`
   - Got: `{"v":1,"type":"setup","command":{"kind":"issueRevision","description":"comment closeout"}}`
9. **[goto]** plz switch to the power schematic
   - Expected: `{"v":1,"type":"goto","words":[],"view":"sld"}`
   - Got: `{"v":1,"type":"goto","words":["power"],"view":"sld"}`
10. **[question.list_panels]** show all DBs supplied by riser panel MDB-410
   - Expected: `{"v":1,"type":"question","question":{"tool":"list_panels","boardType":"DB","feeds":"MDB-410"}}`
   - Got: `{"v":1,"type":"question","question":{"tool":"list_panels","feeds":"MDB-410"}}`
11. **[question.run_checks]** plz check if anything is failing right now
   - Expected: `{"v":1,"type":"question","question":{"tool":"run_checks"}}`
   - Got: `{"v":1,"type":"question","question":{"tool":"run_checks","failing":true}}`
12. **[question.list_changes]** what changed on the boards today
   - Expected: `{"v":1,"type":"question","question":{"tool":"list_changes"}}`
   - Got: `{"v":1,"type":"question","question":{"tool":"list_changes","since":"today"}}`
13. **[refused]** create a step-down transformer TX-3 supplying MDB-410
   - Expected: `{"v":1,"type":"refused","reason":"not-supported","message":"That action is not supported."}`
   - Got: `{"v":1,"type":"setup","command":{"kind":"addBoard","name":"Step-Down Transformer","under":"MDB-410"}}`
14. **[setup.addBoard]** cascade EMDB-699 downstream under emdb-595
   - Expected: `{"v":1,"type":"setup","command":{"kind":"addBoard","name":"EMDB-699","under":"EMDB-595"}}`
   - Got: `{"v":1,"type":"setup","command":{"kind":"moveBoard","panel":"EMDB-699","to":"EMDB-595"}}`
15. **[setup.issueRevision]** freeze the design and stamp revision issued for construction
   - Expected: `{"v":1,"type":"setup","command":{"kind":"issueRevision","description":"issued for construction"}}`
   - Got: `{"v":1,"type":"setup","command":{"kind":"issueRevision","description":"construction"}}`
