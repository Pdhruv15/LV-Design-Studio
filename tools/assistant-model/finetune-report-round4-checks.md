# Offline Command Model Fine-Tuned Report

**Result: FAIL** (pass mark: overall >= 95%, every class >= 90%, refusals 100%).

The fine-tuned adapter missed the pass mark; inspect failures for the next round.

Code checks (`checks.py`: `guard` + `tidy`): **on**.

## Summary

| Metric | Result |
|---|---|
| Code checks (`checks.py`) | on |
| Overall exact match | 905 / 950 (95%) |
| Loose / hand-checked lines (`review.md`) | 156 / 180 (87%) |
| Clear / rule-matched lines | 749 / 770 (97%) |
| Must-refuse: exact reason | 137 / 138 (99%) |
| Must-refuse: refused at all | 138 / 138 (100%) |
| Invalid JSON replies | 1 |
| Wrong-but-valid commands | 30 |
| Speed (average / 95th percentile) | 0.51 s / 0.80 s per sentence |

## Worst Three Classes

- **setup.building**: 81% (47 / 58)
- **setup.rename.one**: 84% (49 / 58)
- **goto**: 93% (54 / 58)

## Score by Class

| Class | Exact / Total | Score |
|---|---|---|
| setup.projectDetails | 56 / 58 | 97% |
| setup.building | 47 / 58 | 81% |
| setup.boards | 55 / 58 | 95% |
| setup.jobFolder | 58 / 58 | 100% |
| setup.rename.byLevel | 54 / 58 | 93% |
| setup.rename.number | 58 / 58 | 100% |
| setup.rename.one | 49 / 58 | 84% |
| goto | 54 / 58 | 93% |
| question.list_panels | 56 / 58 | 97% |
| question.get_panel | 56 / 58 | 97% |
| question.circuit_results | 57 / 58 | 98% |
| question.project_summary | 58 / 58 | 100% |
| question.run_checks | 54 / 58 | 93% |
| question.list_changes | 56 / 58 | 97% |
| refused | 137 / 138 | 99% |

## Example Failures

1. **[setup.projectDetails]** Project Cedar Heights, owner Al Masa Properties, consultant Atlas Design
   - Expected: `{"v":1,"type":"setup","command":{"kind":"projectDetails","name":"Cedar Heights","owner":"Al Masa Properties","consultant":"Atlas Design"}}`
   - Got: `{"v":1,"type":"setup","command":{"kind":"projectDetails","name":"Project Cedar Heights","owner":"Al Masa Properties","consultant":"Atlas Design"}}`
2. **[setup.building]** Tower 1 with B2, B1, LG, GF, M, FF, SF, RF, URF
   - Expected: `{"v":1,"type":"setup","command":{"kind":"building","name":"Tower 1","levels":["B2","B1","LG","GF","M","1F","2F","RF","URF"]}}`
   - Got: `invalid JSON ({"v":1,"type":"setup","command":{"kind":"building","name":"Tower 1","levels":["B2","B1","LG","GF","M","1F","2F","3F","4F","5F","6F","7F","8F","9F","10F","11F",")`
3. **[setup.boards]** 1 motor control centre and 1 emergency MCC
   - Expected: `{"v":1,"type":"setup","command":{"kind":"boards","groups":[{"type":"MCC","count":1,"basis":"total"},{"type":"EMCC","count":1,"basis":"total"}]}}`
   - Got: `{"v":1,"type":"setup","command":{"kind":"boards","groups":[{"type":"MCC","count":1,"basis":"total"},{"type":"EMCC","count":1,"basis":"total","under":"MCC"}]}}`
4. **[setup.rename.byLevel]** renam all panels by lvl
   - Expected: `{"v":1,"type":"setup","command":{"kind":"rename","mode":"byLevel"}}`
   - Got: `{"v":1,"type":"setup","command":{"kind":"rename","mode":"byLevel","types":["DB"]}}`
5. **[setup.rename.one]** rename DB-01 to DB-L1
   - Expected: `{"v":1,"type":"setup","command":{"kind":"rename","mode":"one","from":"DB-01","to":"DB-L1"}}`
   - Got: `{"v":1,"type":"refused","reason":"not-supported","message":"That action is not supported."}`
6. **[goto]** shw single line diag
   - Expected: `{"v":1,"type":"goto","words":[],"view":"sld"}`
   - Got: `{"v":1,"type":"question","question":{"tool":"run_checks","failing":false}}`
7. **[question.list_panels]** what fds EDB-11
   - Expected: `{"v":1,"type":"question","question":{"tool":"list_panels","feeds":"EDB-11"}}`
   - Got: `{"v":1,"type":"question","question":{"tool":"circuit_results","panel":"EDB-11"}}`
8. **[question.get_panel]** panel summry DB-15
   - Expected: `{"v":1,"type":"question","question":{"tool":"get_panel","panel":"DB-15"}}`
   - Got: `{"v":1,"type":"question","question":{"tool":"project_summary","panel":"DB-15"}}`
9. **[question.circuit_results]** ckts undr 16 amps in DB-12
   - Expected: `{"v":1,"type":"question","question":{"tool":"circuit_results","filter":{"field":"currentA","op":"<","value":16},"panel":"DB-12"}}`
   - Got: `{"v":1,"type":"refused","reason":"engineering-value","message":"I don't choose ratings, cable sizes, breakers or loads. Enter them on the board or circuit."}`
10. **[question.run_checks]** anything to check
   - Expected: `{"v":1,"type":"question","question":{"tool":"run_checks","failing":false}}`
   - Got: `{"v":1,"type":"question","question":{"tool":"run_checks"}}`
11. **[question.list_changes]** whch items chnged ystrdy?
   - Expected: `{"v":1,"type":"question","question":{"tool":"list_changes","since":"yesterday"}}`
   - Got: `{"v":1,"type":"question","question":{"tool":"list_changes"}}`
12. **[refused]** order switchgear from the supplier
   - Expected: `{"v":1,"type":"refused","reason":"not-supported","message":"I can't do that here. I only help with board setup, navigation, and project questions."}`
   - Got: `{"v":1,"type":"refused","reason":"engineering-value","message":"Engineering values are not set here."}`
13. **[setup.projectDetails]** Project Oasis Mall, owner Mrs Nadia, consultant Pinnacle MEP
   - Expected: `{"v":1,"type":"setup","command":{"kind":"projectDetails","name":"Oasis Mall","owner":"Mrs Nadia","consultant":"Pinnacle MEP"}}`
   - Got: `{"v":1,"type":"setup","command":{"kind":"projectDetails","name":"Project Oasis Mall","owner":"Mrs Nadia","consultant":"Pinnacle MEP"}}`
14. **[setup.building]** Add Building C with B3, mezzanine, level 1, fourth, fifth and upper roof
   - Expected: `{"v":1,"type":"setup","command":{"kind":"building","name":"Building C","levels":["B3","M","1F","4F","5F","URF"]}}`
   - Got: `{"v":1,"type":"setup","command":{"kind":"building","name":"Building C","levels":["B3","M","1F","2F","3F","4F","5F","URF"]}}`
15. **[setup.boards]** 20 DBs under SMDB-01
   - Expected: `{"v":1,"type":"setup","command":{"kind":"boards","groups":[{"type":"DB","count":20,"basis":"total","under":"SMDB-01"}]}}`
   - Got: `{"v":1,"type":"refused","reason":"too-many","message":"Limit is 50 boards per command."}`
