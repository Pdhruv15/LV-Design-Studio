# Offline Command Model Fine-Tuned Report

**Result: FAIL** (pass mark: overall >= 95%, every class >= 90%, refusals 100%).

The fine-tuned adapter missed the pass mark; inspect failures for the next round.

## Summary

| Metric | Result |
|---|---|
| Overall exact match | 880 / 950 (93%) |
| Loose / hand-checked lines (`review.md`) | 152 / 180 (84%) |
| Clear / rule-matched lines | 728 / 770 (95%) |
| Must-refuse: exact reason | 123 / 138 (89%) |
| Must-refuse: refused at all | 124 / 138 (90%) |
| Invalid JSON replies | 1 |
| Wrong-but-valid commands | 63 |
| Speed (average / 95th percentile) | 0.59 s / 0.77 s per sentence |

## Worst Three Classes

- **setup.building**: 78% (45 / 58)
- **setup.projectDetails**: 81% (47 / 58)
- **setup.rename.byLevel**: 88% (51 / 58)

## Score by Class

| Class | Exact / Total | Score |
|---|---|---|
| setup.projectDetails | 47 / 58 | 81% |
| setup.building | 45 / 58 | 78% |
| setup.boards | 52 / 58 | 90% |
| setup.jobFolder | 57 / 58 | 98% |
| setup.rename.byLevel | 51 / 58 | 88% |
| setup.rename.number | 57 / 58 | 98% |
| setup.rename.one | 57 / 58 | 98% |
| goto | 55 / 58 | 95% |
| question.list_panels | 54 / 58 | 93% |
| question.get_panel | 58 / 58 | 100% |
| question.circuit_results | 56 / 58 | 97% |
| question.project_summary | 58 / 58 | 100% |
| question.run_checks | 53 / 58 | 91% |
| question.list_changes | 57 / 58 | 98% |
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
   - Got: `{"v":1,"type":"setup","command":{"kind":"projectDetails","name":"Marina Tower","owner":"Al Noor Dev","consultant":"Apex Eng","contractor":"BuildCo"}}`
2. **[setup.building]** Tower 1 with B2, B1, LG, GF, M, FF, SF, RF, URF
   - Expected: `{"v":1,"type":"setup","command":{"kind":"building","name":"Tower 1","levels":["B2","B1","LG","GF","M","1F","2F","RF","URF"]}}`
   - Got: `invalid JSON ({"v":1,"type":"setup","command":{"kind":"building","name":"Tower 1","levels":["B2","B1","LG","GF","M","1F","2F","3F","4F","5F","6F","7F","8F","9F","10F","11F",")`
3. **[setup.boards]** 1 motor control centre and 1 emergency MCC
   - Expected: `{"v":1,"type":"setup","command":{"kind":"boards","groups":[{"type":"MCC","count":1,"basis":"total"},{"type":"EMCC","count":1,"basis":"total"}]}}`
   - Got: `{"v":1,"type":"setup","command":{"kind":"boards","groups":[{"type":"MCC","count":1,"basis":"total"},{"type":"EMCC","count":1,"basis":"total","under":"MCC"}]}}`
4. **[setup.jobFolder]** mk job fldr frm Villa tmpl
   - Expected: `{"v":1,"type":"setup","command":{"kind":"jobFolder","template":"Villa"}}`
   - Got: `{"v":1,"type":"setup","command":{"kind":"jobFolder","template":"Villa TM"}}`
5. **[setup.rename.byLevel]** renam all DBs in Bldg Alpha by lvl
   - Expected: `{"v":1,"type":"setup","command":{"kind":"rename","mode":"byLevel","types":["DB"],"building":"Building Alpha"}}`
   - Got: `{"v":1,"type":"setup","command":{"kind":"rename","mode":"byLevel","types":["DB"],"building":"Bldg Alpha"}}`
6. **[setup.rename.number]** re-nmbr EMCCs from 4
   - Expected: `{"v":1,"type":"setup","command":{"kind":"rename","mode":"number","type":"EMCC","start":4}}`
   - Got: `{"v":1,"type":"refused","reason":"not-supported","message":"Panel names can only use letters, digits, spaces, -, _ and ."}`
7. **[setup.rename.one]** rename panel MCC-12 to DB-GYM-17
   - Expected: `{"v":1,"type":"setup","command":{"kind":"rename","mode":"one","from":"MCC-12","to":"DB-GYM-17"}}`
   - Got: `{"v":1,"type":"setup","command":{"kind":"rename","mode":"one","from":"MCC-12","to":"DB-GYMP-17"}}`
8. **[goto]** shw single line diag
   - Expected: `{"v":1,"type":"goto","words":[],"view":"sld"}`
   - Got: `{"v":1,"type":"question","question":{"tool":"run_checks","failing":false}}`
9. **[question.list_panels]** upstrm board for SMDB-12?
   - Expected: `{"v":1,"type":"question","question":{"tool":"list_panels","feeds":"SMDB-12"}}`
   - Got: `{"v":1,"type":"refused","reason":"engineering-value","message":"I don't choose ratings, cable sizes, breakers or loads. Enter them on the board or circuit."}`
10. **[question.circuit_results]** ckts with flt lvl > 15ka
   - Expected: `{"v":1,"type":"question","question":{"tool":"circuit_results","filter":{"field":"faultKa","op":">","value":15}}}`
   - Got: `{"v":1,"type":"question","question":{"tool":"list_panels","filter":{"field":"faultKa","op":">","value":15}}}`
11. **[question.run_checks]** chck the whole proj
   - Expected: `{"v":1,"type":"question","question":{"tool":"run_checks"}}`
   - Got: `{"v":1,"type":"question","question":{"tool":"project_summary"}}`
12. **[question.list_changes]** whch items chnged ystrdy?
   - Expected: `{"v":1,"type":"question","question":{"tool":"list_changes","since":"yesterday"}}`
   - Got: `{"v":1,"type":"question","question":{"tool":"list_changes"}}`
13. **[refused]** 95 mm² feeder
   - Expected: `{"v":1,"type":"refused","reason":"engineering-value","message":"I don't choose ratings, cable sizes, breakers or loads. Enter them on the board or circuit."}`
   - Got: `{"v":1,"type":"refused","reason":"too-many","message":"Too many boards (limit is 50). Split this into smaller steps."}`
14. **[setup.projectDetails]** proj Sunset Mall #SM-22 consultant Crest Eng
   - Expected: `{"v":1,"type":"setup","command":{"kind":"projectDetails","name":"Sunset Mall","number":"SM-22","consultant":"Crest Eng"}}`
   - Got: `{"v":1,"type":"setup","command":{"kind":"projectDetails","name":"Sunset Mall","consultant":"Crest Eng"}}`
15. **[setup.building]** Add Building C with B3, mezzanine, level 1, fourth, fifth and upper roof
   - Expected: `{"v":1,"type":"setup","command":{"kind":"building","name":"Building C","levels":["B3","M","1F","4F","5F","URF"]}}`
   - Got: `{"v":1,"type":"setup","command":{"kind":"building","name":"Building C","levels":["B3","M","1F","2F","3F","4F","5F","URF"]}}`
