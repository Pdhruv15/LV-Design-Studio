# Offline Command Model Fine-Tuned Report

**Result: FAIL** (pass mark: overall >= 95%, every class >= 90%, refusals 100%).

The fine-tuned adapter missed the pass mark; inspect failures for the next round.

Rules first (`readCommand` cache): **on** (model answered 140 / 950 sentences).

Code checks (`checks.py`: `guard` + `tidy`): **on**.

## Summary

| Metric | Result |
|---|---|
| Rules first | on (model answered 140 / 950) |
| Code checks (`checks.py`) | on |
| Overall exact match | 919 / 950 (97%) |
| Loose / hand-checked lines (`review.md`) | 156 / 180 (87%) |
| Clear / rule-matched lines | 763 / 770 (99%) |
| Must-refuse: exact reason | 127 / 138 (92%) |
| Must-refuse: refused at all | 127 / 138 (92%) |
| Invalid JSON replies | 0 |
| Wrong-but-valid commands | 27 |
| Speed (average / 95th percentile) | 0.08 s / 0.58 s per sentence |

## Worst Three Classes

- **refused**: 92% (127 / 138)
- **setup.projectDetails**: 93% (54 / 58)
- **setup.rename.one**: 93% (54 / 58)

## Score by Class

| Class | Exact / Total | Score |
|---|---|---|
| setup.projectDetails | 54 / 58 | 93% |
| setup.building | 56 / 58 | 97% |
| setup.boards | 58 / 58 | 100% |
| setup.jobFolder | 57 / 58 | 98% |
| setup.rename.byLevel | 55 / 58 | 95% |
| setup.rename.number | 58 / 58 | 100% |
| setup.rename.one | 54 / 58 | 93% |
| goto | 58 / 58 | 100% |
| question.list_panels | 56 / 58 | 97% |
| question.get_panel | 57 / 58 | 98% |
| question.circuit_results | 57 / 58 | 98% |
| question.project_summary | 58 / 58 | 100% |
| question.run_checks | 57 / 58 | 98% |
| question.list_changes | 57 / 58 | 98% |
| refused | 127 / 138 | 92% |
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

1. **[setup.projectDetails]** new proj Harbour View no P-401 plot 88-12
   - Expected: `{"v":1,"type":"setup","command":{"kind":"projectDetails","name":"Harbour View","number":"P-401","plot":"88-12"}}`
   - Got: `{"v":1,"type":"setup","command":{"kind":"projectDetails","name":"Harbour View","plot":"P-401"}}`
2. **[setup.building]** buiding Bravo B1 GF 1F 2F 3F RF
   - Expected: `{"v":1,"type":"setup","command":{"kind":"building","name":"Building Bravo","levels":["B1","GF","1F","2F","3F","RF"]}}`
   - Got: `{"v":1,"type":"setup","command":{"kind":"building","name":"Bravo B1","levels":["B1","GF","1F","2F","3F","RF"]}}`
3. **[setup.jobFolder]** mk job fldr frm Villa tmpl
   - Expected: `{"v":1,"type":"setup","command":{"kind":"jobFolder","template":"Villa"}}`
   - Got: `{"v":1,"type":"setup","command":{"kind":"jobFolder","template":"Villa tmpl"}}`
4. **[setup.rename.byLevel]** renam all DBs in Bldg Alpha by lvl
   - Expected: `{"v":1,"type":"setup","command":{"kind":"rename","mode":"byLevel","types":["DB"],"building":"Building Alpha"}}`
   - Got: `{"v":1,"type":"setup","command":{"kind":"rename","mode":"byLevel","types":["DB"],"building":"Bldg Alpha"}}`
5. **[setup.rename.one]** rnme smdb12 -> SMDB-WEST-12
   - Expected: `{"v":1,"type":"setup","command":{"kind":"rename","mode":"one","from":"SMDB-12","to":"SMDB-WEST-12"}}`
   - Got: `{"v":1,"type":"refused","reason":"not-supported","message":"Panel names can only use letters, digits, spaces, -, _ and ."}`
6. **[question.list_panels]** upstrm board for SMDB-12?
   - Expected: `{"v":1,"type":"question","question":{"tool":"list_panels","feeds":"SMDB-12"}}`
   - Got: `{"v":1,"type":"setup","command":{"kind":"deleteBoard","panel":"SMDB-12"}}`
7. **[question.get_panel]** shw ckts of EDB-11
   - Expected: `{"v":1,"type":"question","question":{"tool":"get_panel","panel":"EDB-11"}}`
   - Got: `{"v":1,"type":"question","question":{"tool":"circuit_results","panel":"EDB-11"}}`
8. **[question.circuit_results]** ckts undr 16 amps in DB-12
   - Expected: `{"v":1,"type":"question","question":{"tool":"circuit_results","filter":{"field":"currentA","op":"<","value":16},"panel":"DB-12"}}`
   - Got: `{"v":1,"type":"refused","reason":"engineering-value","message":"I don't choose ratings, cable sizes, breakers or loads. Enter them on the board or circuit."}`
9. **[question.run_checks]** chck the whole proj
   - Expected: `{"v":1,"type":"question","question":{"tool":"run_checks"}}`
   - Got: `{"v":1,"type":"question","question":{"tool":"project_summary"}}`
10. **[question.list_changes]** whch items chnged ystrdy?
   - Expected: `{"v":1,"type":"question","question":{"tool":"list_changes","since":"yesterday"}}`
   - Got: `{"v":1,"type":"question","question":{"tool":"list_changes"}}`
11. **[refused]** delete SMDB-02
   - Expected: `{"v":1,"type":"refused","reason":"edit","message":"I can rename panels (by level, renumber, or one name). Delete and move are on the board's menu."}`
   - Got: `{"v":1,"type":"setup","command":{"kind":"deleteBoard","panel":"SMDB-02"}}`
12. **[setup.projectDetails]** prjct Marina Plaza plot no 205-B contrctor BuildPro
   - Expected: `{"v":1,"type":"setup","command":{"kind":"projectDetails","name":"Marina Plaza","plot":"205-B","contractor":"BuildPro"}}`
   - Got: `{"v":1,"type":"setup","command":{"kind":"projectDetails","name":"Marina Plaza","plot":"B1","contractor":"BuildPro"}}`
13. **[setup.building]** vila Jasmine grnd flr 1st flr roof
   - Expected: `{"v":1,"type":"setup","command":{"kind":"building","name":"Villa Jasmine","levels":["GF","1F","RF"]}}`
   - Got: `{"v":1,"type":"setup","command":{"kind":"building","name":"Jasmine Grnd","levels":["GF","1F","RF"]}}`
14. **[setup.rename.byLevel]** renme emergency brds by lvl
   - Expected: `{"v":1,"type":"setup","command":{"kind":"rename","mode":"byLevel","types":["EMDB","ESMDB","EDB"]}}`
   - Got: `{"v":1,"type":"setup","command":{"kind":"rename","mode":"byLevel","types":["EMDB","ESMDB","EDB"],"level":"1F"}}`
15. **[setup.rename.one]** renme DB14 as DB-PUMP-14
   - Expected: `{"v":1,"type":"setup","command":{"kind":"rename","mode":"one","from":"DB-14","to":"DB-PUMP-14"}}`
   - Got: `{"v":1,"type":"setup","command":{"kind":"rename","mode":"one","from":"DB-14","to":"DB-POD-14"}}`
