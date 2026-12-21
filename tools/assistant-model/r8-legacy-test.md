# Offline Command Model Fine-Tuned Report

**Result: FAIL** (pass mark: overall >= 95%, every class >= 90%, refusals 100%).

The fine-tuned adapter missed the pass mark; inspect failures for the next round.

## Summary

| Metric | Result |
|---|---|
| Overall exact match | 890 / 950 (94%) |
| Loose / hand-checked lines (`review.md`) | 153 / 180 (85%) |
| Clear / rule-matched lines | 737 / 770 (96%) |
| Must-refuse: exact reason | 126 / 138 (91%) |
| Must-refuse: refused at all | 126 / 138 (91%) |
| Invalid JSON replies | 1 |
| Wrong-but-valid commands | 55 |
| Speed (average / 95th percentile) | 0.63 s / 0.84 s per sentence |

## Worst Three Classes

- **setup.building**: 78% (45 / 58)
- **setup.boards**: 84% (49 / 58)
- **question.list_panels**: 86% (50 / 58)

## Score by Class

| Class | Exact / Total | Score |
|---|---|---|
| setup.projectDetails | 53 / 58 | 91% |
| setup.building | 45 / 58 | 78% |
| setup.boards | 49 / 58 | 84% |
| setup.jobFolder | 55 / 58 | 95% |
| setup.rename.byLevel | 57 / 58 | 98% |
| setup.rename.number | 58 / 58 | 100% |
| setup.rename.one | 58 / 58 | 100% |
| goto | 53 / 58 | 91% |
| question.list_panels | 50 / 58 | 86% |
| question.get_panel | 57 / 58 | 98% |
| question.circuit_results | 56 / 58 | 97% |
| question.project_summary | 58 / 58 | 100% |
| question.run_checks | 58 / 58 | 100% |
| question.list_changes | 57 / 58 | 98% |
| refused | 126 / 138 | 91% |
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
   - Got: `{"v":1,"type":"setup","command":{"kind":"jobFolder","template":"Villatmpl"}}`
5. **[setup.rename.byLevel]** renam all DBs in Bldg Alpha by lvl
   - Expected: `{"v":1,"type":"setup","command":{"kind":"rename","mode":"byLevel","types":["DB"],"building":"Building Alpha"}}`
   - Got: `{"v":1,"type":"setup","command":{"kind":"rename","mode":"byLevel","types":["DB"],"building":"Bldg Alpha"}}`
6. **[goto]** open documents
   - Expected: `{"v":1,"type":"goto","words":[],"view":"documents"}`
   - Got: `{"v":1,"type":"goto","words":["documents"]}`
7. **[question.list_panels]** brds on GF?
   - Expected: `{"v":1,"type":"question","question":{"tool":"list_panels","level":"GF"}}`
   - Got: `{"v":1,"type":"question","question":{"tool":"list_panels","level":"GF","boardType":"DB"}}`
8. **[question.get_panel]** panel summry DB-15
   - Expected: `{"v":1,"type":"question","question":{"tool":"get_panel","panel":"DB-15"}}`
   - Got: `{"v":1,"type":"question","question":{"tool":"project_summary"}}`
9. **[question.circuit_results]** ckts undr 16 amps in DB-12
   - Expected: `{"v":1,"type":"question","question":{"tool":"circuit_results","filter":{"field":"currentA","op":"<","value":16},"panel":"DB-12"}}`
   - Got: `{"v":1,"type":"refused","reason":"engineering-value","message":"I don't choose ratings, cable sizes, breakers or loads. Enter them on the board or circuit."}`
10. **[question.list_changes]** whch items chnged ystrdy?
   - Expected: `{"v":1,"type":"question","question":{"tool":"list_changes","since":"yesterday"}}`
   - Got: `{"v":1,"type":"question","question":{"tool":"list_changes"}}`
11. **[refused]** delete SMDB-02
   - Expected: `{"v":1,"type":"refused","reason":"edit","message":"I can rename panels (by level, renumber, or one name). Delete and move are on the board's menu."}`
   - Got: `{"v":1,"type":"setup","command":{"kind":"deleteBoard","panel":"SMDB-02"}}`
12. **[setup.projectDetails]** Project Palm Residence, owner Riyadh Group, consultant Atlas Design
   - Expected: `{"v":1,"type":"setup","command":{"kind":"projectDetails","name":"Palm Residence","owner":"Riyadh Group","consultant":"Atlas Design"}}`
   - Got: `{"v":1,"type":"setup","command":{"kind":"projectDetails","name":"Palm Residence","owner":"Royal Group","consultant":"Atlas Design"}}`
13. **[setup.building]** Add Building C with B3, mezzanine, level 1, fourth, fifth and upper roof
   - Expected: `{"v":1,"type":"setup","command":{"kind":"building","name":"Building C","levels":["B3","M","1F","4F","5F","URF"]}}`
   - Got: `{"v":1,"type":"setup","command":{"kind":"building","name":"Building C","levels":["B3","M","1F","2F","3F","4F","5F","URF"]}}`
14. **[setup.boards]** each SMDB feeds 4 DBs
   - Expected: `{"v":1,"type":"setup","command":{"kind":"boards","groups":[{"type":"DB","count":4,"basis":"parent","under":"SMDB"}]}}`
   - Got: `{"v":1,"type":"setup","command":{"kind":"boards","groups":[{"type":"SMDB","count":4,"basis":"parent","under":"SMDB"}]}}`
15. **[setup.jobFolder]** setup job flder using Hospitality tmplt
   - Expected: `{"v":1,"type":"setup","command":{"kind":"jobFolder","template":"Hospitality"}}`
   - Got: `{"v":1,"type":"setup","command":{"kind":"jobFolder","template":"Hospitality tmplt"}}`
