# Offline Command Model Fine-Tuned Report

**Result: FAIL** (pass mark: overall >= 95%, every class >= 90%, refusals 100%).

The fine-tuned adapter missed the pass mark; inspect failures for the next round.

Rules first (`readCommand` cache): **on** (model answered 134 / 950 sentences).

## Summary

| Metric | Result |
|---|---|
| Rules first | on (model answered 134 / 950) |
| Overall exact match | 916 / 950 (96%) |
| Loose / hand-checked lines (`review.md`) | 146 / 180 (81%) |
| Clear / rule-matched lines | 770 / 770 (100%) |
| Must-refuse: exact reason | 138 / 138 (100%) |
| Must-refuse: refused at all | 138 / 138 (100%) |
| Invalid JSON replies | 2 |
| Wrong-but-valid commands | 28 |
| Speed (average / 95th percentile) | 0.11 s / 0.80 s per sentence |

## Worst Three Classes

- **setup.building**: 83% (48 / 58)
- **question.circuit_results**: 93% (54 / 58)
- **setup.rename.byLevel**: 93% (54 / 58)

## Score by Class

| Class | Exact / Total | Score |
|---|---|---|
| setup.projectDetails | 57 / 58 | 98% |
| setup.building | 48 / 58 | 83% |
| setup.boards | 55 / 58 | 95% |
| setup.jobFolder | 57 / 58 | 98% |
| setup.rename.byLevel | 54 / 58 | 93% |
| setup.rename.number | 57 / 58 | 98% |
| setup.rename.one | 57 / 58 | 98% |
| goto | 55 / 58 | 95% |
| question.list_panels | 56 / 58 | 97% |
| question.get_panel | 57 / 58 | 98% |
| question.circuit_results | 54 / 58 | 93% |
| question.project_summary | 58 / 58 | 100% |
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

## Example Failures

1. **[setup.projectDetails]** proj Sunset Mall #SM-22 consultant Crest Eng
   - Expected: `{"v":1,"type":"setup","command":{"kind":"projectDetails","name":"Sunset Mall","number":"SM-22","consultant":"Crest Eng"}}`
   - Got: `{"v":1,"type":"setup","command":{"kind":"projectDetails","name":"Sunset Mall","consultant":"Crest Eng"}}`
2. **[setup.building]** bldg Alpha lvls B1 GF 1F 2F RF
   - Expected: `{"v":1,"type":"setup","command":{"kind":"building","name":"Building Alpha","levels":["B1","GF","1F","2F","RF"]}}`
   - Got: `{"v":1,"type":"setup","command":{"kind":"building","name":"Alpha","levels":["B1","GF","1F","2F","RF"]}}`
3. **[setup.boards]** 1 no MDB feed 2 nos SMDB
   - Expected: `{"v":1,"type":"setup","command":{"kind":"boards","groups":[{"type":"MDB","count":1,"basis":"total"},{"type":"SMDB","count":2,"basis":"total","under":"MDB"}]}}`
   - Got: `{"v":1,"type":"setup","command":{"kind":"boards","groups":[{"type":"MDB","count":1,"basis":"total"},{"type":"SMDB","count":2,"basis":"total","under":"MDB"},{"type":"DB","count":2,"basis":"total","under":"SMDB"}]}}`
4. **[setup.jobFolder]** mk job fldr frm Villa tmpl
   - Expected: `{"v":1,"type":"setup","command":{"kind":"jobFolder","template":"Villa"}}`
   - Got: `{"v":1,"type":"setup","command":{"kind":"jobFolder","template":"Villa tmpl"}}`
5. **[setup.rename.byLevel]** renam all DBs in Bldg Alpha by lvl
   - Expected: `{"v":1,"type":"setup","command":{"kind":"rename","mode":"byLevel","types":["DB"],"building":"Building Alpha"}}`
   - Got: `{"v":1,"type":"setup","command":{"kind":"rename","mode":"byLevel","types":["DB"],"building":"Bldg Alpha"}}`
6. **[setup.rename.number]** re-nmbr EMCCs from 4
   - Expected: `{"v":1,"type":"setup","command":{"kind":"rename","mode":"number","type":"EMCC","start":4}}`
   - Got: `{"v":1,"type":"refused","reason":"too-many","message":"Too many boards (limit is 50). Split this into smaller steps."}`
7. **[setup.rename.one]** DB-16 rename -> DB-CAFE-16
   - Expected: `{"v":1,"type":"setup","command":{"kind":"rename","mode":"one","from":"DB-16","to":"DB-CAFE-16"}}`
   - Got: `{"v":1,"type":"refused","reason":"edit","message":"I can rename panels (by level, renumber, or one name). Delete and move are on the board's menu."}`
8. **[goto]** shw bill of qty
   - Expected: `{"v":1,"type":"goto","words":[],"view":"boq"}`
   - Got: `{"v":1,"type":"goto","words":["bill","of","qty"]}`
9. **[question.list_panels]** brds on GF?
   - Expected: `{"v":1,"type":"question","question":{"tool":"list_panels","level":"GF"}}`
   - Got: `{"v":1,"type":"question","question":{"tool":"list_panels","level":"GF","boardType":"DB"}}`
10. **[question.get_panel]** desribe SMDB-14
   - Expected: `{"v":1,"type":"question","question":{"tool":"get_panel","panel":"SMDB-14"}}`
   - Got: `{"v":1,"type":"goto","words":[],"panel":"SMDB-14"}`
11. **[question.circuit_results]** ckts above 100a in DB-11
   - Expected: `{"v":1,"type":"question","question":{"tool":"circuit_results","filter":{"field":"currentA","op":">","value":100},"panel":"DB-11"}}`
   - Got: `{"v":1,"type":"question","question":{"tool":"list_panels","filter":{"field":"currentA","op":">","value":100},"panel":"DB-11"}}`
12. **[question.run_checks]** chck the whole proj
   - Expected: `{"v":1,"type":"question","question":{"tool":"run_checks"}}`
   - Got: `{"v":1,"type":"question","question":{"tool":"project_summary"}}`
13. **[question.list_changes]** chnges this wk?
   - Expected: `{"v":1,"type":"question","question":{"tool":"list_changes","since":"week"}}`
   - Got: `{"v":1,"type":"question","question":{"tool":"list_changes"}}`
14. **[setup.building]** twr East B2 B1 GF M 1F RF
   - Expected: `{"v":1,"type":"setup","command":{"kind":"building","name":"Tower East","levels":["B2","B1","GF","M","1F","RF"]}}`
   - Got: `{"v":1,"type":"setup","command":{"kind":"building","name":"East B2","levels":["B1","GF","M","1F","RF"]}}`
15. **[setup.boards]** make 1 main brd feed 3 submain brds
   - Expected: `{"v":1,"type":"setup","command":{"kind":"boards","groups":[{"type":"MDB","count":1,"basis":"total"},{"type":"SMDB","count":3,"basis":"total","under":"MDB"}]}}`
   - Got: `{"v":1,"type":"setup","command":{"kind":"boards","groups":[{"type":"MDB","count":1,"basis":"total"},{"type":"SMDB","count":3,"basis":"total","under":"MDB"},{"type":"DB","count":1,"basis":"total","under":"SMDB"}]}}`
