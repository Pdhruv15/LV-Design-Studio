# Offline Command Model Fine-Tuned Report

**Result: FAIL** (pass mark: overall >= 95%, every class >= 90%, refusals 100%).

The fine-tuned adapter missed the pass mark; inspect failures for the next round.

## Summary

| Metric | Result |
|---|---|
| Overall exact match | 884 / 950 (93%) |
| Loose / hand-checked lines (`review.md`) | 152 / 180 (84%) |
| Clear / rule-matched lines | 732 / 770 (95%) |
| Must-refuse: exact reason | 123 / 138 (89%) |
| Must-refuse: refused at all | 125 / 138 (91%) |
| Invalid JSON replies | 1 |
| Wrong-but-valid commands | 53 |
| Speed (average / 95th percentile) | 0.58 s / 0.77 s per sentence |

## Worst Three Classes

- **setup.boards**: 78% (45 / 58)
- **setup.building**: 78% (45 / 58)
- **question.list_panels**: 88% (51 / 58)

## Score by Class

| Class | Exact / Total | Score |
|---|---|---|
| setup.projectDetails | 54 / 58 | 93% |
| setup.building | 45 / 58 | 78% |
| setup.boards | 45 / 58 | 78% |
| setup.jobFolder | 56 / 58 | 97% |
| setup.rename.byLevel | 55 / 58 | 95% |
| setup.rename.number | 58 / 58 | 100% |
| setup.rename.one | 58 / 58 | 100% |
| goto | 56 / 58 | 97% |
| question.list_panels | 51 / 58 | 88% |
| question.get_panel | 57 / 58 | 98% |
| question.circuit_results | 57 / 58 | 98% |
| question.project_summary | 56 / 58 | 97% |
| question.run_checks | 57 / 58 | 98% |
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

1. **[setup.projectDetails]** Project Palm Residence, owner Riyadh Group, consultant Atlas Design
   - Expected: `{"v":1,"type":"setup","command":{"kind":"projectDetails","name":"Palm Residence","owner":"Riyadh Group","consultant":"Atlas Design"}}`
   - Got: `{"v":1,"type":"setup","command":{"kind":"projectDetails","name":"Palm Residence","owner":"R Riyadh Group","consultant":"Atlas Design"}}`
2. **[setup.building]** Tower 1 with B2, B1, LG, GF, M, FF, SF, RF, URF
   - Expected: `{"v":1,"type":"setup","command":{"kind":"building","name":"Tower 1","levels":["B2","B1","LG","GF","M","1F","2F","RF","URF"]}}`
   - Got: `invalid JSON ({"v":1,"type":"setup","command":{"kind":"building","name":"Tower 1","levels":["B2","B1","LG","GF","M","1F","2F","3F","4F","5F","6F","7F","8F","9F","10F","11F",")`
3. **[setup.boards]** One SMDB and 2 DBs per floor, ground to roof
   - Expected: `{"v":1,"type":"setup","command":{"kind":"boards","groups":[{"type":"SMDB","count":1,"basis":"floor","floors":{"from":"GF","to":"RF"}},{"type":"DB","count":2,"basis":"floor","under":"SMDB","floors":{"from":"GF","to":"RF"}}]}}`
   - Got: `{"v":1,"type":"setup","command":{"kind":"boards","groups":[{"type":"SMDB","count":1,"basis":"floor","floors":{"from":"GF","to":"RF"}}]}}`
4. **[setup.jobFolder]** create job folder using Commercial High-Rise template
   - Expected: `{"v":1,"type":"setup","command":{"kind":"jobFolder","template":"Commercial High-Rise"}}`
   - Got: `{"v":1,"type":"setup","command":{"kind":"jobFolder","template":"Commercial High-Rite"}}`
5. **[setup.rename.byLevel]** renam all DBs in Bldg Alpha by lvl
   - Expected: `{"v":1,"type":"setup","command":{"kind":"rename","mode":"byLevel","types":["DB"],"building":"Building Alpha"}}`
   - Got: `{"v":1,"type":"setup","command":{"kind":"rename","mode":"byLevel","types":["DB"],"building":"Bldg Alpha"}}`
6. **[goto]** go to rooftop signage SLD
   - Expected: `{"v":1,"type":"goto","words":["rooftop","signage"],"view":"sld"}`
   - Got: `{"v":1,"type":"goto","words":["rooftop","signing","SLD"]}`
7. **[question.list_panels]** which DBs are on the roof?
   - Expected: `{"v":1,"type":"question","question":{"tool":"list_panels","level":"RF","boardType":"DB"}}`
   - Got: `{"v":1,"type":"question","question":{"tool":"list_panels","level":"RF"}}`
8. **[question.get_panel]** shw ckts of EDB-11
   - Expected: `{"v":1,"type":"question","question":{"tool":"get_panel","panel":"EDB-11"}}`
   - Got: `{"v":1,"type":"question","question":{"tool":"circuit_results","panel":"EDB-11"}}`
9. **[question.circuit_results]** ckts undr 16 amps in DB-12
   - Expected: `{"v":1,"type":"question","question":{"tool":"circuit_results","filter":{"field":"currentA","op":"<","value":16},"panel":"DB-12"}}`
   - Got: `{"v":1,"type":"question","question":{"tool":"circuit_results","filter":{"field":"currentA","op":">","value":16},"panel":"DB-12"}}`
10. **[question.project_summary]** max dmnd of proj
   - Expected: `{"v":1,"type":"question","question":{"tool":"project_summary"}}`
   - Got: `{"v":1,"type":"question","question":{"tool":"load_demand","boardType":"DM"}}`
11. **[question.run_checks]** chck the whole proj
   - Expected: `{"v":1,"type":"question","question":{"tool":"run_checks"}}`
   - Got: `{"v":1,"type":"question","question":{"tool":"project_summary"}}`
12. **[question.list_changes]** any edits made tday?
   - Expected: `{"v":1,"type":"question","question":{"tool":"list_changes","since":"today"}}`
   - Got: `{"v":1,"type":"question","question":{"tool":"list_changes","since":"tday"}}`
13. **[refused]** 1600A MDB
   - Expected: `{"v":1,"type":"refused","reason":"engineering-value","message":"I don't choose ratings, cable sizes, breakers or loads. Enter them on the board or circuit."}`
   - Got: `{"v":1,"type":"refused","reason":"too-many","message":"Too many boards (limit is 50). Split this into smaller steps."}`
14. **[setup.projectDetails]** Project Cedar Heights, owner Al Masa Properties, consultant Atlas Design
   - Expected: `{"v":1,"type":"setup","command":{"kind":"projectDetails","name":"Cedar Heights","owner":"Al Masa Properties","consultant":"Atlas Design"}}`
   - Got: `{"v":1,"type":"setup","command":{"kind":"projectDetails","name":"Project Cedar Heights","owner":"Al Masa Properties","consultant":"Atlas Design"}}`
15. **[setup.building]** Add Building C with B3, mezzanine, level 1, fourth, fifth and upper roof
   - Expected: `{"v":1,"type":"setup","command":{"kind":"building","name":"Building C","levels":["B3","M","1F","4F","5F","URF"]}}`
   - Got: `{"v":1,"type":"setup","command":{"kind":"building","name":"Building C","levels":["B3","M","1F","2F","3F","4F","5F","URF"]}}`
