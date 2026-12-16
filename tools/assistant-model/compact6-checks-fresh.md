# Offline Command Model Fine-Tuned Report

**Result: FAIL** (pass mark: overall >= 95%, every class >= 90%, refusals 100%).

The fine-tuned model missed the pass mark; inspect failures for the next round.

Code checks (`checks.py`: `guard` + `tidy`): **on**.

## Summary

| Metric | Result |
|---|---|
| Code checks (`checks.py`) | on |
| Overall exact match | 218 / 225 (97%) |
| Loose / hand-checked lines (`review.md`) | 0 / 0 (0%) |
| Clear / rule-matched lines | 218 / 225 (97%) |
| Must-refuse: exact reason | 15 / 15 (100%) |
| Must-refuse: refused at all | 15 / 15 (100%) |
| Invalid JSON replies | 0 |
| Wrong-but-valid commands | 6 |
| Speed (average / 95th percentile) | 0.36 s / 0.56 s per sentence |

## Worst Three Classes

- **setup.rename.one**: 80% (12 / 15)
- **setup.boards**: 87% (13 / 15)
- **setup.building**: 87% (13 / 15)

## Score by Class

| Class | Exact / Total | Score |
|---|---|---|
| setup.projectDetails | 15 / 15 | 100% |
| setup.building | 13 / 15 | 87% |
| setup.boards | 13 / 15 | 87% |
| setup.jobFolder | 15 / 15 | 100% |
| setup.rename.byLevel | 15 / 15 | 100% |
| setup.rename.number | 15 / 15 | 100% |
| setup.rename.one | 12 / 15 | 80% |
| goto | 15 / 15 | 100% |
| question.list_panels | 15 / 15 | 100% |
| question.get_panel | 15 / 15 | 100% |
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
3. **[setup.rename.one]** Rename db 14 to DB-OFFICE-14
   - Expected: `{"v":1,"type":"setup","command":{"kind":"rename","mode":"one","from":"DB-14","to":"DB-OFFICE-14"}}`
   - Got: `{"v":1,"type":"setup","command":{"kind":"rename","mode":"one","from":"DB-14","to":"DB-OFOFFICE-14"}}`
4. **[setup.building]** craete Villa Horizon w/ grnd, mezz & 1F-2F
   - Expected: `{"v":1,"type":"setup","command":{"kind":"building","name":"Villa Horizon","levels":["GF","M","1F","2F"]}}`
   - Got: `{"v":1,"type":"setup","command":{"kind":"building","name":"Villa Horizon w/ grnd","levels":["M","1F","2F"]}}`
5. **[setup.boards]** Add 1 MDB feeding 2 SMDBs and 2 MCCs
   - Expected: `{"v":1,"type":"setup","command":{"kind":"boards","groups":[{"type":"MDB","count":1,"basis":"total"},{"type":"SMDB","count":2,"basis":"total","under":"MDB"},{"type":"MCC","count":2,"basis":"total"}]}}`
   - Got: `{"v":1,"type":"setup","command":{"kind":"boards","groups":[{"type":"MDB","count":1,"basis":"total"},{"type":"SMDB","count":2,"basis":"total","under":"MDB"},{"type":"MCC","count":2,"basis":"total","under":"SMDB"}]}}`
6. **[setup.rename.one]** renmae DB-06 to DB-PUMP pls
   - Expected: `{"v":1,"type":"setup","command":{"kind":"rename","mode":"one","from":"DB-06","to":"DB-PUMP"}}`
   - Got: `{"v":1,"type":"setup","command":{"kind":"rename","mode":"one","from":"DB-06","to":"DB-PUMP PLS"}}`
7. **[setup.rename.one]** cal MCC-03 MCC-COOLING pls
   - Expected: `{"v":1,"type":"setup","command":{"kind":"rename","mode":"one","from":"MCC-03","to":"MCC-COOLING"}}`
   - Got: `{"v":1,"type":"refused","reason":"edit","message":"Delete and move are not supported here."}`
