# Offline Command Model Fine-Tuned Report

**Result: FAIL** (pass mark: overall >= 95%, every class >= 90%, refusals 100%).

The fine-tuned model missed the pass mark; inspect failures for the next round.

Rules first (`readCommand` cache): **on** (model answered 73 / 110 sentences).

Code checks (`checks.py`: `guard` + `tidy`): **on**.

## Summary

| Metric | Result |
|---|---|
| Rules first | on (model answered 73 / 110) |
| Code checks (`checks.py`) | on |
| Overall exact match | 90 / 110 (82%) |
| Loose / hand-checked lines (`review.md`) | 0 / 0 (0%) |
| Clear / rule-matched lines | 90 / 110 (82%) |
| Must-refuse: exact reason | 0 / 0 (0%) |
| Must-refuse: refused at all | 0 / 0 (0%) |
| Invalid JSON replies | 0 |
| Wrong-but-valid commands | 15 |
| Speed (average / 95th percentile) | 0.29 s / 0.60 s per sentence |

## Worst Three Classes

- **setup.boards**: 69% (27 / 39)
- **goto**: 82% (33 / 40)
- **setup.building**: 97% (30 / 31)

## Score by Class

| Class | Exact / Total | Score |
|---|---|---|
| setup.projectDetails | 0 / 0 | 0% |
| setup.building | 30 / 31 | 97% |
| setup.boards | 27 / 39 | 69% |
| setup.jobFolder | 0 / 0 | 0% |
| setup.rename.byLevel | 0 / 0 | 0% |
| setup.rename.number | 0 / 0 | 0% |
| setup.rename.one | 0 / 0 | 0% |
| goto | 33 / 40 | 82% |
| question.list_panels | 0 / 0 | 0% |
| question.get_panel | 0 / 0 | 0% |
| question.circuit_results | 0 / 0 | 0% |
| question.project_summary | 0 / 0 | 0% |
| question.run_checks | 0 / 0 | 0% |
| question.list_changes | 0 / 0 | 0% |
| refused | 0 / 0 | 0% |

## Example Failures

1. **[setup.building]** I need Millrace Plantroom created with just basement 2, basement 1, lower ground and ground
   - Expected: `{"v":1,"type":"setup","command":{"kind":"building","name":"Millrace Plantroom","levels":["B2","B1","LG","GF"]}}`
   - Got: `{"v":1,"type":"setup","command":{"kind":"projectDetails","name":"Millrace Plantroom","levels":["B2","B1","LG","GF","M","1F","2F"]}}`
2. **[setup.boards]** Create 2 MDBs each feeding 3 SMDBs and each SMDB feeding 2 DBs
   - Expected: `{"v":1,"type":"setup","command":{"kind":"boards","groups":[{"type":"MDB","count":2,"basis":"total"},{"type":"SMDB","count":3,"basis":"parent","under":"MDB"},{"type":"DB","count":2,"basis":"parent","under":"SMDB"}]}}`
   - Got: `{"v":1,"type":"setup","command":{"kind":"boards","groups":[{"type":"MDB","count":2,"basis":"total"},{"type":"SMDB","count":3,"basis":"total","under":"MDB"},{"type":"DB","count":2,"basis":"total","under":"SMDB"}]}}`
3. **[goto]** open esmdb-05 load scheudle
   - Expected: `{"v":1,"type":"goto","words":[],"panel":"ESMDB-05","view":"schedule"}`
   - Got: `{"v":1,"type":"goto","words":["load","scheudle"],"panel":"ESMDB-05"}`
4. **[setup.boards]** please add one EMDB supplying two ESMDBs with four EDBs under each ESMDB
   - Expected: `{"v":1,"type":"setup","command":{"kind":"boards","groups":[{"type":"EMDB","count":1,"basis":"total"},{"type":"ESMDB","count":2,"basis":"total","under":"EMDB"},{"type":"EDB","count":4,"basis":"parent","under":"ESMDB"}]}}`
   - Got: `{"v":1,"type":"setup","command":{"kind":"boards","groups":[{"type":"EMDB","count":1,"basis":"total"},{"type":"ESMDB","count":2,"basis":"total","under":"EMDB"},{"type":"EDB","count":4,"basis":"total","under":"ESMDB"}]}}`
5. **[goto]** swich to cad plan for MDB-04
   - Expected: `{"v":1,"type":"goto","words":[],"panel":"MDB-04","view":"cad"}`
   - Got: `{"v":1,"type":"goto","words":["cad"],"panel":"MDB-04","view":"cad"}`
6. **[setup.boards]** 1 emdb feading 2 esmdbs each feading 3 edbs
   - Expected: `{"v":1,"type":"setup","command":{"kind":"boards","groups":[{"type":"EMDB","count":1,"basis":"total"},{"type":"ESMDB","count":2,"basis":"total","under":"EMDB"},{"type":"EDB","count":3,"basis":"parent","under":"ESMDB"}]}}`
   - Got: `{"v":1,"type":"setup","command":{"kind":"boards","groups":[{"type":"EMDB","count":1,"basis":"total"},{"type":"ESMDB","count":2,"basis":"total","under":"EMDB"},{"type":"EDB","count":3,"basis":"total","under":"ESMDB"}]}}`
7. **[goto]** Switch to Wing Falcon load schedule
   - Expected: `{"v":1,"type":"goto","words":["wing","falcon"],"view":"schedule"}`
   - Got: `{"v":1,"type":"refused","reason":"not-supported","message":"That action is not supported."}`
8. **[setup.boards]** please add 1 DB per floor across the building
   - Expected: `{"v":1,"type":"setup","command":{"kind":"boards","groups":[{"type":"DB","count":1,"basis":"floor"}]}}`
   - Got: `{"v":1,"type":"setup","command":{"kind":"boards","groups":[{"type":"DB","count":1,"basis":"floor","floors":{"from":"B1","to":"RF"}}]}}`
9. **[goto]** Pull up the CAD plan of Villa Saffron
   - Expected: `{"v":1,"type":"goto","words":["villa","saffron"],"view":"cad"}`
   - Got: `{"v":1,"type":"refused","reason":"not-supported","message":"That action is not supported."}`
10. **[setup.boards]** Add 3 emergency sub-main distribution boards and 1 emergency main distribution board
   - Expected: `{"v":1,"type":"setup","command":{"kind":"boards","groups":[{"type":"ESMDB","count":3,"basis":"total"},{"type":"EMDB","count":1,"basis":"total"}]}}`
   - Got: `{"v":1,"type":"setup","command":{"kind":"boards","groups":[{"type":"ESMDB","count":3,"basis":"total"},{"type":"EMDB","count":1,"basis":"total","under":"ESMDB"}]}}`
11. **[goto]** shw flor plan for Briarwood Concourse
   - Expected: `{"v":1,"type":"goto","words":["briarwood","concourse"],"view":"cad"}`
   - Got: `{"v":1,"type":"goto","words":["briarwood","concourse"]}`
12. **[setup.boards]** mk 2 emccs + 3 esmdbs pls
   - Expected: `{"v":1,"type":"setup","command":{"kind":"boards","groups":[{"type":"EMCC","count":2,"basis":"total"},{"type":"ESMDB","count":3,"basis":"total"}]}}`
   - Got: `{"v":1,"type":"setup","command":{"kind":"boards","groups":[{"type":"EMCC","count":2,"basis":"total"},{"type":"ESMDB","count":3,"basis":"total","under":"EMCC"}]}}`
13. **[goto]** Switch to the CAD layout of Podium MDB Arcade
   - Expected: `{"v":1,"type":"goto","words":["podium","mdb","arcade"],"view":"cad"}`
   - Got: `{"v":1,"type":"refused","reason":"not-supported","message":"That action is not supported."}`
14. **[setup.boards]** add 3 edbs uder esmdb-02
   - Expected: `{"v":1,"type":"setup","command":{"kind":"boards","groups":[{"type":"EDB","count":3,"basis":"total","under":"ESMDB-02"}]}}`
   - Got: `{"v":1,"type":"setup","command":{"kind":"boards","groups":[{"type":"EDB","count":3,"basis":"parent","under":"ESMDB-02"}]}}`
15. **[goto]** take me to the sngle line diagrame of Tower EMCC Loft
   - Expected: `{"v":1,"type":"goto","words":["tower","emcc","loft"],"view":"sld"}`
   - Got: `{"v":1,"type":"goto","words":["sngle","line","diagrame","tower","emcc","loft"]}`
