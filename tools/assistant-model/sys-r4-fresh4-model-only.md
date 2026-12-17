# Offline Command Model Fine-Tuned Report

**Result: FAIL** (pass mark: overall >= 95%, every class >= 90%, refusals 100%).

The fine-tuned model missed the pass mark; inspect failures for the next round.

## Summary

| Metric | Result |
|---|---|
| Overall exact match | 75 / 119 (63%) |
| Loose / hand-checked lines (`review.md`) | 0 / 0 (0%) |
| Clear / rule-matched lines | 75 / 119 (63%) |
| Must-refuse: exact reason | 0 / 0 (0%) |
| Must-refuse: refused at all | 0 / 0 (0%) |
| Invalid JSON replies | 0 |
| Wrong-but-valid commands | 37 |
| Speed (average / 95th percentile) | 0.45 s / 0.65 s per sentence |

## Worst Three Classes

- **goto**: 48% (19 / 40)
- **setup.boards**: 59% (23 / 39)
- **setup.building**: 82% (33 / 40)

## Score by Class

| Class | Exact / Total | Score |
|---|---|---|
| setup.projectDetails | 0 / 0 | 0% |
| setup.building | 33 / 40 | 82% |
| setup.boards | 23 / 39 | 59% |
| setup.jobFolder | 0 / 0 | 0% |
| setup.rename.byLevel | 0 / 0 | 0% |
| setup.rename.number | 0 / 0 | 0% |
| setup.rename.one | 0 / 0 | 0% |
| goto | 19 / 40 | 48% |
| question.list_panels | 0 / 0 | 0% |
| question.get_panel | 0 / 0 | 0% |
| question.circuit_results | 0 / 0 | 0% |
| question.project_summary | 0 / 0 | 0% |
| question.run_checks | 0 / 0 | 0% |
| question.list_changes | 0 / 0 | 0% |
| refused | 0 / 0 | 0% |

## Example Failures

1. **[setup.building]** Create Tower Garnet: B2 to B1, GF, P1, P2, 1F to 6F and RF
   - Expected: `{"v":1,"type":"setup","command":{"kind":"building","name":"Tower Garnet","levels":["B2","B1","GF","P1","P2","1F","2F","3F","4F","5F","6F","RF"]}}`
   - Got: `{"v":1,"type":"setup","command":{"kind":"building","name":"Tower Garnet","levels":["B2","B1","GF","1F","2F","3F","4F","5F","6F","RF"]}}`
2. **[setup.boards]** 1 EMDB feeding 3 ESMDBs each feeding 3 EDBs
   - Expected: `{"v":1,"type":"setup","command":{"kind":"boards","groups":[{"type":"EMDB","count":1,"basis":"total"},{"type":"ESMDB","count":3,"basis":"total","under":"EMDB"},{"type":"EDB","count":3,"basis":"parent","under":"ESMDB"}]}}`
   - Got: `{"v":1,"type":"setup","command":{"kind":"boards","groups":[{"type":"EMDB","count":1,"basis":"total"},{"type":"ESMDB","count":3,"basis":"total","under":"EMDB"},{"type":"EDB","count":3,"basis":"total","under":"ESMDB"}]}}`
3. **[goto]** swich to cad plan for MDB-04
   - Expected: `{"v":1,"type":"goto","words":[],"panel":"MDB-04","view":"cad"}`
   - Got: `{"v":1,"type":"refused","reason":"not-supported","message":"That action is not supported."}`
4. **[setup.building]** Set up Block Basalt levels: LG, GF, M, podium, 1F to 4F, RF
   - Expected: `{"v":1,"type":"setup","command":{"kind":"building","name":"Block Basalt","levels":["LG","GF","M","P","1F","2F","3F","4F","RF"]}}`
   - Got: `{"v":1,"type":"setup","command":{"kind":"building","name":"Block Basalt","levels":["LG","GF","M","1F","2F","3F","4F","RF"]}}`
5. **[setup.boards]** Create 2 MDBs each feeding 3 SMDBs and each SMDB feeding 2 DBs
   - Expected: `{"v":1,"type":"setup","command":{"kind":"boards","groups":[{"type":"MDB","count":2,"basis":"total"},{"type":"SMDB","count":3,"basis":"parent","under":"MDB"},{"type":"DB","count":2,"basis":"parent","under":"SMDB"}]}}`
   - Got: `{"v":1,"type":"setup","command":{"kind":"boards","groups":[{"type":"MDB","count":2,"basis":"total"},{"type":"SMDB","count":3,"basis":"total","under":"MDB"},{"type":"DB","count":2,"basis":"total","under":"SMDB"}]}}`
6. **[goto]** Please take me to the floor plan for Tower Kestrel
   - Expected: `{"v":1,"type":"goto","words":["tower","kestrel"],"view":"cad"}`
   - Got: `{"v":1,"type":"goto","words":[],"panel":"Tower Kestrel","view":"cad"}`
7. **[setup.building]** ad Block Cedar w/ b2 b1 gf 1f-5f rf
   - Expected: `{"v":1,"type":"setup","command":{"kind":"building","name":"Block Cedar","levels":["B2","B1","GF","1F","2F","3F","4F","5F","RF"]}}`
   - Got: `{"v":1,"type":"setup","command":{"kind":"building","name":"Block Block Cedar","levels":["B2","B1","GF","1F","2F","3F","4F","5F","RF"]}}`
8. **[setup.boards]** please add one EMDB supplying two ESMDBs with four EDBs under each ESMDB
   - Expected: `{"v":1,"type":"setup","command":{"kind":"boards","groups":[{"type":"EMDB","count":1,"basis":"total"},{"type":"ESMDB","count":2,"basis":"total","under":"EMDB"},{"type":"EDB","count":4,"basis":"parent","under":"ESMDB"}]}}`
   - Got: `{"v":1,"type":"setup","command":{"kind":"boards","groups":[{"type":"EMDB","count":1,"basis":"total"},{"type":"ESMDB","count":2,"basis":"total","under":"EMDB"},{"type":"EDB","count":4,"basis":"total","under":"ESMDB"}]}}`
9. **[goto]** Show me the single line diagram for Block Quartz
   - Expected: `{"v":1,"type":"goto","words":["block","quartz"],"view":"sld"}`
   - Got: `{"v":1,"type":"goto","words":[],"panel":"Block Quartz","view":"sld"}`
10. **[setup.building]** I need a building called Sunburst Atrium with B1, GF, podium, 1F to 5F and roof
   - Expected: `{"v":1,"type":"setup","command":{"kind":"building","name":"Sunburst Atrium","levels":["B1","GF","P","1F","2F","3F","4F","5F","RF"]}}`
   - Got: `{"v":1,"type":"setup","command":{"kind":"building","name":"Building Sunburst Atrium","levels":["B1","GF","1F","2F","3F","4F","5F","RF"]}}`
11. **[setup.boards]** 1 emdb feading 2 esmdbs each feading 3 edbs
   - Expected: `{"v":1,"type":"setup","command":{"kind":"boards","groups":[{"type":"EMDB","count":1,"basis":"total"},{"type":"ESMDB","count":2,"basis":"total","under":"EMDB"},{"type":"EDB","count":3,"basis":"parent","under":"ESMDB"}]}}`
   - Got: `{"v":1,"type":"setup","command":{"kind":"boards","groups":[{"type":"EMDB","count":1,"basis":"total"},{"type":"ESMDB","count":2,"basis":"total","under":"EMDB"},{"type":"EDB","count":3,"basis":"total","under":"ESMDB"}]}}`
12. **[goto]** Switch to Wing Falcon load schedule
   - Expected: `{"v":1,"type":"goto","words":["wing","falcon"],"view":"schedule"}`
   - Got: `{"v":1,"type":"refused","reason":"not-supported","message":"That action is not supported."}`
13. **[setup.building]** Can you put in Tower Cobalt from B3 up to B1, then GF, P1, 1F to 9F, RF and URF?
   - Expected: `{"v":1,"type":"setup","command":{"kind":"building","name":"Tower Cobalt","levels":["B3","B2","B1","GF","P1","1F","2F","3F","4F","5F","6F","7F","8F","9F","RF","URF"]}}`
   - Got: `{"v":1,"type":"setup","command":{"kind":"building","name":"Tower Cobalt","levels":["B3","B2","B1","GF","1F","2F","3F","4F","5F","6F","7F","8F","9F","RF","URF"]}}`
14. **[setup.boards]** Could you set up 1 MDB feeding 5 SMDBs each with 2 final distribution boards?
   - Expected: `{"v":1,"type":"setup","command":{"kind":"boards","groups":[{"type":"MDB","count":1,"basis":"total"},{"type":"SMDB","count":5,"basis":"total","under":"MDB"},{"type":"DB","count":2,"basis":"parent","under":"SMDB"}]}}`
   - Got: `{"v":1,"type":"setup","command":{"kind":"boards","groups":[{"type":"MDB","count":1,"basis":"total"},{"type":"SMDB","count":5,"basis":"parent","under":"MDB"},{"type":"DB","count":2,"basis":"parent","under":"SMDB"}]}}`
15. **[goto]** Pull up the CAD plan of Villa Saffron
   - Expected: `{"v":1,"type":"goto","words":["villa","saffron"],"view":"cad"}`
   - Got: `{"v":1,"type":"refused","reason":"not-supported","message":"That action is not supported."}`
