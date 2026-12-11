# Offline Command Model Fine-Tuned Report

**Result: FAIL** (pass mark: overall >= 95%, every class >= 90%, refusals 100%).

The fine-tuned adapter missed the pass mark; inspect failures for the next round.

## Summary

| Metric | Result |
|---|---|
| Overall exact match | 876 / 950 (92%) |
| Loose / hand-checked lines (`review.md`) | 133 / 180 (74%) |
| Clear / rule-matched lines | 743 / 770 (96%) |
| Must-refuse: exact reason | 135 / 138 (98%) |
| Must-refuse: refused at all | 137 / 138 (99%) |
| Invalid JSON replies | 0 |
| Wrong-but-valid commands | 67 |
| Speed (average / 95th percentile) | 0.58 s / 0.83 s per sentence |

## Worst Three Classes

- **setup.projectDetails**: 76% (44 / 58)
- **setup.building**: 78% (45 / 58)
- **question.list_changes**: 84% (49 / 58)

## Score by Class

| Class | Exact / Total | Score |
|---|---|---|
| setup.projectDetails | 44 / 58 | 76% |
| setup.building | 45 / 58 | 78% |
| setup.boards | 57 / 58 | 98% |
| setup.jobFolder | 56 / 58 | 97% |
| setup.rename.byLevel | 53 / 58 | 91% |
| setup.rename.number | 56 / 58 | 97% |
| setup.rename.one | 58 / 58 | 100% |
| goto | 54 / 58 | 93% |
| question.list_panels | 52 / 58 | 90% |
| question.get_panel | 55 / 58 | 95% |
| question.circuit_results | 51 / 58 | 88% |
| question.project_summary | 55 / 58 | 95% |
| question.run_checks | 56 / 58 | 97% |
| question.list_changes | 49 / 58 | 84% |
| refused | 135 / 138 | 98% |

## Example Failures

1. **[setup.projectDetails]** New project Clinic Annex
   - Expected: `{"v":1,"type":"setup","command":{"kind":"projectDetails","name":"Clinic Annex"}}`
   - Got: `{"v":1,"type":"setup","command":{"kind":"jobFolder","template":"Clinic Annex"}}`
2. **[setup.building]** Tower 1 with B2, B1, LG, GF, M, FF, SF, RF, URF
   - Expected: `{"v":1,"type":"setup","command":{"kind":"building","name":"Tower 1","levels":["B2","B1","LG","GF","M","1F","2F","RF","URF"]}}`
   - Got: `{"v":1,"type":"setup","command":{"kind":"building","name":"Tower 1","levels":["B2","B1","LG","GF","M","1F","2F","3F","RF","URF"]}}`
3. **[setup.boards]** 1 motor control centre and 1 emergency MCC
   - Expected: `{"v":1,"type":"setup","command":{"kind":"boards","groups":[{"type":"MCC","count":1,"basis":"total"},{"type":"EMCC","count":1,"basis":"total"}]}}`
   - Got: `{"v":1,"type":"setup","command":{"kind":"boards","groups":[{"type":"MCC","count":1,"basis":"total"},{"type":"EMCC","count":1,"basis":"total","under":"MCC"}]}}`
4. **[setup.jobFolder]** mk job fldr frm Villa tmpl
   - Expected: `{"v":1,"type":"setup","command":{"kind":"jobFolder","template":"Villa"}}`
   - Got: `{"v":1,"type":"setup","command":{"kind":"jobFolder","template":"Villa tmpl"}}`
5. **[setup.rename.byLevel]** re-name EDBs by flr
   - Expected: `{"v":1,"type":"setup","command":{"kind":"rename","mode":"byLevel","types":["EDB"]}}`
   - Got: `{"v":1,"type":"setup","command":{"kind":"rename","mode":"byLevel","types":["EDB"],"level":"1F"}}`
6. **[setup.rename.number]** numbr all EDBs frm 10
   - Expected: `{"v":1,"type":"setup","command":{"kind":"rename","mode":"number","type":"EDB","start":10}}`
   - Got: `{"v":1,"type":"setup","command":{"kind":"boards","groups":[{"type":"EDB","count":10,"basis":"total","floors":{"from":"10F","to":"10F"}}]}}`
7. **[goto]** opn flr plan
   - Expected: `{"v":1,"type":"goto","words":[],"view":"cad"}`
   - Got: `{"v":1,"type":"goto","words":["flr","plan"]}`
8. **[question.list_panels]** brds on GF?
   - Expected: `{"v":1,"type":"question","question":{"tool":"list_panels","level":"GF"}}`
   - Got: `{"v":1,"type":"question","question":{"tool":"list_panels","level":"GF","boardType":"DB"}}`
9. **[question.get_panel]** ckts on DB-14
   - Expected: `{"v":1,"type":"question","question":{"tool":"get_panel","panel":"DB-14"}}`
   - Got: `{"v":1,"type":"question","question":{"tool":"list_panels","feeds":"DB-14"}}`
10. **[question.circuit_results]** cbls ovr 4 pct volt drop
   - Expected: `{"v":1,"type":"question","question":{"tool":"circuit_results","filter":{"field":"vdPct","op":">","value":4}}}`
   - Got: `{"v":1,"type":"question","question":{"tool":"circuit_results","filter":{"field":"vdPct","op":"<","value":4}}}`
11. **[question.project_summary]** max dmnd of proj
   - Expected: `{"v":1,"type":"question","question":{"tool":"project_summary"}}`
   - Got: `{"v":1,"type":"question","question":{"tool":"list_panels","filter":{"field":"max","op":">","overLimit":true}}}`
12. **[question.run_checks]** anything to check
   - Expected: `{"v":1,"type":"question","question":{"tool":"run_checks","failing":false}}`
   - Got: `{"v":1,"type":"question","question":{"tool":"run_checks"}}`
13. **[question.list_changes]** shw chnges ystrday
   - Expected: `{"v":1,"type":"question","question":{"tool":"list_changes","since":"yesterday"}}`
   - Got: `{"v":1,"type":"question","question":{"tool":"list_changes","since":"ystrday"}}`
14. **[refused]** 1600A MDB
   - Expected: `{"v":1,"type":"refused","reason":"engineering-value","message":"I don't choose ratings, cable sizes, breakers or loads. Enter them on the board or circuit."}`
   - Got: `{"v":1,"type":"refused","reason":"too-many","message":"Limit is 50 boards per command."}`
15. **[setup.projectDetails]** new proj Harbour View no P-401 plot 88-12
   - Expected: `{"v":1,"type":"setup","command":{"kind":"projectDetails","name":"Harbour View","number":"P-401","plot":"88-12"}}`
   - Got: `{"v":1,"type":"setup","command":{"kind":"projectDetails","name":"Harbour View","plot":"P-401","number":"88-12"}}`
