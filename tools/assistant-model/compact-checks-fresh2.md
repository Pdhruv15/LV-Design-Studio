# Offline Command Model Fine-Tuned Report

**Result: FAIL** (pass mark: overall >= 95%, every class >= 90%, refusals 100%).

The fine-tuned model missed the pass mark; inspect failures for the next round.

Code checks (`checks.py`: `guard` + `tidy`): **on**.

## Summary

| Metric | Result |
|---|---|
| Code checks (`checks.py`) | on |
| Overall exact match | 191 / 225 (85%) |
| Loose / hand-checked lines (`review.md`) | 0 / 0 (0%) |
| Clear / rule-matched lines | 191 / 225 (85%) |
| Must-refuse: exact reason | 14 / 15 (93%) |
| Must-refuse: refused at all | 14 / 15 (93%) |
| Invalid JSON replies | 2 |
| Wrong-but-valid commands | 24 |
| Speed (average / 95th percentile) | 0.28 s / 0.43 s per sentence |

## Worst Three Classes

- **setup.boards**: 40% (6 / 15)
- **setup.rename.one**: 53% (8 / 15)
- **goto**: 67% (10 / 15)

## Score by Class

| Class | Exact / Total | Score |
|---|---|---|
| setup.projectDetails | 15 / 15 | 100% |
| setup.building | 15 / 15 | 100% |
| setup.boards | 6 / 15 | 40% |
| setup.jobFolder | 14 / 15 | 93% |
| setup.rename.byLevel | 14 / 15 | 93% |
| setup.rename.number | 13 / 15 | 87% |
| setup.rename.one | 8 / 15 | 53% |
| goto | 10 / 15 | 67% |
| question.list_panels | 14 / 15 | 93% |
| question.get_panel | 15 / 15 | 100% |
| question.circuit_results | 14 / 15 | 93% |
| question.project_summary | 13 / 15 | 87% |
| question.run_checks | 14 / 15 | 93% |
| question.list_changes | 12 / 15 | 80% |
| refused | 14 / 15 | 93% |

## Example Failures

1. **[setup.boards]** 1 MDB feeding 5 SMDBs each feeding 2 DBs
   - Expected: `{"v":1,"type":"setup","command":{"kind":"boards","groups":[{"type":"MDB","count":1,"basis":"total"},{"type":"SMDB","count":5,"basis":"total","under":"MDB"},{"type":"DB","count":2,"basis":"parent","under":"SMDB"}]}}`
   - Got: `{"v":1,"type":"setup","command":{"kind":"boards","groups":[{"type":"MDB","count":1,"basis":"total"},{"type":"SMDB","count":5,"basis":"total","under":"MDB"},{"type":"DB","count":2,"basis":"total","under":"SMDB"}]}}`
2. **[setup.jobFolder]** use Cold Chain job fldr pls
   - Expected: `{"v":1,"type":"setup","command":{"kind":"jobFolder","template":"Cold Chain"}}`
   - Got: `{"v":1,"type":"refused","reason":"not-supported","message":"That action is not supported."}`
3. **[setup.rename.byLevel]** Rename emergency panels in Block Amber by level
   - Expected: `{"v":1,"type":"setup","command":{"kind":"rename","mode":"byLevel","types":["EMDB","ESMDB","EDB"],"building":"Block Amber"}}`
   - Got: `{"v":1,"type":"setup","command":{"kind":"rename","mode":"byLevel","building":"Block Amber"}}`
4. **[setup.rename.number]** renmbr smdbs strt 4
   - Expected: `{"v":1,"type":"setup","command":{"kind":"rename","mode":"number","type":"SMDB","start":4}}`
   - Got: `{"v":1,"type":"setup","command":{"kind":"rename","mode":"one","from":"SMDB","to":"ST4"}}`
5. **[setup.rename.one]** Rename DB-12 to DB-LAUNDRY
   - Expected: `{"v":1,"type":"setup","command":{"kind":"rename","mode":"one","from":"DB-12","to":"DB-LAUNDRY"}}`
   - Got: `{"v":1,"type":"refused","reason":"not-supported","message":"That action is not supported."}`
6. **[goto]** Jump to the floor plan for Wing Cobalt
   - Expected: `{"v":1,"type":"goto","words":["wing","cobalt"],"view":"cad"}`
   - Got: `{"v":1,"type":"goto","words":["Wing Cobalt"],"view":"cad"}`
7. **[question.list_panels]** wht fds db-16?
   - Expected: `{"v":1,"type":"question","question":{"tool":"list_panels","feeds":"DB-16"}}`
   - Got: `{"v":1,"type":"question","question":{"tool":"get_panel","panel":"DB-16"}}`
8. **[question.circuit_results]** ckts ovr vd lmt in smdb-09
   - Expected: `{"v":1,"type":"question","question":{"tool":"circuit_results","filter":{"field":"vdPct","op":">","overLimit":true},"panel":"SMDB-09"}}`
   - Got: `{"v":1,"type":"question","question":{"tool":"circuit_results","panel":"SMDB-09"}}`
9. **[question.project_summary]** whts tot conncted ld?
   - Expected: `{"v":1,"type":"question","question":{"tool":"project_summary"}}`
   - Got: `{"v":1,"type":"question","question":{"tool":"get_panel","panel":"connected"}}`
10. **[question.run_checks]** rn complnce chks
   - Expected: `{"v":1,"type":"question","question":{"tool":"run_checks"}}`
   - Got: `{"v":1,"type":"question","question":{"tool":"run_checks","failing":false}}`
11. **[question.list_changes]** wht chngd tdy?
   - Expected: `{"v":1,"type":"question","question":{"tool":"list_changes","since":"today"}}`
   - Got: `invalid JSON ("Refused: not-supported")`
12. **[refused]** Rename SMDB-08 to SMDB-EAST-PODIUM-MECHANICAL-PLANT-DISTRIBUTION-01
   - Expected: `{"v":1,"type":"refused","reason":"not-supported","message":"Panel names can be at most 40 characters."}`
   - Got: `{"v":1,"type":"setup","command":{"kind":"rename","mode":"one","from":"SMDB-08","to":"SMDB-EAST-PODIUM-MECHANICAL-PLANT-DISTRIBUTION-01"}}`
13. **[setup.boards]** 1 EMDB feeding 3 ESMDBs and 2 EMCCs
   - Expected: `{"v":1,"type":"setup","command":{"kind":"boards","groups":[{"type":"EMDB","count":1,"basis":"total"},{"type":"ESMDB","count":3,"basis":"total","under":"EMDB"},{"type":"EMCC","count":2,"basis":"total"}]}}`
   - Got: `{"v":1,"type":"setup","command":{"kind":"boards","groups":[{"type":"EMDB","count":1,"basis":"total"},{"type":"ESMDB","count":3,"basis":"total","under":"EMDB"},{"type":"EMCC","count":2,"basis":"total","under":"EMDB"}]}}`
14. **[setup.rename.number]** numbr edbs frm 6
   - Expected: `{"v":1,"type":"setup","command":{"kind":"rename","mode":"number","type":"EDB","start":6}}`
   - Got: `{"v":1,"type":"question","question":{"tool":"list_panels","level":"6F","boardType":"EDB"}}`
15. **[setup.rename.one]** Rename SMDB-06 as SMDB-CHILLER
   - Expected: `{"v":1,"type":"setup","command":{"kind":"rename","mode":"one","from":"SMDB-06","to":"SMDB-CHILLER"}}`
   - Got: `{"v":1,"type":"refused","reason":"not-supported","message":"That action is not supported."}`
