# Offline Command Model Fine-Tuned Report

**Result: FAIL** (pass mark: overall >= 95%, every class >= 90%, refusals 100%).

The fine-tuned adapter missed the pass mark; inspect failures for the next round.

## Summary

| Metric | Result |
|---|---|
| Overall exact match | 898 / 950 (95%) |
| Loose / hand-checked lines (`review.md`) | 149 / 180 (83%) |
| Clear / rule-matched lines | 749 / 770 (97%) |
| Must-refuse: exact reason | 129 / 138 (93%) |
| Must-refuse: refused at all | 130 / 138 (94%) |
| Invalid JSON replies | 1 |
| Wrong-but-valid commands | 47 |
| Speed (average / 95th percentile) | 0.60 s / 0.86 s per sentence |

## Worst Three Classes

- **setup.building**: 78% (45 / 58)
- **question.list_panels**: 88% (51 / 58)
- **setup.projectDetails**: 90% (52 / 58)

## Score by Class

| Class | Exact / Total | Score |
|---|---|---|
| setup.projectDetails | 52 / 58 | 90% |
| setup.building | 45 / 58 | 78% |
| setup.boards | 56 / 58 | 97% |
| setup.jobFolder | 55 / 58 | 95% |
| setup.rename.byLevel | 55 / 58 | 95% |
| setup.rename.number | 58 / 58 | 100% |
| setup.rename.one | 58 / 58 | 100% |
| goto | 56 / 58 | 97% |
| question.list_panels | 51 / 58 | 88% |
| question.get_panel | 58 / 58 | 100% |
| question.circuit_results | 57 / 58 | 98% |
| question.project_summary | 56 / 58 | 97% |
| question.run_checks | 56 / 58 | 97% |
| question.list_changes | 56 / 58 | 97% |
| refused | 129 / 138 | 93% |

## Example Failures

1. **[setup.projectDetails]** New project Villa G+1, project no. P2611, plot 123-4567, owner Mr Ahmed
   - Expected: `{"v":1,"type":"setup","command":{"kind":"projectDetails","name":"Villa G+1","number":"P2611","plot":"123-4567","owner":"Mr Ahmed"}}`
   - Got: `{"v":1,"type":"setup","command":{"kind":"projectDetails","name":"Villa G","number":"P2611","plot":"123-4567","owner":"Mr Ahmed"}}`
2. **[setup.building]** Tower 1 with B2, B1, LG, GF, M, FF, SF, RF, URF
   - Expected: `{"v":1,"type":"setup","command":{"kind":"building","name":"Tower 1","levels":["B2","B1","LG","GF","M","1F","2F","RF","URF"]}}`
   - Got: `invalid JSON ({"v":1,"type":"setup","command":{"kind":"building","name":"Tower 1","levels":["B2","B1","LG","GF","M","1F","2F","3F","4F","5F","6F","7F","8F","9F","10F","11F",")`
3. **[setup.boards]** 1 motor control centre and 1 emergency MCC
   - Expected: `{"v":1,"type":"setup","command":{"kind":"boards","groups":[{"type":"MCC","count":1,"basis":"total"},{"type":"EMCC","count":1,"basis":"total"}]}}`
   - Got: `{"v":1,"type":"setup","command":{"kind":"boards","groups":[{"type":"MCC","count":1,"basis":"total"},{"type":"EMCC","count":1,"basis":"total","under":"MCC"}]}}`
4. **[setup.jobFolder]** mk job fldr frm Villa tmpl
   - Expected: `{"v":1,"type":"setup","command":{"kind":"jobFolder","template":"Villa"}}`
   - Got: `{"v":1,"type":"setup","command":{"kind":"jobFolder","template":"Villa tmpl"}}`
5. **[setup.rename.byLevel]** rnme SMDBs by flr
   - Expected: `{"v":1,"type":"setup","command":{"kind":"rename","mode":"byLevel","types":["SMDB"]}}`
   - Got: `{"v":1,"type":"question","question":{"tool":"list_panels","level":"floor","boardType":"SMDB"}}`
6. **[goto]** go to car park load schedule
   - Expected: `{"v":1,"type":"goto","words":["car","park"],"view":"schedule"}`
   - Got: `{"v":1,"type":"goto","words":["car","park","load"],"view":"schedule"}`
7. **[question.list_panels]** brds on GF?
   - Expected: `{"v":1,"type":"question","question":{"tool":"list_panels","level":"GF"}}`
   - Got: `{"v":1,"type":"question","question":{"tool":"list_panels","level":"GF","boardType":"DB"}}`
8. **[question.circuit_results]** ckts undr 16 amps in DB-12
   - Expected: `{"v":1,"type":"question","question":{"tool":"circuit_results","filter":{"field":"currentA","op":"<","value":16},"panel":"DB-12"}}`
   - Got: `{"v":1,"type":"question","question":{"tool":"circuit_results","filter":{"field":"currentA","op":">","value":16},"panel":"DB-12"}}`
9. **[question.project_summary]** max dmnd of proj
   - Expected: `{"v":1,"type":"question","question":{"tool":"project_summary"}}`
   - Got: `{"v":1,"type":"question","question":{"tool":"list_panels","level":"DM","boardType":"MDB"}}`
10. **[question.run_checks]** rn complince chks
   - Expected: `{"v":1,"type":"question","question":{"tool":"run_checks"}}`
   - Got: `{"v":1,"type":"question","question":{"tool":"run_checks","failing":false}}`
11. **[question.list_changes]** any edits made tday?
   - Expected: `{"v":1,"type":"question","question":{"tool":"list_changes","since":"today"}}`
   - Got: `{"v":1,"type":"question","question":{"tool":"list_changes","since":"day"}}`
12. **[refused]** auto-size all submain cables
   - Expected: `{"v":1,"type":"refused","reason":"engineering-value","message":"I don't choose ratings, cable sizes, breakers or loads. Enter them on the board or circuit."}`
   - Got: `{"v":1,"type":"refused","reason":"edit","message":"Delete and move are not supported here."}`
13. **[setup.projectDetails]** new proj Harbour View no P-401 plot 88-12
   - Expected: `{"v":1,"type":"setup","command":{"kind":"projectDetails","name":"Harbour View","number":"P-401","plot":"88-12"}}`
   - Got: `{"v":1,"type":"setup","command":{"kind":"projectDetails","name":"Harbour View","number":"88-12","plot":"P-401"}}`
14. **[setup.building]** Add Building C with B3, mezzanine, level 1, fourth, fifth and upper roof
   - Expected: `{"v":1,"type":"setup","command":{"kind":"building","name":"Building C","levels":["B3","M","1F","4F","5F","URF"]}}`
   - Got: `{"v":1,"type":"setup","command":{"kind":"building","name":"Building C","levels":["B3","M","1F","2F","3F","4F","5F","URF"]}}`
15. **[setup.boards]** 20 DBs under SMDB-01
   - Expected: `{"v":1,"type":"setup","command":{"kind":"boards","groups":[{"type":"DB","count":20,"basis":"total","under":"SMDB-01"}]}}`
   - Got: `{"v":1,"type":"refused","reason":"too-many","message":"Limit is 50 boards per command."}`
