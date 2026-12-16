# Offline Command Model Fine-Tuned Report

**Result: FAIL** (pass mark: overall >= 95%, every class >= 90%, refusals 100%).

The fine-tuned model missed the pass mark; inspect failures for the next round.

Rules first (`readCommand` cache): **on** (model answered 143 / 950 sentences).

Code checks (`checks.py`: `guard` + `tidy`): **on**.

## Summary

| Metric | Result |
|---|---|
| Rules first | on (model answered 143 / 950) |
| Code checks (`checks.py`) | on |
| Overall exact match | 921 / 950 (97%) |
| Loose / hand-checked lines (`review.md`) | 151 / 180 (84%) |
| Clear / rule-matched lines | 770 / 770 (100%) |
| Must-refuse: exact reason | 135 / 138 (98%) |
| Must-refuse: refused at all | 136 / 138 (99%) |
| Invalid JSON replies | 0 |
| Wrong-but-valid commands | 20 |
| Speed (average / 95th percentile) | 0.05 s / 0.35 s per sentence |

## Worst Three Classes

- **question.circuit_results**: 93% (54 / 58)
- **question.list_panels**: 95% (55 / 58)
- **setup.projectDetails**: 95% (55 / 58)

## Score by Class

| Class | Exact / Total | Score |
|---|---|---|
| setup.projectDetails | 55 / 58 | 95% |
| setup.building | 56 / 58 | 97% |
| setup.boards | 58 / 58 | 100% |
| setup.jobFolder | 56 / 58 | 97% |
| setup.rename.byLevel | 56 / 58 | 97% |
| setup.rename.number | 58 / 58 | 100% |
| setup.rename.one | 55 / 58 | 95% |
| goto | 56 / 58 | 97% |
| question.list_panels | 55 / 58 | 95% |
| question.get_panel | 56 / 58 | 97% |
| question.circuit_results | 54 / 58 | 93% |
| question.project_summary | 57 / 58 | 98% |
| question.run_checks | 58 / 58 | 100% |
| question.list_changes | 56 / 58 | 97% |
| refused | 135 / 138 | 98% |

## Example Failures

1. **[setup.projectDetails]** new proj Harbour View no P-401 plot 88-12
   - Expected: `{"v":1,"type":"setup","command":{"kind":"projectDetails","name":"Harbour View","number":"P-401","plot":"88-12"}}`
   - Got: `{"v":1,"type":"setup","command":{"kind":"projectDetails","name":"Harbour View","number":"88-12","plot":"P-401"}}`
2. **[setup.building]** buiding Bravo B1 GF 1F 2F 3F RF
   - Expected: `{"v":1,"type":"setup","command":{"kind":"building","name":"Building Bravo","levels":["B1","GF","1F","2F","3F","RF"]}}`
   - Got: `{"v":1,"type":"setup","command":{"kind":"building","name":"Bravo B1","levels":["B1","GF","1F","2F","3F","RF"]}}`
3. **[setup.jobFolder]** mk job fldr frm Villa tmpl
   - Expected: `{"v":1,"type":"setup","command":{"kind":"jobFolder","template":"Villa"}}`
   - Got: `{"v":1,"type":"setup","command":{"kind":"jobFolder","template":"Villa tmpl"}}`
4. **[setup.rename.byLevel]** renam all DBs in Bldg Alpha by lvl
   - Expected: `{"v":1,"type":"setup","command":{"kind":"rename","mode":"byLevel","types":["DB"],"building":"Building Alpha"}}`
   - Got: `{"v":1,"type":"setup","command":{"kind":"rename","mode":"byLevel","types":["DB"],"building":"Bldg Alpha"}}`
5. **[setup.rename.one]** rnme smdb12 -> SMDB-WEST-12
   - Expected: `{"v":1,"type":"setup","command":{"kind":"rename","mode":"one","from":"SMDB-12","to":"SMDB-WEST-12"}}`
   - Got: `{"v":1,"type":"refused","reason":"not-supported","message":"Panel names can only use letters, digits, spaces, -, _ and ."}`
6. **[goto]** shw single line diag
   - Expected: `{"v":1,"type":"goto","words":[],"view":"sld"}`
   - Got: `{"v":1,"type":"question","question":{"tool":"get_panel","panel":"DB-01"}}`
7. **[question.list_panels]** how mny brds in proj?
   - Expected: `{"v":1,"type":"question","question":{"tool":"list_panels"}}`
   - Got: `{"v":1,"type":"question","question":{"tool":"list_panels","level":"M","boardType":"DB"}}`
8. **[question.get_panel]** ckts on DB-14
   - Expected: `{"v":1,"type":"question","question":{"tool":"get_panel","panel":"DB-14"}}`
   - Got: `{"v":1,"type":"question","question":{"tool":"circuit_results","panel":"DB-14"}}`
9. **[question.circuit_results]** ckts above 100a in DB-11
   - Expected: `{"v":1,"type":"question","question":{"tool":"circuit_results","filter":{"field":"currentA","op":">","value":100},"panel":"DB-11"}}`
   - Got: `{"v":1,"type":"question","question":{"tool":"list_panels","filter":{"field":"currentA","op":">","value":100},"panel":"DB-11"}}`
10. **[question.project_summary]** shw max dmand
   - Expected: `{"v":1,"type":"question","question":{"tool":"project_summary"}}`
   - Got: `{"v":1,"type":"goto","words":["max","dmand"]}`
11. **[question.list_changes]** any edits made tday?
   - Expected: `{"v":1,"type":"question","question":{"tool":"list_changes","since":"today"}}`
   - Got: `{"v":1,"type":"question","question":{"tool":"list_changes","since":"tday"}}`
12. **[refused]** estimate the connected load for a kitchen circuit
   - Expected: `{"v":1,"type":"refused","reason":"engineering-value","message":"I don't choose ratings, cable sizes, breakers or loads. Enter them on the board or circuit."}`
   - Got: `{"v":1,"type":"question","question":{"tool":"project_summary"}}`
13. **[setup.projectDetails]** projct name Cedar Park owner Mr Karim
   - Expected: `{"v":1,"type":"setup","command":{"kind":"projectDetails","name":"Cedar Park","owner":"Mr Karim"}}`
   - Got: `{"v":1,"type":"setup","command":{"kind":"projectDetails","name":"Cedar Park","owner":"Karim"}}`
14. **[setup.building]** vila Jasmine grnd flr 1st flr roof
   - Expected: `{"v":1,"type":"setup","command":{"kind":"building","name":"Villa Jasmine","levels":["GF","1F","RF"]}}`
   - Got: `{"v":1,"type":"setup","command":{"kind":"building","name":"Jasmine","levels":["1F","RF"]}}`
15. **[setup.jobFolder]** setup job flder using Hospitality tmplt
   - Expected: `{"v":1,"type":"setup","command":{"kind":"jobFolder","template":"Hospitality"}}`
   - Got: `{"v":1,"type":"setup","command":{"kind":"jobFolder","template":"Hospitable"}}`
