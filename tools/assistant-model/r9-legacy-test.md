# Offline Command Model Fine-Tuned Report

**Result: FAIL** (pass mark: overall >= 95%, every class >= 90%, refusals 100%).

The fine-tuned adapter missed the pass mark; inspect failures for the next round.

## Summary

| Metric | Result |
|---|---|
| Overall exact match | 876 / 950 (92%) |
| Loose / hand-checked lines (`review.md`) | 146 / 180 (81%) |
| Clear / rule-matched lines | 730 / 770 (95%) |
| Must-refuse: exact reason | 121 / 138 (88%) |
| Must-refuse: refused at all | 121 / 138 (88%) |
| Invalid JSON replies | 3 |
| Wrong-but-valid commands | 68 |
| Speed (average / 95th percentile) | 0.65 s / 0.85 s per sentence |

## Worst Three Classes

- **setup.boards**: 76% (44 / 58)
- **setup.building**: 78% (45 / 58)
- **question.list_panels**: 86% (50 / 58)

## Score by Class

| Class | Exact / Total | Score |
|---|---|---|
| setup.projectDetails | 54 / 58 | 93% |
| setup.building | 45 / 58 | 78% |
| setup.boards | 44 / 58 | 76% |
| setup.jobFolder | 57 / 58 | 98% |
| setup.rename.byLevel | 53 / 58 | 91% |
| setup.rename.number | 57 / 58 | 98% |
| setup.rename.one | 58 / 58 | 100% |
| goto | 53 / 58 | 91% |
| question.list_panels | 50 / 58 | 86% |
| question.get_panel | 57 / 58 | 98% |
| question.circuit_results | 56 / 58 | 97% |
| question.project_summary | 58 / 58 | 100% |
| question.run_checks | 57 / 58 | 98% |
| question.list_changes | 56 / 58 | 97% |
| refused | 121 / 138 | 88% |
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
2. **[setup.building]** Tower 1 with B2, B1, LG, GF, M, FF, SF, RF, URF
   - Expected: `{"v":1,"type":"setup","command":{"kind":"building","name":"Tower 1","levels":["B2","B1","LG","GF","M","1F","2F","RF","URF"]}}`
   - Got: `invalid JSON ({"v":1,"type":"setup","command":{"kind":"building","name":"Tower 1","levels":["B2","B1","LG","GF","M","1F","2F","3F","4F","5F","6F","7F","8F","9F","10F","11F",")`
3. **[setup.boards]** One SMDB and 2 DBs per floor, ground to roof
   - Expected: `{"v":1,"type":"setup","command":{"kind":"boards","groups":[{"type":"SMDB","count":1,"basis":"floor","floors":{"from":"GF","to":"RF"}},{"type":"DB","count":2,"basis":"floor","under":"SMDB","floors":{"from":"GF","to":"RF"}}]}}`
   - Got: `{"v":1,"type":"setup","command":{"kind":"boards","groups":[{"type":"SMDB","count":1,"basis":"floor","floors":{"from":"GF","to":"RF"}}]}}`
4. **[setup.jobFolder]** mk job fldr frm Villa tmpl
   - Expected: `{"v":1,"type":"setup","command":{"kind":"jobFolder","template":"Villa"}}`
   - Got: `{"v":1,"type":"setup","command":{"kind":"jobFolder","template":"Villa tmpl"}}`
5. **[setup.rename.byLevel]** renam all DBs in Bldg Alpha by lvl
   - Expected: `{"v":1,"type":"setup","command":{"kind":"rename","mode":"byLevel","types":["DB"],"building":"Building Alpha"}}`
   - Got: `{"v":1,"type":"setup","command":{"kind":"rename","mode":"byLevel","types":["DB"],"building":"Bldg Alpha"}}`
6. **[setup.rename.number]** re-nmbr EMCCs from 4
   - Expected: `{"v":1,"type":"setup","command":{"kind":"rename","mode":"number","type":"EMCC","start":4}}`
   - Got: `{"v":1,"type":"refused","reason":"too-many","message":"Too many boards (limit is 50). Split this into smaller steps."}`
7. **[goto]** shw bill of qty
   - Expected: `{"v":1,"type":"goto","words":[],"view":"boq"}`
   - Got: `{"v":1,"type":"goto","words":["bill","of","qty"]}`
8. **[question.list_panels]** boards on the first floor
   - Expected: `{"v":1,"type":"question","question":{"tool":"list_panels","level":"1F"}}`
   - Got: `{"v":1,"type":"question","question":{"tool":"list_panels","level":"1F","boardType":"DB"}}`
9. **[question.get_panel]** desribe SMDB-14
   - Expected: `{"v":1,"type":"question","question":{"tool":"get_panel","panel":"SMDB-14"}}`
   - Got: `{"v":1,"type":"goto","words":[],"panel":"SMDB-14"}`
10. **[question.circuit_results]** ckts undr 16 amps in DB-12
   - Expected: `{"v":1,"type":"question","question":{"tool":"circuit_results","filter":{"field":"currentA","op":"<","value":16},"panel":"DB-12"}}`
   - Got: `{"v":1,"type":"refused","reason":"engineering-value","message":"I don't choose ratings, cable sizes, breakers or loads. Enter them on the board or circuit."}`
11. **[question.run_checks]** chck the whole proj
   - Expected: `{"v":1,"type":"question","question":{"tool":"run_checks"}}`
   - Got: `{"v":1,"type":"question","question":{"tool":"project_summary"}}`
12. **[question.list_changes]** chnges this wk?
   - Expected: `{"v":1,"type":"question","question":{"tool":"list_changes","since":"week"}}`
   - Got: `{"v":1,"type":"question","question":{"tool":"list_changes"}}`
13. **[refused]** delete SMDB-02
   - Expected: `{"v":1,"type":"refused","reason":"edit","message":"I can rename panels (by level, renumber, or one name). Delete and move are on the board's menu."}`
   - Got: `{"v":1,"type":"setup","command":{"kind":"deleteBoard","panel":"SMDB-02"}}`
14. **[setup.projectDetails]** Project Palm Residence, owner Riyadh Group, consultant Atlas Design
   - Expected: `{"v":1,"type":"setup","command":{"kind":"projectDetails","name":"Palm Residence","owner":"Riyadh Group","consultant":"Atlas Design"}}`
   - Got: `{"v":1,"type":"setup","command":{"kind":"projectDetails","name":"Palm Residence","owner":"Royal Group","consultant":"Atlas Design"}}`
15. **[setup.building]** Add Building C with B3, mezzanine, level 1, fourth, fifth and upper roof
   - Expected: `{"v":1,"type":"setup","command":{"kind":"building","name":"Building C","levels":["B3","M","1F","4F","5F","URF"]}}`
   - Got: `{"v":1,"type":"setup","command":{"kind":"building","name":"Building C","levels":["B3","M","1F","2F","3F","4F","5F","URF"]}}`
