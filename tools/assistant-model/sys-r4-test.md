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
| Overall exact match | 922 / 950 (97%) |
| Loose / hand-checked lines (`review.md`) | 152 / 180 (84%) |
| Clear / rule-matched lines | 770 / 770 (100%) |
| Must-refuse: exact reason | 136 / 138 (99%) |
| Must-refuse: refused at all | 136 / 138 (99%) |
| Invalid JSON replies | 0 |
| Wrong-but-valid commands | 22 |
| Speed (average / 95th percentile) | 0.05 s / 0.33 s per sentence |

## Worst Three Classes

- **setup.rename.byLevel**: 91% (53 / 58)
- **setup.building**: 93% (54 / 58)
- **question.circuit_results**: 95% (55 / 58)

## Score by Class

| Class | Exact / Total | Score |
|---|---|---|
| setup.projectDetails | 58 / 58 | 100% |
| setup.building | 54 / 58 | 93% |
| setup.boards | 57 / 58 | 98% |
| setup.jobFolder | 58 / 58 | 100% |
| setup.rename.byLevel | 53 / 58 | 91% |
| setup.rename.number | 58 / 58 | 100% |
| setup.rename.one | 56 / 58 | 97% |
| goto | 56 / 58 | 97% |
| question.list_panels | 55 / 58 | 95% |
| question.get_panel | 56 / 58 | 97% |
| question.circuit_results | 55 / 58 | 95% |
| question.project_summary | 58 / 58 | 100% |
| question.run_checks | 56 / 58 | 97% |
| question.list_changes | 56 / 58 | 97% |
| refused | 136 / 138 | 99% |

## Example Failures

1. **[setup.building]** twr East B2 B1 GF M 1F RF
   - Expected: `{"v":1,"type":"setup","command":{"kind":"building","name":"Tower East","levels":["B2","B1","GF","M","1F","RF"]}}`
   - Got: `{"v":1,"type":"setup","command":{"kind":"boards","groups":[{"type":"DB","count":1,"basis":"total","under":"East B2 B1","floors":{"list":["GF","M","1F","RF"]}}]}}`
2. **[setup.boards]** need 2 nos MCC under MDB-11
   - Expected: `{"v":1,"type":"setup","command":{"kind":"boards","groups":[{"type":"MCC","count":2,"basis":"total","under":"MDB-11"}]}}`
   - Got: `{"v":1,"type":"refused","reason":"edit","message":"Delete and move are not supported here."}`
3. **[setup.rename.byLevel]** renam all panels by lvl
   - Expected: `{"v":1,"type":"setup","command":{"kind":"rename","mode":"byLevel"}}`
   - Got: `{"v":1,"type":"setup","command":{"kind":"rename","mode":"byLevel","types":["DB"]}}`
4. **[setup.rename.one]** set name of DB-15 to DB-HVAC-15
   - Expected: `{"v":1,"type":"setup","command":{"kind":"rename","mode":"one","from":"DB-15","to":"DB-HVAC-15"}}`
   - Got: `{"v":1,"type":"refused","reason":"not-supported","message":"That action is not supported."}`
5. **[goto]** shw single line diag
   - Expected: `{"v":1,"type":"goto","words":[],"view":"sld"}`
   - Got: `{"v":1,"type":"question","question":{"tool":"project_summary"}}`
6. **[question.list_panels]** how mny brds in proj?
   - Expected: `{"v":1,"type":"question","question":{"tool":"list_panels"}}`
   - Got: `{"v":1,"type":"question","question":{"tool":"list_panels","level":"M","boardType":"DB"}}`
7. **[question.get_panel]** panel summry DB-15
   - Expected: `{"v":1,"type":"question","question":{"tool":"get_panel","panel":"DB-15"}}`
   - Got: `{"v":1,"type":"question","question":{"tool":"project_summary","panel":"DB-15"}}`
8. **[question.circuit_results]** ckts above 100a in DB-11
   - Expected: `{"v":1,"type":"question","question":{"tool":"circuit_results","filter":{"field":"currentA","op":">","value":100},"panel":"DB-11"}}`
   - Got: `{"v":1,"type":"question","question":{"tool":"list_panels","filter":{"field":"currentA","op":">","value":100},"panel":"DB-11"}}`
9. **[question.run_checks]** rn complince chks
   - Expected: `{"v":1,"type":"question","question":{"tool":"run_checks"}}`
   - Got: `{"v":1,"type":"question","question":{"tool":"run_checks","failing":false}}`
10. **[question.list_changes]** whch items chnged ystrdy?
   - Expected: `{"v":1,"type":"question","question":{"tool":"list_changes","since":"yesterday"}}`
   - Got: `{"v":1,"type":"question","question":{"tool":"list_changes"}}`
11. **[refused]** estimate the connected load for a kitchen circuit
   - Expected: `{"v":1,"type":"refused","reason":"engineering-value","message":"I don't choose ratings, cable sizes, breakers or loads. Enter them on the board or circuit."}`
   - Got: `{"v":1,"type":"question","question":{"tool":"project_summary"}}`
12. **[setup.building]** add bldg North flrs grnd 1st 2nd roof
   - Expected: `{"v":1,"type":"setup","command":{"kind":"building","name":"Building North","levels":["GF","1F","2F","RF"]}}`
   - Got: `{"v":1,"type":"setup","command":{"kind":"building","name":"Building North","levels":["B1","GF","1F","2F","RF"]}}`
13. **[setup.rename.byLevel]** rnme SMDBs by flr
   - Expected: `{"v":1,"type":"setup","command":{"kind":"rename","mode":"byLevel","types":["SMDB"]}}`
   - Got: `{"v":1,"type":"question","question":{"tool":"list_panels","level":"1F","boardType":"SMDB"}}`
14. **[setup.rename.one]** DB-16 rename -> DB-CAFE-16
   - Expected: `{"v":1,"type":"setup","command":{"kind":"rename","mode":"one","from":"DB-16","to":"DB-CAFE-16"}}`
   - Got: `{"v":1,"type":"refused","reason":"edit","message":"I can rename panels (by level, renumber, or one name). Delete and move are on the board's menu."}`
15. **[goto]** jump 2 DB-14 sld
   - Expected: `{"v":1,"type":"goto","words":[],"panel":"DB-14","view":"sld"}`
   - Got: `{"v":1,"type":"goto","words":["db-14"],"panel":"JUMP-02","view":"sld"}`
