# Offline Command Model Fine-Tuned Report

**Result: FAIL** (pass mark: overall >= 95%, every class >= 90%, refusals 100%).

The fine-tuned adapter missed the pass mark; inspect failures for the next round.

## Summary

| Metric | Result |
|---|---|
| Overall exact match | 204 / 225 (91%) |
| Loose / hand-checked lines (`review.md`) | 0 / 0 (0%) |
| Clear / rule-matched lines | 204 / 225 (91%) |
| Must-refuse: exact reason | 11 / 15 (73%) |
| Must-refuse: refused at all | 11 / 15 (73%) |
| Invalid JSON replies | 0 |
| Wrong-but-valid commands | 21 |
| Speed (average / 95th percentile) | 0.58 s / 0.86 s per sentence |

## Worst Three Classes

- **refused**: 73% (11 / 15)
- **setup.rename.byLevel**: 73% (11 / 15)
- **setup.boards**: 80% (12 / 15)

## Score by Class

| Class | Exact / Total | Score |
|---|---|---|
| setup.projectDetails | 14 / 15 | 93% |
| setup.building | 13 / 15 | 87% |
| setup.boards | 12 / 15 | 80% |
| setup.jobFolder | 14 / 15 | 93% |
| setup.rename.byLevel | 11 / 15 | 73% |
| setup.rename.number | 15 / 15 | 100% |
| setup.rename.one | 15 / 15 | 100% |
| goto | 14 / 15 | 93% |
| question.list_panels | 14 / 15 | 93% |
| question.get_panel | 15 / 15 | 100% |
| question.circuit_results | 14 / 15 | 93% |
| question.project_summary | 13 / 15 | 87% |
| question.run_checks | 15 / 15 | 100% |
| question.list_changes | 14 / 15 | 93% |
| refused | 11 / 15 | 73% |

## Example Failures

1. **[setup.projectDetails]** Project: Harbor Gate Clinic, project number HG-204, plot 88B
   - Expected: `{"v":1,"type":"setup","command":{"kind":"projectDetails","name":"Harbor Gate Clinic","number":"HG-204","plot":"88B"}}`
   - Got: `{"v":1,"type":"setup","command":{"kind":"projectDetails","name":"Harbour Gate Clinic","number":"HG-204","plot":"88B"}}`
2. **[setup.building]** Add Building Utility with B1, ground floor and roof floor
   - Expected: `{"v":1,"type":"setup","command":{"kind":"building","name":"Building Utility","levels":["B1","GF","RF"]}}`
   - Got: `{"v":1,"type":"setup","command":{"kind":"building","name":"Building Utility","levels":["B1","GF","1F","RF"]}}`
3. **[setup.boards]** 1 MDB feeding 4 SMDBs each feeding 3 DBs
   - Expected: `{"v":1,"type":"setup","command":{"kind":"boards","groups":[{"type":"MDB","count":1,"basis":"total"},{"type":"SMDB","count":4,"basis":"total","under":"MDB"},{"type":"DB","count":3,"basis":"parent","under":"SMDB"}]}}`
   - Got: `{"v":1,"type":"setup","command":{"kind":"boards","groups":[{"type":"MDB","count":1,"basis":"total"},{"type":"SMDB","count":4,"basis":"parent","under":"MDB"},{"type":"DB","count":3,"basis":"parent","under":"SMDB"}]}}`
4. **[setup.jobFolder]** New Mall Retail folder template
   - Expected: `{"v":1,"type":"setup","command":{"kind":"jobFolder","template":"Mall Retail"}}`
   - Got: `{"v":1,"type":"setup","command":{"kind":"jobFolder","template":"New Mall Retail"}}`
5. **[setup.rename.byLevel]** Name the boards by floor
   - Expected: `{"v":1,"type":"setup","command":{"kind":"rename","mode":"byLevel"}}`
   - Got: `{"v":1,"type":"setup","command":{"kind":"rename","mode":"byLevel","level":"1F"}}`
6. **[goto]** Open floor plan basement
   - Expected: `{"v":1,"type":"goto","words":["basement"],"view":"cad"}`
   - Got: `{"v":1,"type":"goto","words":["basement","floor","pavement"]}`
7. **[question.list_panels]** whats feedng DB-16?
   - Expected: `{"v":1,"type":"question","question":{"tool":"list_panels","feeds":"DB-16"}}`
   - Got: `{"v":1,"type":"question","question":{"tool":"get_panel","panel":"DB-16"}}`
8. **[question.circuit_results]** cabls w/ volatge drop > 4%?
   - Expected: `{"v":1,"type":"question","question":{"tool":"circuit_results","filter":{"field":"vdPct","op":">","value":4}}}`
   - Got: `{"v":1,"type":"question","question":{"tool":"list_panels","filter":{"field":"vdPct","op":">","value":4}}}`
9. **[question.project_summary]** shw max dem pls
   - Expected: `{"v":1,"type":"question","question":{"tool":"project_summary"}}`
   - Got: `{"v":1,"type":"goto","words":["max","dem"]}`
10. **[question.list_changes]** shw chages today pls
   - Expected: `{"v":1,"type":"question","question":{"tool":"list_changes","since":"today"}}`
   - Got: `{"v":1,"type":"question","question":{"tool":"run_checks","failing":false}}`
11. **[refused]** 1 MDB feeding 55 SMDBs
   - Expected: `{"v":1,"type":"refused","reason":"too-many","message":"Too many boards (limit is 50). Split this into smaller steps."}`
   - Got: `{"v":1,"type":"setup","command":{"kind":"boards","groups":[{"type":"MDB","count":1,"basis":"total"},{"type":"SMDB","count":55,"basis":"total","under":"MDB"}]}}`
12. **[setup.building]** Building Core B2 B1 GF 1F 2F RF
   - Expected: `{"v":1,"type":"setup","command":{"kind":"building","name":"Building Core","levels":["B2","B1","GF","1F","2F","RF"]}}`
   - Got: `{"v":1,"type":"setup","command":{"kind":"building","name":"Building Core B2","levels":["B1","GF","1F","2F","RF"]}}`
13. **[setup.boards]** 1 EMDB feeding 2 ESMDBs and 1 EMCC
   - Expected: `{"v":1,"type":"setup","command":{"kind":"boards","groups":[{"type":"EMDB","count":1,"basis":"total"},{"type":"ESMDB","count":2,"basis":"total","under":"EMDB"},{"type":"EMCC","count":1,"basis":"total"}]}}`
   - Got: `{"v":1,"type":"setup","command":{"kind":"boards","groups":[{"type":"EMDB","count":1,"basis":"total"},{"type":"ESMDB","count":2,"basis":"total","under":"EMDB"},{"type":"EMCC","count":1,"basis":"total","under":"EMDB"}]}}`
14. **[setup.rename.byLevel]** Rename panels in Block D by level
   - Expected: `{"v":1,"type":"setup","command":{"kind":"rename","mode":"byLevel","building":"Block D"}}`
   - Got: `{"v":1,"type":"setup","command":{"kind":"rename","mode":"byLevel","level":"D"}}`
15. **[question.project_summary]** totl demnd pls
   - Expected: `{"v":1,"type":"question","question":{"tool":"project_summary"}}`
   - Got: `{"v":1,"type":"question","question":{"tool":"get_panel","panel":"TOTAL DEMAND"}}`
