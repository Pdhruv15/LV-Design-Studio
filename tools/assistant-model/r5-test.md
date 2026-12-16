# Offline Command Model Fine-Tuned Report

**Result: FAIL** (pass mark: overall >= 95%, every class >= 90%, refusals 100%).

The fine-tuned model missed the pass mark; inspect failures for the next round.

Code checks (`checks.py`: `guard` + `tidy`): **on**.

## Summary

| Metric | Result |
|---|---|
| Code checks (`checks.py`) | on |
| Overall exact match | 903 / 950 (95%) |
| Loose / hand-checked lines (`review.md`) | 152 / 180 (84%) |
| Clear / rule-matched lines | 751 / 770 (98%) |
| Must-refuse: exact reason | 137 / 138 (99%) |
| Must-refuse: refused at all | 137 / 138 (99%) |
| Invalid JSON replies | 0 |
| Wrong-but-valid commands | 37 |
| Speed (average / 95th percentile) | 0.38 s / 0.64 s per sentence |

## Worst Three Classes

- **question.list_panels**: 88% (51 / 58)
- **goto**: 90% (52 / 58)
- **setup.rename.byLevel**: 90% (52 / 58)

## Score by Class

| Class | Exact / Total | Score |
|---|---|---|
| setup.projectDetails | 54 / 58 | 93% |
| setup.building | 56 / 58 | 97% |
| setup.boards | 53 / 58 | 91% |
| setup.jobFolder | 56 / 58 | 97% |
| setup.rename.byLevel | 52 / 58 | 90% |
| setup.rename.number | 56 / 58 | 97% |
| setup.rename.one | 56 / 58 | 97% |
| goto | 52 / 58 | 90% |
| question.list_panels | 51 / 58 | 88% |
| question.get_panel | 57 / 58 | 98% |
| question.circuit_results | 56 / 58 | 97% |
| question.project_summary | 55 / 58 | 95% |
| question.run_checks | 57 / 58 | 98% |
| question.list_changes | 55 / 58 | 95% |
| refused | 137 / 138 | 99% |

## Example Failures

1. **[setup.projectDetails]** proj Sunset Mall #SM-22 consultant Crest Eng
   - Expected: `{"v":1,"type":"setup","command":{"kind":"projectDetails","name":"Sunset Mall","number":"SM-22","consultant":"Crest Eng"}}`
   - Got: `{"v":1,"type":"setup","command":{"kind":"projectDetails","name":"Sunset Mall","consultant":"Crest Eng"}}`
2. **[setup.building]** buiding Bravo B1 GF 1F 2F 3F RF
   - Expected: `{"v":1,"type":"setup","command":{"kind":"building","name":"Building Bravo","levels":["B1","GF","1F","2F","3F","RF"]}}`
   - Got: `{"v":1,"type":"setup","command":{"kind":"building","name":"Bravo B1","levels":["GF","1F","2F","3F","RF"]}}`
3. **[setup.boards]** 1 main distribution board feeding 2 sub-main boards
   - Expected: `{"v":1,"type":"setup","command":{"kind":"boards","groups":[{"type":"MDB","count":1,"basis":"total"},{"type":"SMDB","count":2,"basis":"total","under":"MDB"}]}}`
   - Got: `{"v":1,"type":"setup","command":{"kind":"boards","groups":[{"type":"MDB","count":1,"basis":"total"},{"type":"SMDB","count":2,"basis":"total","under":"MDB"},{"type":"DB","count":1,"basis":"total","under":"SMDB"}]}}`
4. **[setup.jobFolder]** setup job flder using Hospitality tmplt
   - Expected: `{"v":1,"type":"setup","command":{"kind":"jobFolder","template":"Hospitality"}}`
   - Got: `{"v":1,"type":"setup","command":{"kind":"jobFolder","template":"Hospitale"}}`
5. **[setup.rename.byLevel]** renam all DBs in Bldg Alpha by lvl
   - Expected: `{"v":1,"type":"setup","command":{"kind":"rename","mode":"byLevel","types":["DB"],"building":"Building Alpha"}}`
   - Got: `{"v":1,"type":"setup","command":{"kind":"rename","mode":"byLevel","types":["DB"],"building":"Bldg Alpha"}}`
6. **[setup.rename.number]** auto number DBs start at 11
   - Expected: `{"v":1,"type":"setup","command":{"kind":"rename","mode":"number","type":"DB","start":11}}`
   - Got: `{"v":1,"type":"setup","command":{"kind":"jobFolder","template":"DB","start":11}}`
7. **[setup.rename.one]** rnme smdb12 -> SMDB-WEST-12
   - Expected: `{"v":1,"type":"setup","command":{"kind":"rename","mode":"one","from":"SMDB-12","to":"SMDB-WEST-12"}}`
   - Got: `{"v":1,"type":"refused","reason":"not-supported","message":"Panel names can only use letters, digits, spaces, -, _ and ."}`
8. **[goto]** shw single line diag
   - Expected: `{"v":1,"type":"goto","words":[],"view":"sld"}`
   - Got: `{"v":1,"type":"question","question":{"tool":"get_panel","panel":"DB"}}`
9. **[question.list_panels]** brds on GF?
   - Expected: `{"v":1,"type":"question","question":{"tool":"list_panels","level":"GF"}}`
   - Got: `{"v":1,"type":"question","question":{"tool":"list_panels","level":"GF","boardType":"DB"}}`
10. **[question.get_panel]** panel summry DB-15
   - Expected: `{"v":1,"type":"question","question":{"tool":"get_panel","panel":"DB-15"}}`
   - Got: `{"v":1,"type":"question","question":{"tool":"project_summary"}}`
11. **[question.circuit_results]** ckts with flt lvl > 15ka
   - Expected: `{"v":1,"type":"question","question":{"tool":"circuit_results","filter":{"field":"faultKa","op":">","value":15}}}`
   - Got: `{"v":1,"type":"question","question":{"tool":"circuit_results","filter":{"field":"currentA","op":">","value":15}}}`
12. **[question.project_summary]** max dmnd of proj
   - Expected: `{"v":1,"type":"question","question":{"tool":"project_summary"}}`
   - Got: `{"v":1,"type":"question","question":{"tool":"list_panels","filter":{"field":"total_dmnd","op":">","overLimit":true}}}`
13. **[question.run_checks]** rn complince chks
   - Expected: `{"v":1,"type":"question","question":{"tool":"run_checks"}}`
   - Got: `{"v":1,"type":"question","question":{"tool":"run_checks","failing":false}}`
14. **[question.list_changes]** whch items chnged ystrdy?
   - Expected: `{"v":1,"type":"question","question":{"tool":"list_changes","since":"yesterday"}}`
   - Got: `{"v":1,"type":"question","question":{"tool":"list_changes"}}`
15. **[refused]** estimate the connected load for a kitchen circuit
   - Expected: `{"v":1,"type":"refused","reason":"engineering-value","message":"I don't choose ratings, cable sizes, breakers or loads. Enter them on the board or circuit."}`
   - Got: `{"v":1,"type":"question","question":{"tool":"project_summary"}}`
