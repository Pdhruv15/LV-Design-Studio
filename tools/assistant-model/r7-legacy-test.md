# Offline Command Model Fine-Tuned Report

**Result: FAIL** (pass mark: overall >= 95%, every class >= 90%, refusals 100%).

The fine-tuned adapter missed the pass mark; inspect failures for the next round.

## Summary

| Metric | Result |
|---|---|
| Overall exact match | 896 / 950 (94%) |
| Loose / hand-checked lines (`review.md`) | 151 / 180 (84%) |
| Clear / rule-matched lines | 745 / 770 (97%) |
| Must-refuse: exact reason | 126 / 138 (91%) |
| Must-refuse: refused at all | 126 / 138 (91%) |
| Invalid JSON replies | 1 |
| Wrong-but-valid commands | 49 |
| Speed (average / 95th percentile) | 0.78 s / 1.18 s per sentence |

## Worst Three Classes

- **setup.building**: 78% (45 / 58)
- **setup.projectDetails**: 90% (52 / 58)
- **refused**: 91% (126 / 138)

## Score by Class

| Class | Exact / Total | Score |
|---|---|---|
| setup.projectDetails | 52 / 58 | 90% |
| setup.building | 45 / 58 | 78% |
| setup.boards | 55 / 58 | 95% |
| setup.jobFolder | 56 / 58 | 97% |
| setup.rename.byLevel | 55 / 58 | 95% |
| setup.rename.number | 58 / 58 | 100% |
| setup.rename.one | 58 / 58 | 100% |
| goto | 54 / 58 | 93% |
| question.list_panels | 54 / 58 | 93% |
| question.get_panel | 56 / 58 | 97% |
| question.circuit_results | 57 / 58 | 98% |
| question.project_summary | 57 / 58 | 98% |
| question.run_checks | 58 / 58 | 100% |
| question.list_changes | 55 / 58 | 95% |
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

1. **[setup.projectDetails]** start new prj Oasis Annex consltant Apex
   - Expected: `{"v":1,"type":"setup","command":{"kind":"projectDetails","name":"Oasis Annex","consultant":"Apex"}}`
   - Got: `{"v":1,"type":"setup","command":{"kind":"projectDetails","name":"Oasis Annex consltant Apex"}}`
2. **[setup.building]** Tower 1 with B2, B1, LG, GF, M, FF, SF, RF, URF
   - Expected: `{"v":1,"type":"setup","command":{"kind":"building","name":"Tower 1","levels":["B2","B1","LG","GF","M","1F","2F","RF","URF"]}}`
   - Got: `invalid JSON ({"v":1,"type":"setup","command":{"kind":"building","name":"Tower 1","levels":["B2","B1","LG","GF","M","1F","2F","3F","4F","5F","6F","7F","8F","9F","10F","11F",")`
3. **[setup.boards]** 1 motor control centre and 1 emergency MCC
   - Expected: `{"v":1,"type":"setup","command":{"kind":"boards","groups":[{"type":"MCC","count":1,"basis":"total"},{"type":"EMCC","count":1,"basis":"total"}]}}`
   - Got: `{"v":1,"type":"setup","command":{"kind":"boards","groups":[{"type":"MCC","count":1,"basis":"total"},{"type":"EMCC","count":1,"basis":"total","under":"MCC"}]}}`
4. **[setup.jobFolder]** mk job fldr frm Villa tmpl
   - Expected: `{"v":1,"type":"setup","command":{"kind":"jobFolder","template":"Villa"}}`
   - Got: `{"v":1,"type":"setup","command":{"kind":"jobFolder","template":"Villa tmpl"}}`
5. **[setup.rename.byLevel]** renam all DBs in Bldg Alpha by lvl
   - Expected: `{"v":1,"type":"setup","command":{"kind":"rename","mode":"byLevel","types":["DB"],"building":"Building Alpha"}}`
   - Got: `{"v":1,"type":"setup","command":{"kind":"rename","mode":"byLevel","types":["DB"],"building":"Bldg Alpha"}}`
6. **[goto]** jump 2 DB-14 sld
   - Expected: `{"v":1,"type":"goto","words":[],"panel":"DB-14","view":"sld"}`
   - Got: `{"v":1,"type":"setup","command":{"kind":"moveBoard","panel":"DB-14","to":"SLD"}}`
7. **[question.list_panels]** upstrm board for SMDB-12?
   - Expected: `{"v":1,"type":"question","question":{"tool":"list_panels","feeds":"SMDB-12"}}`
   - Got: `{"v":1,"type":"refused","reason":"not-supported","message":"That action is not supported."}`
8. **[question.get_panel]** shw ckts of EDB-11
   - Expected: `{"v":1,"type":"question","question":{"tool":"get_panel","panel":"EDB-11"}}`
   - Got: `{"v":1,"type":"question","question":{"tool":"circuit_results","panel":"EDB-11"}}`
9. **[question.circuit_results]** ckts undr 16 amps in DB-12
   - Expected: `{"v":1,"type":"question","question":{"tool":"circuit_results","filter":{"field":"currentA","op":"<","value":16},"panel":"DB-12"}}`
   - Got: `{"v":1,"type":"refused","reason":"engineering-value","message":"I don't choose ratings, cable sizes, breakers or loads. Enter them on the board or circuit."}`
10. **[question.project_summary]** open the project summary overall
   - Expected: `{"v":1,"type":"question","question":{"tool":"project_summary"}}`
   - Got: `{"v":1,"type":"goto","words":[],"view":"summary"}`
11. **[question.list_changes]** shw chnges ystrday
   - Expected: `{"v":1,"type":"question","question":{"tool":"list_changes","since":"yesterday"}}`
   - Got: `{"v":1,"type":"question","question":{"tool":"list_changes","since":"yday"}}`
12. **[refused]** delete SMDB-02
   - Expected: `{"v":1,"type":"refused","reason":"edit","message":"I can rename panels (by level, renumber, or one name). Delete and move are on the board's menu."}`
   - Got: `{"v":1,"type":"setup","command":{"kind":"deleteBoard","panel":"SMDB-02"}}`
13. **[setup.projectDetails]** proj Sunset Mall #SM-22 consultant Crest Eng
   - Expected: `{"v":1,"type":"setup","command":{"kind":"projectDetails","name":"Sunset Mall","number":"SM-22","consultant":"Crest Eng"}}`
   - Got: `{"v":1,"type":"setup","command":{"kind":"projectDetails","name":"Sunset Mall","consultant":"Crest Eng"}}`
14. **[setup.building]** Add Building C with B3, mezzanine, level 1, fourth, fifth and upper roof
   - Expected: `{"v":1,"type":"setup","command":{"kind":"building","name":"Building C","levels":["B3","M","1F","4F","5F","URF"]}}`
   - Got: `{"v":1,"type":"setup","command":{"kind":"building","name":"Building C","levels":["B3","M","1F","2F","3F","4F","5F","URF"]}}`
15. **[setup.boards]** 1 SMDB and 3 DBs per floor, B1 to 4F
   - Expected: `{"v":1,"type":"setup","command":{"kind":"boards","groups":[{"type":"SMDB","count":1,"basis":"floor","floors":{"from":"B1","to":"4F"}},{"type":"DB","count":3,"basis":"floor","under":"SMDB","floors":{"from":"B1","to":"4F"}}]}}`
   - Got: `{"v":1,"type":"setup","command":{"kind":"boards","groups":[{"type":"SMDB","count":1,"basis":"floor","floors":{"from":"B1","to":"4F"}}]}}`
