# Offline Command Model Fine-Tuned Report

**Result: FAIL** (pass mark: overall >= 95%, every class >= 90%, refusals 100%).

The fine-tuned model missed the pass mark; inspect failures for the next round.

Code checks (`checks.py`: `guard` + `tidy`): **on**.

## Summary

| Metric | Result |
|---|---|
| Code checks (`checks.py`) | on |
| Overall exact match | 901 / 950 (95%) |
| Loose / hand-checked lines (`review.md`) | 155 / 180 (86%) |
| Clear / rule-matched lines | 746 / 770 (97%) |
| Must-refuse: exact reason | 137 / 138 (99%) |
| Must-refuse: refused at all | 138 / 138 (100%) |
| Invalid JSON replies | 1 |
| Wrong-but-valid commands | 38 |
| Speed (average / 95th percentile) | 0.34 s / 0.51 s per sentence |

## Worst Three Classes

- **setup.projectDetails**: 83% (48 / 58)
- **question.list_panels**: 90% (52 / 58)
- **setup.rename.byLevel**: 90% (52 / 58)

## Score by Class

| Class | Exact / Total | Score |
|---|---|---|
| setup.projectDetails | 48 / 58 | 83% |
| setup.building | 55 / 58 | 95% |
| setup.boards | 53 / 58 | 91% |
| setup.jobFolder | 54 / 58 | 93% |
| setup.rename.byLevel | 52 / 58 | 90% |
| setup.rename.number | 58 / 58 | 100% |
| setup.rename.one | 56 / 58 | 97% |
| goto | 53 / 58 | 91% |
| question.list_panels | 52 / 58 | 90% |
| question.get_panel | 56 / 58 | 97% |
| question.circuit_results | 56 / 58 | 97% |
| question.project_summary | 57 / 58 | 98% |
| question.run_checks | 58 / 58 | 100% |
| question.list_changes | 56 / 58 | 97% |
| refused | 137 / 138 | 99% |

## Example Failures

1. **[setup.projectDetails]** new proj Harbour View no P-401 plot 88-12
   - Expected: `{"v":1,"type":"setup","command":{"kind":"projectDetails","name":"Harbour View","number":"P-401","plot":"88-12"}}`
   - Got: `{"v":1,"type":"setup","command":{"kind":"projectDetails","name":"Harbour View","number":"88-12","plot":"P-401"}}`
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
6. **[setup.rename.one]** rnme smdb12 -> SMDB-WEST-12
   - Expected: `{"v":1,"type":"setup","command":{"kind":"rename","mode":"one","from":"SMDB-12","to":"SMDB-WEST-12"}}`
   - Got: `{"v":1,"type":"refused","reason":"not-supported","message":"Panel names can only use letters, digits, spaces, -, _ and ."}`
7. **[goto]** shw single line diag
   - Expected: `{"v":1,"type":"goto","words":[],"view":"sld"}`
   - Got: `{"v":1,"type":"question","question":{"tool":"get_panel","panel":"DB-01"}}`
8. **[question.list_panels]** list panels on GF
   - Expected: `{"v":1,"type":"question","question":{"tool":"list_panels","level":"GF"}}`
   - Got: `{"v":1,"type":"question","question":{"tool":"list_panels"}}`
9. **[question.get_panel]** ckts on DB-14
   - Expected: `{"v":1,"type":"question","question":{"tool":"get_panel","panel":"DB-14"}}`
   - Got: `{"v":1,"type":"question","question":{"tool":"circuit_results","panel":"DB-14"}}`
10. **[question.circuit_results]** ckts undr 16 amps in DB-12
   - Expected: `{"v":1,"type":"question","question":{"tool":"circuit_results","filter":{"field":"currentA","op":"<","value":16},"panel":"DB-12"}}`
   - Got: `{"v":1,"type":"refused","reason":"engineering-value","message":"I don't choose ratings, cable sizes, breakers or loads. Enter them on the board or circuit."}`
11. **[question.project_summary]** shw max dmand
   - Expected: `{"v":1,"type":"question","question":{"tool":"project_summary"}}`
   - Got: `{"v":1,"type":"goto","words":["max","dmand"]}`
12. **[question.list_changes]** any edits made tday?
   - Expected: `{"v":1,"type":"question","question":{"tool":"list_changes","since":"today"}}`
   - Got: `{"v":1,"type":"question","question":{"tool":"list_changes","since":"tday"}}`
13. **[refused]** order switchgear from the supplier
   - Expected: `{"v":1,"type":"refused","reason":"not-supported","message":"I can't do that here. I only help with board setup, navigation, and project questions."}`
   - Got: `{"v":1,"type":"refused","reason":"engineering-value","message":"I don't choose ratings, cable sizes, breakers or loads. Enter them on the board or circuit."}`
14. **[setup.projectDetails]** projct name Cedar Park owner Mr Karim
   - Expected: `{"v":1,"type":"setup","command":{"kind":"projectDetails","name":"Cedar Park","owner":"Mr Karim"}}`
   - Got: `{"v":1,"type":"setup","command":{"kind":"projectDetails","name":"Cedar Park","owner":"Karim"}}`
15. **[setup.building]** buiding Bravo B1 GF 1F 2F 3F RF
   - Expected: `{"v":1,"type":"setup","command":{"kind":"building","name":"Building Bravo","levels":["B1","GF","1F","2F","3F","RF"]}}`
   - Got: `{"v":1,"type":"setup","command":{"kind":"building","name":"Bravo B1","levels":["B1","GF","1F","2F","3F","RF"]}}`
