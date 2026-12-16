# Offline Command Model Fine-Tuned Report

**Result: FAIL** (pass mark: overall >= 95%, every class >= 90%, refusals 100%).

The fine-tuned adapter missed the pass mark; inspect failures for the next round.

Code checks (`checks.py`: `guard` + `tidy`): **on**.

## Summary

| Metric | Result |
|---|---|
| Code checks (`checks.py`) | on |
| Overall exact match | 202 / 225 (90%) |
| Loose / hand-checked lines (`review.md`) | 0 / 0 (0%) |
| Clear / rule-matched lines | 202 / 225 (90%) |
| Must-refuse: exact reason | 13 / 15 (87%) |
| Must-refuse: refused at all | 13 / 15 (87%) |
| Invalid JSON replies | 0 |
| Wrong-but-valid commands | 18 |
| Speed (average / 95th percentile) | 0.55 s / 0.84 s per sentence |

## Worst Three Classes

- **setup.boards**: 67% (10 / 15)
- **setup.rename.one**: 67% (10 / 15)
- **goto**: 73% (11 / 15)

## Score by Class

| Class | Exact / Total | Score |
|---|---|---|
| setup.projectDetails | 15 / 15 | 100% |
| setup.building | 15 / 15 | 100% |
| setup.boards | 10 / 15 | 67% |
| setup.jobFolder | 15 / 15 | 100% |
| setup.rename.byLevel | 15 / 15 | 100% |
| setup.rename.number | 13 / 15 | 87% |
| setup.rename.one | 10 / 15 | 67% |
| goto | 11 / 15 | 73% |
| question.list_panels | 14 / 15 | 93% |
| question.get_panel | 15 / 15 | 100% |
| question.circuit_results | 15 / 15 | 100% |
| question.project_summary | 13 / 15 | 87% |
| question.run_checks | 14 / 15 | 93% |
| question.list_changes | 14 / 15 | 93% |
| refused | 13 / 15 | 87% |

## Example Failures

1. **[setup.boards]** 1 EMDB feeding 3 ESMDBs and 2 EMCCs
   - Expected: `{"v":1,"type":"setup","command":{"kind":"boards","groups":[{"type":"EMDB","count":1,"basis":"total"},{"type":"ESMDB","count":3,"basis":"total","under":"EMDB"},{"type":"EMCC","count":2,"basis":"total"}]}}`
   - Got: `{"v":1,"type":"setup","command":{"kind":"boards","groups":[{"type":"EMDB","count":1,"basis":"total"},{"type":"ESMDB","count":3,"basis":"total","under":"EMDB"},{"type":"EMCC","count":2,"basis":"total","under":"EMDB"}]}}`
2. **[setup.rename.number]** renmbr smdbs strt 4
   - Expected: `{"v":1,"type":"setup","command":{"kind":"rename","mode":"number","type":"SMDB","start":4}}`
   - Got: `{"v":1,"type":"setup","command":{"kind":"rename","mode":"one","from":"SMDB","to":"SMDB-START-04"}}`
3. **[setup.rename.one]** Rename DB-12 to DB-LAUNDRY
   - Expected: `{"v":1,"type":"setup","command":{"kind":"rename","mode":"one","from":"DB-12","to":"DB-LAUNDRY"}}`
   - Got: `{"v":1,"type":"refused","reason":"not-supported","message":"That action is not supported."}`
4. **[goto]** Jump to the floor plan for Wing Cobalt
   - Expected: `{"v":1,"type":"goto","words":["wing","cobalt"],"view":"cad"}`
   - Got: `{"v":1,"type":"goto","words":[],"panel":"Wing Cobalt","view":"cad"}`
5. **[question.list_panels]** wht fds db-16?
   - Expected: `{"v":1,"type":"question","question":{"tool":"list_panels","feeds":"DB-16"}}`
   - Got: `{"v":1,"type":"question","question":{"tool":"get_panel","panel":"DB-16"}}`
6. **[question.project_summary]** whts tot conncted ld?
   - Expected: `{"v":1,"type":"question","question":{"tool":"project_summary"}}`
   - Got: `{"v":1,"type":"question","question":{"tool":"list_panels","level":"1F","boardType":"DB"}}`
7. **[question.run_checks]** rn complnce chks
   - Expected: `{"v":1,"type":"question","question":{"tool":"run_checks"}}`
   - Got: `{"v":1,"type":"question","question":{"tool":"run_checks","failing":false}}`
8. **[question.list_changes]** wht chngd tdy?
   - Expected: `{"v":1,"type":"question","question":{"tool":"list_changes","since":"today"}}`
   - Got: `{"v":1,"type":"question","question":{"tool":"list_changes"}}`
9. **[refused]** Rename SMDB-08 to SMDB-EAST-PODIUM-MECHANICAL-PLANT-DISTRIBUTION-01
   - Expected: `{"v":1,"type":"refused","reason":"not-supported","message":"Panel names can be at most 40 characters."}`
   - Got: `{"v":1,"type":"setup","command":{"kind":"rename","mode":"one","from":"SMDB-08","to":"SMDB-EAST-PODIUM-MECHANICAL-PLANT-DISTRIBUTION-01"}}`
10. **[setup.boards]** 2 sub-main boards per floor, 1F to 6F
   - Expected: `{"v":1,"type":"setup","command":{"kind":"boards","groups":[{"type":"SMDB","count":2,"basis":"floor","floors":{"from":"1F","to":"6F"}}]}}`
   - Got: `{"v":1,"type":"setup","command":{"kind":"boards","groups":[{"type":"SMDB","count":2,"basis":"floor","floors":{"from":"1F","to":"6F"}},{"type":"DB","count":1,"basis":"floor","under":"SMDB","floors":{"from":"1F","to":"6F"}}]}}`
11. **[setup.rename.number]** numbr edbs frm 6
   - Expected: `{"v":1,"type":"setup","command":{"kind":"rename","mode":"number","type":"EDB","start":6}}`
   - Got: `{"v":1,"type":"question","question":{"tool":"list_panels","level":"6F","boardType":"EDB"}}`
12. **[setup.rename.one]** Rename DB-09 to DB-CAFE-GF
   - Expected: `{"v":1,"type":"setup","command":{"kind":"rename","mode":"one","from":"DB-09","to":"DB-CAFE-GF"}}`
   - Got: `{"v":1,"type":"refused","reason":"not-supported","message":"That action is not supported."}`
13. **[goto]** Show project settings for this job
   - Expected: `{"v":1,"type":"goto","words":["this","job"],"view":"settings"}`
   - Got: `{"v":1,"type":"goto","words":[],"view":"settings"}`
14. **[question.project_summary]** whts our mx dmnd?
   - Expected: `{"v":1,"type":"question","question":{"tool":"project_summary"}}`
   - Got: `{"v":1,"type":"question","question":{"tool":"list_panels","feeds":"MDB"}}`
15. **[refused]** rname db-19 to db*19/west
   - Expected: `{"v":1,"type":"refused","reason":"not-supported","message":"Panel names can only use letters, digits, spaces, -, _ and ."}`
   - Got: `{"v":1,"type":"setup","command":{"kind":"rename","mode":"one","from":"DB-19","to":"DB*19/WEST"}}`
