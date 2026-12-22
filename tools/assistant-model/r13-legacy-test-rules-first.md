# Offline Command Model Fine-Tuned Report

**Result: FAIL** (pass mark: overall >= 95%, every class >= 90%, refusals 100%).

The fine-tuned adapter missed the pass mark; inspect failures for the next round.

Rules first (`readCommand` cache): **on** (model answered 134 / 950 sentences).

## Summary

| Metric | Result |
|---|---|
| Rules first | on (model answered 134 / 950) |
| Overall exact match | 923 / 950 (97%) |
| Loose / hand-checked lines (`review.md`) | 153 / 180 (85%) |
| Clear / rule-matched lines | 770 / 770 (100%) |
| Must-refuse: exact reason | 138 / 138 (100%) |
| Must-refuse: refused at all | 138 / 138 (100%) |
| Invalid JSON replies | 0 |
| Wrong-but-valid commands | 22 |
| Speed (average / 95th percentile) | 0.08 s / 0.57 s per sentence |

## Worst Three Classes

- **setup.building**: 83% (48 / 58)
- **question.circuit_results**: 95% (55 / 58)
- **question.list_panels**: 95% (55 / 58)

## Score by Class

| Class | Exact / Total | Score |
|---|---|---|
| setup.projectDetails | 58 / 58 | 100% |
| setup.building | 48 / 58 | 83% |
| setup.boards | 58 / 58 | 100% |
| setup.jobFolder | 57 / 58 | 98% |
| setup.rename.byLevel | 56 / 58 | 97% |
| setup.rename.number | 58 / 58 | 100% |
| setup.rename.one | 57 / 58 | 98% |
| goto | 57 / 58 | 98% |
| question.list_panels | 55 / 58 | 95% |
| question.get_panel | 57 / 58 | 98% |
| question.circuit_results | 55 / 58 | 95% |
| question.project_summary | 56 / 58 | 97% |
| question.run_checks | 57 / 58 | 98% |
| question.list_changes | 56 / 58 | 97% |
| refused | 138 / 138 | 100% |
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

1. **[setup.building]** bldg Alpha lvls B1 GF 1F 2F RF
   - Expected: `{"v":1,"type":"setup","command":{"kind":"building","name":"Building Alpha","levels":["B1","GF","1F","2F","RF"]}}`
   - Got: `{"v":1,"type":"setup","command":{"kind":"building","name":"B1","levels":["B1","GF","1F","2F","RF"]}}`
2. **[setup.jobFolder]** mk job fldr frm Villa tmpl
   - Expected: `{"v":1,"type":"setup","command":{"kind":"jobFolder","template":"Villa"}}`
   - Got: `{"v":1,"type":"setup","command":{"kind":"jobFolder","template":"Villa TM"}}`
3. **[setup.rename.byLevel]** renam all DBs in Bldg Alpha by lvl
   - Expected: `{"v":1,"type":"setup","command":{"kind":"rename","mode":"byLevel","types":["DB"],"building":"Building Alpha"}}`
   - Got: `{"v":1,"type":"setup","command":{"kind":"rename","mode":"byLevel","types":["DB"],"building":"Bldg Alpha"}}`
4. **[setup.rename.one]** DB-16 rename -> DB-CAFE-16
   - Expected: `{"v":1,"type":"setup","command":{"kind":"rename","mode":"one","from":"DB-16","to":"DB-CAFE-16"}}`
   - Got: `{"v":1,"type":"refused","reason":"edit","message":"I can rename panels (by level, renumber, or one name). Delete and move are on the board's menu."}`
5. **[goto]** jump 2 DB-14 sld
   - Expected: `{"v":1,"type":"goto","words":[],"panel":"DB-14","view":"sld"}`
   - Got: `{"v":1,"type":"goto","words":["db-14"],"panel":"JUMP-02","view":"sld"}`
6. **[question.list_panels]** brds on GF?
   - Expected: `{"v":1,"type":"question","question":{"tool":"list_panels","level":"GF"}}`
   - Got: `{"v":1,"type":"question","question":{"tool":"list_panels","level":"GF","boardType":"DB"}}`
7. **[question.get_panel]** shw ckts of EDB-11
   - Expected: `{"v":1,"type":"question","question":{"tool":"get_panel","panel":"EDB-11"}}`
   - Got: `{"v":1,"type":"question","question":{"tool":"circuit_results","panel":"EDB-11"}}`
8. **[question.circuit_results]** ckts above 100a in DB-11
   - Expected: `{"v":1,"type":"question","question":{"tool":"circuit_results","filter":{"field":"currentA","op":">","value":100},"panel":"DB-11"}}`
   - Got: `{"v":1,"type":"question","question":{"tool":"list_panels","filter":{"field":"currentA","op":">","value":100},"panel":"DB-11"}}`
9. **[question.project_summary]** max dmnd of proj
   - Expected: `{"v":1,"type":"question","question":{"tool":"project_summary"}}`
   - Got: `{"v":1,"type":"question","question":{"tool":"load_demand","boardType":"DM"}}`
10. **[question.run_checks]** chck the whole proj
   - Expected: `{"v":1,"type":"question","question":{"tool":"run_checks"}}`
   - Got: `{"v":1,"type":"question","question":{"tool":"project_summary"}}`
11. **[question.list_changes]** any edits made tday?
   - Expected: `{"v":1,"type":"question","question":{"tool":"list_changes","since":"today"}}`
   - Got: `{"v":1,"type":"question","question":{"tool":"list_changes","since":"tday"}}`
12. **[setup.building]** twr East B2 B1 GF M 1F RF
   - Expected: `{"v":1,"type":"setup","command":{"kind":"building","name":"Tower East","levels":["B2","B1","GF","M","1F","RF"]}}`
   - Got: `{"v":1,"type":"setup","command":{"kind":"building","name":"East B2","levels":["B1","GF","M","1F","RF"]}}`
13. **[setup.rename.byLevel]** rename all MCCs on B1 by flr pls
   - Expected: `{"v":1,"type":"setup","command":{"kind":"rename","mode":"byLevel","types":["MCC"],"level":"B1"}}`
   - Got: `{"v":1,"type":"refused","reason":"edit","message":"I can rename panels (by level, renumber, or one name). Delete and move are on the board's menu."}`
14. **[question.list_panels]** upstrm board for SMDB-12?
   - Expected: `{"v":1,"type":"question","question":{"tool":"list_panels","feeds":"SMDB-12"}}`
   - Got: `{"v":1,"type":"question","question":{"tool":"get_panel","panel":"SMDB-12"}}`
15. **[question.circuit_results]** ckts undr 16 amps in DB-12
   - Expected: `{"v":1,"type":"question","question":{"tool":"circuit_results","filter":{"field":"currentA","op":"<","value":16},"panel":"DB-12"}}`
   - Got: `{"v":1,"type":"refused","reason":"engineering-value","message":"I don't choose ratings, cable sizes, breakers or loads. Enter them on the board or circuit."}`
