# Offline Command Model Fine-Tuned Report

**Result: FAIL** (pass mark: overall >= 95%, every class >= 90%, refusals 100%).

The fine-tuned adapter missed the pass mark; inspect failures for the next round.

## Summary

| Metric | Result |
|---|---|
| Overall exact match | 852 / 950 (90%) |
| Loose / hand-checked lines (`review.md`) | 147 / 180 (82%) |
| Clear / rule-matched lines | 705 / 770 (92%) |
| Must-refuse: exact reason | 123 / 138 (89%) |
| Must-refuse: refused at all | 124 / 138 (90%) |
| Invalid JSON replies | 1 |
| Wrong-but-valid commands | 82 |
| Speed (average / 95th percentile) | 0.58 s / 0.77 s per sentence |

## Worst Three Classes

- **setup.projectDetails**: 57% (33 / 58)
- **setup.boards**: 67% (39 / 58)
- **setup.building**: 78% (45 / 58)

## Score by Class

| Class | Exact / Total | Score |
|---|---|---|
| setup.projectDetails | 33 / 58 | 57% |
| setup.building | 45 / 58 | 78% |
| setup.boards | 39 / 58 | 67% |
| setup.jobFolder | 57 / 58 | 98% |
| setup.rename.byLevel | 53 / 58 | 91% |
| setup.rename.number | 58 / 58 | 100% |
| setup.rename.one | 57 / 58 | 98% |
| goto | 55 / 58 | 95% |
| question.list_panels | 54 / 58 | 93% |
| question.get_panel | 57 / 58 | 98% |
| question.circuit_results | 57 / 58 | 98% |
| question.project_summary | 57 / 58 | 98% |
| question.run_checks | 51 / 58 | 88% |
| question.list_changes | 56 / 58 | 97% |
| refused | 123 / 138 | 89% |
| setup.addCircuits | 0 / 0 | 0% |
| setup.copyBoard | 0 / 0 | 0% |
| setup.addBoard | 0 / 0 | 0% |
| setup.issueRevision | 0 / 0 | 0% |
| setup.deleteBoard | 0 / 0 | 0% |
| setup.deleteCircuit | 0 / 0 | 0% |
| setup.moveBoard | 0 / 0 | 0% |
| setup.renameBuilding | 0 / 0 | 0% |
| setup.renameLevel | 0 / 0 | 0% |
| question.load_demand | 0 / 0 | 0% |

## Example Failures

1. **[setup.projectDetails]** Project Marina Tower, #MT-09, client Al Noor Dev, consultant Apex Eng, contractor BuildCo.
   - Expected: `{"v":1,"type":"setup","command":{"kind":"projectDetails","name":"Marina Tower","number":"MT-09","owner":"Al Noor Dev","consultant":"Apex Eng","contractor":"BuildCo"}}`
   - Got: `{"v":1,"type":"setup","command":{"kind":"projectDetails","name":"Project Marina Tower","number":"MT-09","owner":"Al Noor Dev","consultant":"Apex Eng","contractor":"BuildCo"}}`
2. **[setup.building]** Tower 1 with B2, B1, LG, GF, M, FF, SF, RF, URF
   - Expected: `{"v":1,"type":"setup","command":{"kind":"building","name":"Tower 1","levels":["B2","B1","LG","GF","M","1F","2F","RF","URF"]}}`
   - Got: `invalid JSON ({"v":1,"type":"setup","command":{"kind":"building","name":"Tower 1","levels":["B2","B1","LG","GF","M","1F","2F","3F","4F","5F","6F","7F","8F","9F","10F","11F",")`
3. **[setup.boards]** One SMDB and 2 DBs per floor, ground to roof
   - Expected: `{"v":1,"type":"setup","command":{"kind":"boards","groups":[{"type":"SMDB","count":1,"basis":"floor","floors":{"from":"GF","to":"RF"}},{"type":"DB","count":2,"basis":"floor","under":"SMDB","floors":{"from":"GF","to":"RF"}}]}}`
   - Got: `{"v":1,"type":"setup","command":{"kind":"boards","groups":[{"type":"SMDB","count":1,"basis":"floor","floors":{"from":"GF","to":"RF"}}]}}`
4. **[setup.jobFolder]** mk job fldr frm Villa tmpl
   - Expected: `{"v":1,"type":"setup","command":{"kind":"jobFolder","template":"Villa"}}`
   - Got: `{"v":1,"type":"setup","command":{"kind":"jobFolder","template":"Villatmpl"}}`
5. **[setup.rename.byLevel]** renam all DBs in Bldg Alpha by lvl
   - Expected: `{"v":1,"type":"setup","command":{"kind":"rename","mode":"byLevel","types":["DB"],"building":"Building Alpha"}}`
   - Got: `{"v":1,"type":"setup","command":{"kind":"rename","mode":"byLevel","types":["DB"],"building":"Bldg Alpha"}}`
6. **[setup.rename.one]** rename panel MCC-12 to DB-GYM-17
   - Expected: `{"v":1,"type":"setup","command":{"kind":"rename","mode":"one","from":"MCC-12","to":"DB-GYM-17"}}`
   - Got: `{"v":1,"type":"setup","command":{"kind":"rename","mode":"one","from":"MCC-12","to":"DB-GYPM-17"}}`
7. **[goto]** go to laundry room floor plan
   - Expected: `{"v":1,"type":"goto","words":["laundry","room"],"view":"cad"}`
   - Got: `{"v":1,"type":"goto","words":["launder","room"],"view":"cad"}`
8. **[question.list_panels]** how many boards are there?
   - Expected: `{"v":1,"type":"question","question":{"tool":"list_panels"}}`
   - Got: `{"v":1,"type":"question","question":{"tool":"project_summary"}}`
9. **[question.get_panel]** shw ckts of EDB-11
   - Expected: `{"v":1,"type":"question","question":{"tool":"get_panel","panel":"EDB-11"}}`
   - Got: `{"v":1,"type":"question","question":{"tool":"circuit_results","panel":"EDB-11"}}`
10. **[question.circuit_results]** ckts undr 16 amps in DB-12
   - Expected: `{"v":1,"type":"question","question":{"tool":"circuit_results","filter":{"field":"currentA","op":"<","value":16},"panel":"DB-12"}}`
   - Got: `{"v":1,"type":"refused","reason":"engineering-value","message":"I don't choose ratings, cable sizes, breakers or loads. Enter them on the board or circuit."}`
11. **[question.project_summary]** shw max dmand
   - Expected: `{"v":1,"type":"question","question":{"tool":"project_summary"}}`
   - Got: `{"v":1,"type":"question","question":{"tool":"load_demand","level":"M"}}`
12. **[question.run_checks]** chck the whole proj
   - Expected: `{"v":1,"type":"question","question":{"tool":"run_checks"}}`
   - Got: `{"v":1,"type":"question","question":{"tool":"project_summary"}}`
13. **[question.list_changes]** any edits made tday?
   - Expected: `{"v":1,"type":"question","question":{"tool":"list_changes","since":"today"}}`
   - Got: `{"v":1,"type":"question","question":{"tool":"list_changes","since":"tday"}}`
14. **[refused]** delete SMDB-02
   - Expected: `{"v":1,"type":"refused","reason":"edit","message":"I can rename panels (by level, renumber, or one name). Delete and move are on the board's menu."}`
   - Got: `{"v":1,"type":"setup","command":{"kind":"deleteBoard","panel":"SMDB-02"}}`
15. **[setup.projectDetails]** new proj Harbour View no P-401 plot 88-12
   - Expected: `{"v":1,"type":"setup","command":{"kind":"projectDetails","name":"Harbour View","number":"P-401","plot":"88-12"}}`
   - Got: `{"v":1,"type":"setup","command":{"kind":"projectDetails","name":"Harbour View","plot":"P-401"}}`
