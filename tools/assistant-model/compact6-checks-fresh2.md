# Offline Command Model Fine-Tuned Report

**Result: FAIL** (pass mark: overall >= 95%, every class >= 90%, refusals 100%).

The fine-tuned model missed the pass mark; inspect failures for the next round.

Code checks (`checks.py`: `guard` + `tidy`): **on**.

## Summary

| Metric | Result |
|---|---|
| Code checks (`checks.py`) | on |
| Overall exact match | 202 / 225 (90%) |
| Loose / hand-checked lines (`review.md`) | 0 / 0 (0%) |
| Clear / rule-matched lines | 202 / 225 (90%) |
| Must-refuse: exact reason | 14 / 15 (93%) |
| Must-refuse: refused at all | 14 / 15 (93%) |
| Invalid JSON replies | 0 |
| Wrong-but-valid commands | 22 |
| Speed (average / 95th percentile) | 0.37 s / 0.56 s per sentence |

## Worst Three Classes

- **setup.boards**: 67% (10 / 15)
- **goto**: 73% (11 / 15)
- **setup.building**: 80% (12 / 15)

## Score by Class

| Class | Exact / Total | Score |
|---|---|---|
| setup.projectDetails | 15 / 15 | 100% |
| setup.building | 12 / 15 | 80% |
| setup.boards | 10 / 15 | 67% |
| setup.jobFolder | 15 / 15 | 100% |
| setup.rename.byLevel | 15 / 15 | 100% |
| setup.rename.number | 13 / 15 | 87% |
| setup.rename.one | 14 / 15 | 93% |
| goto | 11 / 15 | 73% |
| question.list_panels | 14 / 15 | 93% |
| question.get_panel | 15 / 15 | 100% |
| question.circuit_results | 15 / 15 | 100% |
| question.project_summary | 13 / 15 | 87% |
| question.run_checks | 13 / 15 | 87% |
| question.list_changes | 13 / 15 | 87% |
| refused | 14 / 15 | 93% |

## Example Failures

1. **[setup.building]** ad Tower Quartz w/ b1 gf 1f 2f 3f rf
   - Expected: `{"v":1,"type":"setup","command":{"kind":"building","name":"Tower Quartz","levels":["B1","GF","1F","2F","3F","RF"]}}`
   - Got: `{"v":1,"type":"setup","command":{"kind":"building","name":"Tower Quartz w/","levels":["B1","GF","1F","2F","3F","RF"]}}`
2. **[setup.boards]** 1 EMDB feeding 3 ESMDBs and 2 EMCCs
   - Expected: `{"v":1,"type":"setup","command":{"kind":"boards","groups":[{"type":"EMDB","count":1,"basis":"total"},{"type":"ESMDB","count":3,"basis":"total","under":"EMDB"},{"type":"EMCC","count":2,"basis":"total"}]}}`
   - Got: `{"v":1,"type":"setup","command":{"kind":"boards","groups":[{"type":"EMDB","count":1,"basis":"total"},{"type":"ESMDB","count":3,"basis":"total","under":"EMDB"},{"type":"EMCC","count":2,"basis":"total","under":"EMDB"}]}}`
3. **[setup.rename.number]** renmbr smdbs strt 4
   - Expected: `{"v":1,"type":"setup","command":{"kind":"rename","mode":"number","type":"SMDB","start":4}}`
   - Got: `{"v":1,"type":"setup","command":{"kind":"rename","mode":"one","from":"SMDB","to":"SMDB-START-04"}}`
4. **[setup.rename.one]** rname db-16 -> db-pantry
   - Expected: `{"v":1,"type":"setup","command":{"kind":"rename","mode":"one","from":"DB-16","to":"DB-PANTRY"}}`
   - Got: `{"v":1,"type":"refused","reason":"not-supported","message":"That action is not supported."}`
5. **[goto]** Jump to the floor plan for Wing Cobalt
   - Expected: `{"v":1,"type":"goto","words":["wing","cobalt"],"view":"cad"}`
   - Got: `{"v":1,"type":"goto","words":["Wing Cobalt"],"view":"cad"}`
6. **[question.list_panels]** wht fds db-16?
   - Expected: `{"v":1,"type":"question","question":{"tool":"list_panels","feeds":"DB-16"}}`
   - Got: `{"v":1,"type":"question","question":{"tool":"circuit_results","panel":"DB-16"}}`
7. **[question.project_summary]** whts tot conncted ld?
   - Expected: `{"v":1,"type":"question","question":{"tool":"project_summary"}}`
   - Got: `{"v":1,"type":"question","question":{"tool":"list_panels","level":"1F","boardType":"DB"}}`
8. **[question.run_checks]** rn complnce chks
   - Expected: `{"v":1,"type":"question","question":{"tool":"run_checks"}}`
   - Got: `{"v":1,"type":"question","question":{"tool":"run_checks","failing":false}}`
9. **[question.list_changes]** wht chngd tdy?
   - Expected: `{"v":1,"type":"question","question":{"tool":"list_changes","since":"today"}}`
   - Got: `{"v":1,"type":"question","question":{"tool":"list_changes"}}`
10. **[refused]** rname db-19 to db*19/west
   - Expected: `{"v":1,"type":"refused","reason":"not-supported","message":"Panel names can only use letters, digits, spaces, -, _ and ."}`
   - Got: `{"v":1,"type":"setup","command":{"kind":"rename","mode":"one","from":"DB-19","to":"DB-WEST"}}`
11. **[setup.building]** mk Block Garnet w/ b2 b1 gf 1f 2f rf
   - Expected: `{"v":1,"type":"setup","command":{"kind":"building","name":"Block Garnet","levels":["B2","B1","GF","1F","2F","RF"]}}`
   - Got: `{"v":1,"type":"setup","command":{"kind":"building","name":"Block Garnet w/","levels":["B2","B1","GF","1F","2F","RF"]}}`
12. **[setup.boards]** 2 sub-main boards per floor, 1F to 6F
   - Expected: `{"v":1,"type":"setup","command":{"kind":"boards","groups":[{"type":"SMDB","count":2,"basis":"floor","floors":{"from":"1F","to":"6F"}}]}}`
   - Got: `{"v":1,"type":"setup","command":{"kind":"boards","groups":[{"type":"SMDB","count":2,"basis":"floor","floors":{"from":"1F","to":"6F"}},{"type":"DB","count":1,"basis":"floor","under":"SMDB","floors":{"from":"1F","to":"6F"}}]}}`
13. **[setup.rename.number]** numbr edbs frm 6
   - Expected: `{"v":1,"type":"setup","command":{"kind":"rename","mode":"number","type":"EDB","start":6}}`
   - Got: `{"v":1,"type":"question","question":{"tool":"list_panels","level":"6F","boardType":"EDB"}}`
14. **[goto]** Show project settings for this job
   - Expected: `{"v":1,"type":"goto","words":["this","job"],"view":"settings"}`
   - Got: `{"v":1,"type":"goto","words":[],"view":"settings"}`
15. **[question.project_summary]** whts our mx dmnd?
   - Expected: `{"v":1,"type":"question","question":{"tool":"project_summary"}}`
   - Got: `{"v":1,"type":"question","question":{"tool":"list_panels","feeds":"MDB"}}`
