# Offline Command Model Fine-Tuned Report

**Result: FAIL** (pass mark: overall >= 95%, every class >= 90%, refusals 100%).

The fine-tuned model missed the pass mark; inspect failures for the next round.

Rules first (`readCommand` cache): **on** (model answered 82 / 119 sentences).

Code checks (`checks.py`: `guard` + `tidy`): **on**.

## Summary

| Metric | Result |
|---|---|
| Rules first | on (model answered 82 / 119) |
| Code checks (`checks.py`) | on |
| Overall exact match | 65 / 119 (55%) |
| Loose / hand-checked lines (`review.md`) | 0 / 0 (0%) |
| Clear / rule-matched lines | 65 / 119 (55%) |
| Must-refuse: exact reason | 0 / 0 (0%) |
| Must-refuse: refused at all | 0 / 0 (0%) |
| Invalid JSON replies | 0 |
| Wrong-but-valid commands | 48 |
| Speed (average / 95th percentile) | 0.31 s / 0.61 s per sentence |

## Worst Three Classes

- **goto**: 38% (15 / 40)
- **setup.building**: 62% (25 / 40)
- **setup.boards**: 64% (25 / 39)

## Score by Class

| Class | Exact / Total | Score |
|---|---|---|
| setup.projectDetails | 0 / 0 | 0% |
| setup.building | 25 / 40 | 62% |
| setup.boards | 25 / 39 | 64% |
| setup.jobFolder | 0 / 0 | 0% |
| setup.rename.byLevel | 0 / 0 | 0% |
| setup.rename.number | 0 / 0 | 0% |
| setup.rename.one | 0 / 0 | 0% |
| goto | 15 / 40 | 38% |
| question.list_panels | 0 / 0 | 0% |
| question.get_panel | 0 / 0 | 0% |
| question.circuit_results | 0 / 0 | 0% |
| question.project_summary | 0 / 0 | 0% |
| question.run_checks | 0 / 0 | 0% |
| question.list_changes | 0 / 0 | 0% |
| refused | 0 / 0 | 0% |

## Example Failures

1. **[setup.building]** New Podium Driftwood: B4, B3, B2, B1, GF, 1F, 2F, 3F and RF
   - Expected: `{"v":1,"type":"setup","command":{"kind":"building","name":"Podium Driftwood","levels":["B4","B3","B2","B1","GF","1F","2F","3F","RF"]}}`
   - Got: `{"v":1,"type":"setup","command":{"kind":"building","name":"Podium Driftwood","levels":["B3","B2","B1","GF","1F","2F","3F","RF"]}}`
2. **[setup.boards]** Create 2 MDBs each feeding 3 SMDBs and each SMDB feeding 2 DBs
   - Expected: `{"v":1,"type":"setup","command":{"kind":"boards","groups":[{"type":"MDB","count":2,"basis":"total"},{"type":"SMDB","count":3,"basis":"parent","under":"MDB"},{"type":"DB","count":2,"basis":"parent","under":"SMDB"}]}}`
   - Got: `{"v":1,"type":"setup","command":{"kind":"boards","groups":[{"type":"MDB","count":2,"basis":"total"},{"type":"SMDB","count":3,"basis":"total","under":"MDB"},{"type":"DB","count":2,"basis":"total","under":"SMDB"}]}}`
3. **[goto]** Pull up EDB-09 schedule
   - Expected: `{"v":1,"type":"goto","words":[],"panel":"EDB-09","view":"schedule"}`
   - Got: `{"v":1,"type":"goto","words":["pull","up"],"panel":"EDB-09","view":"schedule"}`
4. **[setup.building]** Create Tower Garnet: B2 to B1, GF, P1, P2, 1F to 6F and RF
   - Expected: `{"v":1,"type":"setup","command":{"kind":"building","name":"Tower Garnet","levels":["B2","B1","GF","P1","P2","1F","2F","3F","4F","5F","6F","RF"]}}`
   - Got: `{"v":1,"type":"setup","command":{"kind":"building","name":"Tower Garnet","levels":["B2","B1","GF","1F","2F","3F","4F","5F","6F","RF"]}}`
5. **[setup.boards]** please add one EMDB supplying two ESMDBs with four EDBs under each ESMDB
   - Expected: `{"v":1,"type":"setup","command":{"kind":"boards","groups":[{"type":"EMDB","count":1,"basis":"total"},{"type":"ESMDB","count":2,"basis":"total","under":"EMDB"},{"type":"EDB","count":4,"basis":"parent","under":"ESMDB"}]}}`
   - Got: `{"v":1,"type":"setup","command":{"kind":"boards","groups":[{"type":"EMDB","count":1,"basis":"total"},{"type":"ESMDB","count":2,"basis":"total","under":"EMDB"},{"type":"EDB","count":4,"basis":"total","under":"ESMDB"}]}}`
6. **[goto]** Switch to MCC-03 load schedule please
   - Expected: `{"v":1,"type":"goto","words":[],"panel":"MCC-03","view":"schedule"}`
   - Got: `{"v":1,"type":"goto","words":["switch"],"panel":"MCC-03","view":"schedule"}`
7. **[setup.building]** Set up Block Basalt levels: LG, GF, M, podium, 1F to 4F, RF
   - Expected: `{"v":1,"type":"setup","command":{"kind":"building","name":"Block Basalt","levels":["LG","GF","M","P","1F","2F","3F","4F","RF"]}}`
   - Got: `{"v":1,"type":"setup","command":{"kind":"building","name":"Block Basalt","levels":["LG","GF","M","1F","2F","3F","4F","RF"]}}`
8. **[setup.boards]** 1 emdb feading 2 esmdbs each feading 3 edbs
   - Expected: `{"v":1,"type":"setup","command":{"kind":"boards","groups":[{"type":"EMDB","count":1,"basis":"total"},{"type":"ESMDB","count":2,"basis":"total","under":"EMDB"},{"type":"EDB","count":3,"basis":"parent","under":"ESMDB"}]}}`
   - Got: `{"v":1,"type":"setup","command":{"kind":"boards","groups":[{"type":"EMDB","count":1,"basis":"total"},{"type":"ESMDB","count":2,"basis":"total","under":"EMDB"},{"type":"EDB","count":3,"basis":"total","under":"ESMDB"}]}}`
9. **[goto]** open esmdb-05 load scheudle
   - Expected: `{"v":1,"type":"goto","words":[],"panel":"ESMDB-05","view":"schedule"}`
   - Got: `{"v":1,"type":"goto","words":["load","scheudle"],"panel":"ESMDB-05"}`
10. **[setup.building]** I need Tower Pelican set up with B4 to B1, ground, mezzanine, 1F to 8F and URF
   - Expected: `{"v":1,"type":"setup","command":{"kind":"building","name":"Tower Pelican","levels":["B4","B3","B2","B1","GF","M","1F","2F","3F","4F","5F","6F","7F","8F","URF"]}}`
   - Got: `{"v":1,"type":"setup","command":{"kind":"building","name":"Tower Pelican set up","levels":["B3","B2","B1","GF","M","1F","2F","3F","4F","5F","6F","7F","8F","URF"]}}`
11. **[setup.boards]** Could you set up 1 MDB feeding 5 SMDBs each with 2 final distribution boards?
   - Expected: `{"v":1,"type":"setup","command":{"kind":"boards","groups":[{"type":"MDB","count":1,"basis":"total"},{"type":"SMDB","count":5,"basis":"total","under":"MDB"},{"type":"DB","count":2,"basis":"parent","under":"SMDB"}]}}`
   - Got: `{"v":1,"type":"setup","command":{"kind":"boards","groups":[{"type":"MDB","count":1,"basis":"total"},{"type":"SMDB","count":5,"basis":"parent","under":"MDB"},{"type":"DB","count":2,"basis":"parent","under":"SMDB"}]}}`
12. **[goto]** Show me the panel schedule for EMDB-02
   - Expected: `{"v":1,"type":"goto","words":[],"panel":"EMDB-02","view":"schedule"}`
   - Got: `{"v":1,"type":"goto","words":["panel"],"panel":"EMDB-02","view":"schedule"}`
13. **[setup.building]** Podium Bramble flors: B1, GF, mezanine, 1F, 2F, 3F, RF
   - Expected: `{"v":1,"type":"setup","command":{"kind":"building","name":"Podium Bramble","levels":["B1","GF","M","1F","2F","3F","RF"]}}`
   - Got: `{"v":1,"type":"setup","command":{"kind":"building","name":"Podium Bramble flors","levels":["B1","GF","M","1F","2F","3F","RF"]}}`
14. **[setup.boards]** please add 1 DB per floor across the building
   - Expected: `{"v":1,"type":"setup","command":{"kind":"boards","groups":[{"type":"DB","count":1,"basis":"floor"}]}}`
   - Got: `{"v":1,"type":"setup","command":{"kind":"boards","groups":[{"type":"DB","count":1,"basis":"floor","floors":{"from":"B1","to":"RF"}}]}}`
15. **[goto]** can u pull up DB-33's schedule
   - Expected: `{"v":1,"type":"goto","words":[],"panel":"DB-33","view":"schedule"}`
   - Got: `{"v":1,"type":"goto","words":["can","u","pull","up","s"],"panel":"DB-33","view":"schedule"}`
