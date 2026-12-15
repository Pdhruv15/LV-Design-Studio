# Offline Command Model Fine-Tuned Report

**Result: FAIL** (pass mark: overall >= 95%, every class >= 90%, refusals 100%).

The fine-tuned model missed the pass mark; inspect failures for the next round.

Code checks (`checks.py`: `guard` + `tidy`): **on**.

## Summary

| Metric | Result |
|---|---|
| Code checks (`checks.py`) | on |
| Overall exact match | 215 / 225 (96%) |
| Loose / hand-checked lines (`review.md`) | 0 / 0 (0%) |
| Clear / rule-matched lines | 215 / 225 (96%) |
| Must-refuse: exact reason | 15 / 15 (100%) |
| Must-refuse: refused at all | 15 / 15 (100%) |
| Invalid JSON replies | 0 |
| Wrong-but-valid commands | 9 |
| Speed (average / 95th percentile) | 0.36 s / 0.55 s per sentence |

## Worst Three Classes

- **question.get_panel**: 87% (13 / 15)
- **setup.boards**: 87% (13 / 15)
- **setup.building**: 87% (13 / 15)

## Score by Class

| Class | Exact / Total | Score |
|---|---|---|
| setup.projectDetails | 15 / 15 | 100% |
| setup.building | 13 / 15 | 87% |
| setup.boards | 13 / 15 | 87% |
| setup.jobFolder | 15 / 15 | 100% |
| setup.rename.byLevel | 14 / 15 | 93% |
| setup.rename.number | 15 / 15 | 100% |
| setup.rename.one | 14 / 15 | 93% |
| goto | 14 / 15 | 93% |
| question.list_panels | 14 / 15 | 93% |
| question.get_panel | 13 / 15 | 87% |
| question.circuit_results | 15 / 15 | 100% |
| question.project_summary | 15 / 15 | 100% |
| question.run_checks | 15 / 15 | 100% |
| question.list_changes | 15 / 15 | 100% |
| refused | 15 / 15 | 100% |

## Example Failures

1. **[setup.building]** ad Tower West w/ B1, grnd, 1F to 5F & rof
   - Expected: `{"v":1,"type":"setup","command":{"kind":"building","name":"Tower West","levels":["B1","GF","1F","2F","3F","4F","5F","RF"]}}`
   - Got: `{"v":1,"type":"setup","command":{"kind":"building","name":"Tower West w/","levels":["B1","GF","1F","2F","3F","4F","5F","RF"]}}`
2. **[setup.boards]** 1 EMDB feeding 2 ESMDBs and 1 EMCC
   - Expected: `{"v":1,"type":"setup","command":{"kind":"boards","groups":[{"type":"EMDB","count":1,"basis":"total"},{"type":"ESMDB","count":2,"basis":"total","under":"EMDB"},{"type":"EMCC","count":1,"basis":"total"}]}}`
   - Got: `{"v":1,"type":"setup","command":{"kind":"boards","groups":[{"type":"EMDB","count":1,"basis":"total"},{"type":"ESMDB","count":2,"basis":"total","under":"EMDB"},{"type":"EMCC","count":1,"basis":"total","under":"EMDB"}]}}`
3. **[setup.rename.byLevel]** Name the EDBs on B1 by floor
   - Expected: `{"v":1,"type":"setup","command":{"kind":"rename","mode":"byLevel","types":["EDB"],"level":"B1"}}`
   - Got: `{"v":1,"type":"setup","command":{"kind":"rename","mode":"byLevel","types":["EDB"],"building":"B1"}}`
4. **[setup.rename.one]** cal MCC-03 MCC-COOLING pls
   - Expected: `{"v":1,"type":"setup","command":{"kind":"rename","mode":"one","from":"MCC-03","to":"MCC-COOLING"}}`
   - Got: `{"v":1,"type":"refused","reason":"engineering-value","message":"I don't choose ratings, cable sizes, breakers or loads. Enter them on the board or circuit."}`
5. **[goto]** Open floor plan basement
   - Expected: `{"v":1,"type":"goto","words":["basement"],"view":"cad"}`
   - Got: `{"v":1,"type":"goto","words":[],"view":"cad"}`
6. **[question.list_panels]** whats feedng DB-16?
   - Expected: `{"v":1,"type":"question","question":{"tool":"list_panels","feeds":"DB-16"}}`
   - Got: `{"v":1,"type":"question","question":{"tool":"get_panel","panel":"DB-16"}}`
7. **[question.get_panel]** Circuits for EMCC-02
   - Expected: `{"v":1,"type":"question","question":{"tool":"get_panel","panel":"EMCC-02"}}`
   - Got: `{"v":1,"type":"question","question":{"tool":"circuit_results","panel":"EMCC-02"}}`
8. **[setup.building]** craete Villa Horizon w/ grnd, mezz & 1F-2F
   - Expected: `{"v":1,"type":"setup","command":{"kind":"building","name":"Villa Horizon","levels":["GF","M","1F","2F"]}}`
   - Got: `{"v":1,"type":"setup","command":{"kind":"building","name":"Villa Horizon w/ grnd","levels":["M","1F","2F"]}}`
9. **[setup.boards]** Add 1 MDB feeding 2 SMDBs and 2 MCCs
   - Expected: `{"v":1,"type":"setup","command":{"kind":"boards","groups":[{"type":"MDB","count":1,"basis":"total"},{"type":"SMDB","count":2,"basis":"total","under":"MDB"},{"type":"MCC","count":2,"basis":"total"}]}}`
   - Got: `{"v":1,"type":"setup","command":{"kind":"boards","groups":[{"type":"MDB","count":1,"basis":"total"},{"type":"SMDB","count":2,"basis":"total","under":"MDB"},{"type":"MCC","count":2,"basis":"total","under":"SMDB"}]}}`
10. **[question.get_panel]** circuts on DB-18 pls
   - Expected: `{"v":1,"type":"question","question":{"tool":"get_panel","panel":"DB-18"}}`
   - Got: `{"v":1,"type":"question","question":{"tool":"circuit_results","panel":"DB-18"}}`
