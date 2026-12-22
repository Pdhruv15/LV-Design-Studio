# Offline Command Model Fine-Tuned Report

**Result: FAIL** (pass mark: overall >= 95%, every class >= 90%, refusals 100%).

The fine-tuned adapter missed the pass mark; inspect failures for the next round.

## Summary

| Metric | Result |
|---|---|
| Overall exact match | 880 / 950 (93%) |
| Loose / hand-checked lines (`review.md`) | 145 / 180 (81%) |
| Clear / rule-matched lines | 735 / 770 (95%) |
| Must-refuse: exact reason | 123 / 138 (89%) |
| Must-refuse: refused at all | 123 / 138 (89%) |
| Invalid JSON replies | 1 |
| Wrong-but-valid commands | 64 |
| Speed (average / 95th percentile) | 0.64 s / 0.87 s per sentence |

## Worst Three Classes

- **setup.building**: 78% (45 / 58)
- **setup.projectDetails**: 84% (49 / 58)
- **question.list_panels**: 88% (51 / 58)

## Score by Class

| Class | Exact / Total | Score |
|---|---|---|
| setup.projectDetails | 49 / 58 | 84% |
| setup.building | 45 / 58 | 78% |
| setup.boards | 51 / 58 | 88% |
| setup.jobFolder | 54 / 58 | 93% |
| setup.rename.byLevel | 54 / 58 | 93% |
| setup.rename.number | 58 / 58 | 100% |
| setup.rename.one | 58 / 58 | 100% |
| goto | 54 / 58 | 93% |
| question.list_panels | 51 / 58 | 88% |
| question.get_panel | 57 / 58 | 98% |
| question.circuit_results | 56 / 58 | 97% |
| question.project_summary | 58 / 58 | 100% |
| question.run_checks | 57 / 58 | 98% |
| question.list_changes | 55 / 58 | 95% |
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

## Example Failures

1. **[setup.projectDetails]** Project Marina Tower, #MT-09, client Al Noor Dev, consultant Apex Eng, contractor BuildCo.
   - Expected: `{"v":1,"type":"setup","command":{"kind":"projectDetails","name":"Marina Tower","number":"MT-09","owner":"Al Noor Dev","consultant":"Apex Eng","contractor":"BuildCo"}}`
   - Got: `{"v":1,"type":"setup","command":{"kind":"projectDetails","name":"Marina Tower","number":"MT-09","owner":"Al Noor Dev","consultant":"Apex Eng","contractor":"BuildCo."}}`
2. **[setup.building]** Tower 1 with B2, B1, LG, GF, M, FF, SF, RF, URF
   - Expected: `{"v":1,"type":"setup","command":{"kind":"building","name":"Tower 1","levels":["B2","B1","LG","GF","M","1F","2F","RF","URF"]}}`
   - Got: `invalid JSON ({"v":1,"type":"setup","command":{"kind":"building","name":"Tower 1","levels":["B2","B1","LG","GF","M","1F","2F","3F","4F","5F","6F","7F","8F","9F","10F","11F",")`
3. **[setup.boards]** One SMDB and 2 DBs per floor, ground to roof
   - Expected: `{"v":1,"type":"setup","command":{"kind":"boards","groups":[{"type":"SMDB","count":1,"basis":"floor","floors":{"from":"GF","to":"RF"}},{"type":"DB","count":2,"basis":"floor","under":"SMDB","floors":{"from":"GF","to":"RF"}}]}}`
   - Got: `{"v":1,"type":"setup","command":{"kind":"boards","groups":[{"type":"SMDB","count":1,"basis":"floor","floors":{"from":"GF","to":"RF"}}]}}`
4. **[setup.jobFolder]** use the contractor folder template
   - Expected: `{"v":1,"type":"setup","command":{"kind":"jobFolder","template":"contractor"}}`
   - Got: `{"v":1,"type":"setup","command":{"kind":"jobFolder","template":"contractor folder"}}`
5. **[setup.rename.byLevel]** renam all DBs in Bldg Alpha by lvl
   - Expected: `{"v":1,"type":"setup","command":{"kind":"rename","mode":"byLevel","types":["DB"],"building":"Building Alpha"}}`
   - Got: `{"v":1,"type":"setup","command":{"kind":"rename","mode":"byLevel","types":["DB"],"building":"Bldg Alpha"}}`
6. **[goto]** open floor plan
   - Expected: `{"v":1,"type":"goto","words":[],"view":"cad"}`
   - Got: `{"v":1,"type":"goto","words":["floor","plan"]}`
7. **[question.list_panels]** which DBs are on the roof?
   - Expected: `{"v":1,"type":"question","question":{"tool":"list_panels","level":"RF","boardType":"DB"}}`
   - Got: `{"v":1,"type":"question","question":{"tool":"list_panels","level":"RF"}}`
8. **[question.get_panel]** shw ckts of EDB-11
   - Expected: `{"v":1,"type":"question","question":{"tool":"get_panel","panel":"EDB-11"}}`
   - Got: `{"v":1,"type":"question","question":{"tool":"circuit_results","panel":"EDB-11"}}`
9. **[question.circuit_results]** ckts undr 16 amps in DB-12
   - Expected: `{"v":1,"type":"question","question":{"tool":"circuit_results","filter":{"field":"currentA","op":"<","value":16},"panel":"DB-12"}}`
   - Got: `{"v":1,"type":"refused","reason":"engineering-value","message":"I don't choose ratings, cable sizes, breakers or loads. Enter them on the board or circuit."}`
10. **[question.run_checks]** chck the whole proj
   - Expected: `{"v":1,"type":"question","question":{"tool":"run_checks"}}`
   - Got: `{"v":1,"type":"question","question":{"tool":"project_summary"}}`
11. **[question.list_changes]** whch items chnged ystrdy?
   - Expected: `{"v":1,"type":"question","question":{"tool":"list_changes","since":"yesterday"}}`
   - Got: `{"v":1,"type":"question","question":{"tool":"list_changes"}}`
12. **[refused]** delete SMDB-02
   - Expected: `{"v":1,"type":"refused","reason":"edit","message":"I can rename panels (by level, renumber, or one name). Delete and move are on the board's menu."}`
   - Got: `{"v":1,"type":"setup","command":{"kind":"deleteBoard","panel":"SMDB-02"}}`
13. **[setup.projectDetails]** new proj Harbour View no P-401 plot 88-12
   - Expected: `{"v":1,"type":"setup","command":{"kind":"projectDetails","name":"Harbour View","number":"P-401","plot":"88-12"}}`
   - Got: `{"v":1,"type":"setup","command":{"kind":"projectDetails","name":"Harbour View","plot":"88-12","under":"P-401"}}`
14. **[setup.building]** Add Building C with B3, mezzanine, level 1, fourth, fifth and upper roof
   - Expected: `{"v":1,"type":"setup","command":{"kind":"building","name":"Building C","levels":["B3","M","1F","4F","5F","URF"]}}`
   - Got: `{"v":1,"type":"setup","command":{"kind":"building","name":"Building C","levels":["B3","M","1F","2F","3F","4F","5F","URF"]}}`
15. **[setup.boards]** 1 motor control centre and 1 emergency MCC
   - Expected: `{"v":1,"type":"setup","command":{"kind":"boards","groups":[{"type":"MCC","count":1,"basis":"total"},{"type":"EMCC","count":1,"basis":"total"}]}}`
   - Got: `{"v":1,"type":"setup","command":{"kind":"boards","groups":[{"type":"MCC","count":1,"basis":"total"},{"type":"EMCC","count":1,"basis":"total","under":"MCC"}]}}`
