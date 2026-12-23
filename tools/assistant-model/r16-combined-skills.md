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
| Overall exact match | 298 / 400 (74%) |
| Loose / hand-checked lines (`review.md`) | 0 / 0 (0%) |
| Clear / rule-matched lines | 298 / 400 (74%) |
| Must-refuse: exact reason | 90 / 120 (75%) |
| Must-refuse: refused at all | 113 / 120 (94%) |
| Invalid JSON replies | 3 |
| Wrong-but-valid commands | 59 |
| Speed (average / 95th percentile) | 0.39 s / 0.77 s per sentence |

## Worst Three Classes

- **setup.moveBoard**: 33% (4 / 12)
- **goto**: 49% (35 / 71)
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
| goto | 35 / 71 | 49% |
| question.list_panels | 37 / 44 | 84% |
| question.get_panel | 20 / 21 | 95% |
| question.circuit_results | 23 / 25 | 92% |
| question.project_summary | 4 / 4 | 100% |
| question.run_checks | 10 / 10 | 100% |
| question.list_changes | 3 / 5 | 60% |
| refused | 90 / 120 | 75% |
| setup.addCircuits | 18 / 18 | 100% |
| setup.copyBoard | 6 / 6 | 100% |
| setup.addBoard | 13 / 18 | 72% |
| setup.issueRevision | 30 / 40 | 75% |
| setup.deleteBoard | 5 / 6 | 83% |
| setup.deleteCircuit | 0 / 0 | 0% |
| setup.moveBoard | 4 / 12 | 33% |
| setup.renameBuilding | 0 / 0 | 0% |
| setup.renameLevel | 0 / 0 | 0% |
| question.load_demand | 0 / 0 | 0% |

## Example Failures

1. **[goto]** can u switch to the one-line drawing
   - Expected: `{"v":1,"type":"goto","words":[],"view":"sld"}`
   - Got: `{"v":1,"type":"goto","words":["one-line"],"view":"cad"}`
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
6. **[refused]** create a step-down transformer TX-3 supplying MDB-615
   - Expected: `{"v":1,"type":"refused","reason":"not-supported","message":"That action is not supported."}`
   - Got: `invalid JSON ({"v":1,"type":"setup","command":{"kind":"building","name":"MDB-615","levels":["TX-3","DB-3F","DB-2F","DB-1F","GF","1F","2F","3F","4F","5F","6F","7F","8F","9F",")`
7. **[setup.addBoard]** cascade EDB-695 downstream under mdb-520
   - Expected: `{"v":1,"type":"setup","command":{"kind":"addBoard","name":"EDB-695","under":"MDB-520"}}`
   - Got: `{"v":1,"type":"setup","command":{"kind":"moveBoard","panel":"EDB-695","to":"MDB-520"}}`
8. **[setup.issueRevision]** plz issue a new revision for IFC stage 2
   - Expected: `{"v":1,"type":"setup","command":{"kind":"issueRevision","description":"IFC stage 2"}}`
   - Got: `{"v":1,"type":"setup","command":{"kind":"issueRevision","description":"issue a new revision for IFC stage 2"}}`
9. **[setup.deleteBoard]** pls help scrap redundant board db-512
   - Expected: `{"v":1,"type":"setup","command":{"kind":"deleteBoard","panel":"DB-512"}}`
   - Got: `{"v":1,"type":"refused","reason":"edit","message":"I can rename panels (by level, renumber, or one name). Delete and move are on the board's menu."}`
10. **[setup.moveBoard]** re-route EDB-471 so it is fed from MDB-615
   - Expected: `{"v":1,"type":"setup","command":{"kind":"moveBoard","panel":"EDB-471","to":"MDB-615"}}`
   - Got: `{"v":1,"type":"refused","reason":"edit","message":"I can rename panels (by level, renumber, or one name). Delete and move are on the board's menu."}`
11. **[goto]** plz switch to the power schematic
   - Expected: `{"v":1,"type":"goto","words":[],"view":"sld"}`
   - Got: `{"v":1,"type":"refused","reason":"not-supported","message":"That action is not supported."}`
12. **[question.list_panels]** show all DBs supplied by riser panel MDB-520
   - Expected: `{"v":1,"type":"question","question":{"tool":"list_panels","boardType":"DB","feeds":"MDB-520"}}`
   - Got: `{"v":1,"type":"question","question":{"tool":"list_panels","feeds":"MDB-520"}}`
13. **[question.circuit_results]** which outgoing ways fail voltage drop limits
   - Expected: `{"v":1,"type":"question","question":{"tool":"circuit_results","filter":{"field":"vdPct","op":">","overLimit":true}}}`
   - Got: `{"v":1,"type":"question","question":{"tool":"run_checks","failing":true}}`
14. **[question.list_changes]** what changed on the boards today
   - Expected: `{"v":1,"type":"question","question":{"tool":"list_changes"}}`
   - Got: `{"v":1,"type":"question","question":{"tool":"list_changes","since":"today"}}`
15. **[refused]** create a step-down transformer TX-3 supplying MDB-410
   - Expected: `{"v":1,"type":"refused","reason":"not-supported","message":"That action is not supported."}`
   - Got: `invalid JSON ({"v":1,"type":"setup","command":{"kind":"building","name":"MDB-410","levels":["B1","GF","1F","2F","3F","4F","5F","6F","7F","8F","9F","10F","11F","12F","13F","14)`
