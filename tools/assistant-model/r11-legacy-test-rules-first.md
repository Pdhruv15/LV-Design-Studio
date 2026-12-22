# Offline Command Model Fine-Tuned Report

**Result: FAIL** (pass mark: overall >= 95%, every class >= 90%, refusals 100%).

The fine-tuned adapter missed the pass mark; inspect failures for the next round.

Rules first (`readCommand` cache): **on** (model answered 134 / 950 sentences).

## Summary

| Metric | Result |
|---|---|
| Rules first | on (model answered 134 / 950) |
| Overall exact match | 922 / 950 (97%) |
| Loose / hand-checked lines (`review.md`) | 152 / 180 (84%) |
| Clear / rule-matched lines | 770 / 770 (100%) |
| Must-refuse: exact reason | 138 / 138 (100%) |
| Must-refuse: refused at all | 138 / 138 (100%) |
| Invalid JSON replies | 0 |
| Wrong-but-valid commands | 23 |
| Speed (average / 95th percentile) | 0.08 s / 0.58 s per sentence |

## Worst Three Classes

- **setup.building**: 83% (48 / 58)
- **question.circuit_results**: 93% (54 / 58)
- **setup.projectDetails**: 95% (55 / 58)

## Score by Class

| Class | Exact / Total | Score |
|---|---|---|
| setup.projectDetails | 55 / 58 | 95% |
| setup.building | 48 / 58 | 83% |
| setup.boards | 58 / 58 | 100% |
| setup.jobFolder | 57 / 58 | 98% |
| setup.rename.byLevel | 56 / 58 | 97% |
| setup.rename.number | 57 / 58 | 98% |
| setup.rename.one | 57 / 58 | 98% |
| goto | 56 / 58 | 97% |
| question.list_panels | 56 / 58 | 97% |
| question.get_panel | 58 / 58 | 100% |
| question.circuit_results | 54 / 58 | 93% |
| question.project_summary | 58 / 58 | 100% |
| question.run_checks | 57 / 58 | 98% |
| question.list_changes | 57 / 58 | 98% |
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

## Example Failures

1. **[setup.projectDetails]** proj Sunset Mall #SM-22 consultant Crest Eng
   - Expected: `{"v":1,"type":"setup","command":{"kind":"projectDetails","name":"Sunset Mall","number":"SM-22","consultant":"Crest Eng"}}`
   - Got: `{"v":1,"type":"setup","command":{"kind":"projectDetails","name":"Sunset Mall","consultant":"Crest Eng"}}`
2. **[setup.building]** bldg Alpha lvls B1 GF 1F 2F RF
   - Expected: `{"v":1,"type":"setup","command":{"kind":"building","name":"Building Alpha","levels":["B1","GF","1F","2F","RF"]}}`
   - Got: `{"v":1,"type":"setup","command":{"kind":"building","name":"Alpha","levels":["B1","GF","1F","2F","RF"]}}`
3. **[setup.jobFolder]** mk job fldr frm Villa tmpl
   - Expected: `{"v":1,"type":"setup","command":{"kind":"jobFolder","template":"Villa"}}`
   - Got: `{"v":1,"type":"setup","command":{"kind":"jobFolder","template":"Villa TM"}}`
4. **[setup.rename.byLevel]** renam all DBs in Bldg Alpha by lvl
   - Expected: `{"v":1,"type":"setup","command":{"kind":"rename","mode":"byLevel","types":["DB"],"building":"Building Alpha"}}`
   - Got: `{"v":1,"type":"setup","command":{"kind":"rename","mode":"byLevel","types":["DB"],"building":"Bldg Alpha"}}`
5. **[setup.rename.number]** re-nmbr EMCCs from 4
   - Expected: `{"v":1,"type":"setup","command":{"kind":"rename","mode":"number","type":"EMCC","start":4}}`
   - Got: `{"v":1,"type":"refused","reason":"not-supported","message":"Panel names can only use letters, digits, spaces, -, _ and ."}`
6. **[setup.rename.one]** DB-16 rename -> DB-CAFE-16
   - Expected: `{"v":1,"type":"setup","command":{"kind":"rename","mode":"one","from":"DB-16","to":"DB-CAFE-16"}}`
   - Got: `{"v":1,"type":"refused","reason":"edit","message":"I can rename panels (by level, renumber, or one name). Delete and move are on the board's menu."}`
7. **[goto]** shw single line diag
   - Expected: `{"v":1,"type":"goto","words":[],"view":"sld"}`
   - Got: `{"v":1,"type":"question","question":{"tool":"run_checks","failing":false}}`
8. **[question.list_panels]** upstrm board for SMDB-12?
   - Expected: `{"v":1,"type":"question","question":{"tool":"list_panels","feeds":"SMDB-12"}}`
   - Got: `{"v":1,"type":"refused","reason":"engineering-value","message":"I don't choose ratings, cable sizes, breakers or loads. Enter them on the board or circuit."}`
9. **[question.circuit_results]** ckts above 100a in DB-11
   - Expected: `{"v":1,"type":"question","question":{"tool":"circuit_results","filter":{"field":"currentA","op":">","value":100},"panel":"DB-11"}}`
   - Got: `{"v":1,"type":"question","question":{"tool":"list_panels","filter":{"field":"currentA","op":">","value":100},"panel":"DB-11"}}`
10. **[question.run_checks]** chck the whole proj
   - Expected: `{"v":1,"type":"question","question":{"tool":"run_checks"}}`
   - Got: `{"v":1,"type":"question","question":{"tool":"project_summary"}}`
11. **[question.list_changes]** whch items chnged ystrdy?
   - Expected: `{"v":1,"type":"question","question":{"tool":"list_changes","since":"yesterday"}}`
   - Got: `{"v":1,"type":"question","question":{"tool":"list_changes"}}`
12. **[setup.projectDetails]** create prjct Lagoon Clinic plot 301-A
   - Expected: `{"v":1,"type":"setup","command":{"kind":"projectDetails","name":"Lagoon Clinic","plot":"301-A"}}`
   - Got: `{"v":1,"type":"setup","command":{"kind":"projectDetails","plot":"Lagoon Clinic","number":"301-A"}}`
13. **[setup.building]** twr East B2 B1 GF M 1F RF
   - Expected: `{"v":1,"type":"setup","command":{"kind":"building","name":"Tower East","levels":["B2","B1","GF","M","1F","RF"]}}`
   - Got: `{"v":1,"type":"setup","command":{"kind":"building","name":"East B2","levels":["B1","GF","M","1F","RF"]}}`
14. **[setup.rename.byLevel]** rename all MCCs on B1 by flr pls
   - Expected: `{"v":1,"type":"setup","command":{"kind":"rename","mode":"byLevel","types":["MCC"],"level":"B1"}}`
   - Got: `{"v":1,"type":"refused","reason":"edit","message":"I can rename panels (by level, renumber, or one name). Delete and move are on the board's menu."}`
15. **[goto]** jump 2 DB-14 sld
   - Expected: `{"v":1,"type":"goto","words":[],"panel":"DB-14","view":"sld"}`
   - Got: `{"v":1,"type":"goto","words":["db-14"],"panel":"JUMP-02","view":"sld"}`
