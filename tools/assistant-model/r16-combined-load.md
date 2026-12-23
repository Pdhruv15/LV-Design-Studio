# Offline Command Model Fine-Tuned Report

**Result: FAIL** (pass mark: overall >= 95%, every class >= 90%, refusals 100%).

The fine-tuned adapter missed the pass mark; inspect failures for the next round.

Rules first (`readCommand` cache): **on** (model answered 162 / 220 sentences).

Code checks (`checks.py`: `guard` + `tidy`): **on**.

## Summary

| Metric | Result |
|---|---|
| Rules first | on (model answered 162 / 220) |
| Code checks (`checks.py`) | on |
| Overall exact match | 203 / 220 (92%) |
| Loose / hand-checked lines (`review.md`) | 0 / 0 (0%) |
| Clear / rule-matched lines | 203 / 220 (92%) |
| Must-refuse: exact reason | 69 / 70 (99%) |
| Must-refuse: refused at all | 70 / 70 (100%) |
| Invalid JSON replies | 0 |
| Wrong-but-valid commands | 13 |
| Speed (average / 95th percentile) | 0.41 s / 0.81 s per sentence |

## Worst Three Classes

- **question.get_panel**: 83% (25 / 30)
- **question.load_demand**: 88% (79 / 90)
- **refused**: 99% (69 / 70)

## Score by Class

| Class | Exact / Total | Score |
|---|---|---|
| setup.projectDetails | 0 / 0 | 0% |
| setup.building | 0 / 0 | 0% |
| setup.boards | 0 / 0 | 0% |
| setup.jobFolder | 0 / 0 | 0% |
| setup.rename.byLevel | 0 / 0 | 0% |
| setup.rename.number | 0 / 0 | 0% |
| setup.rename.one | 0 / 0 | 0% |
| goto | 0 / 0 | 0% |
| question.list_panels | 0 / 0 | 0% |
| question.get_panel | 25 / 30 | 83% |
| question.circuit_results | 0 / 0 | 0% |
| question.project_summary | 30 / 30 | 100% |
| question.run_checks | 0 / 0 | 0% |
| question.list_changes | 0 / 0 | 0% |
| refused | 69 / 70 | 99% |
| setup.addCircuits | 0 / 0 | 0% |
| setup.copyBoard | 0 / 0 | 0% |
| setup.addBoard | 0 / 0 | 0% |
| setup.issueRevision | 0 / 0 | 0% |
| setup.deleteBoard | 0 / 0 | 0% |
| setup.deleteCircuit | 0 / 0 | 0% |
| setup.moveBoard | 0 / 0 | 0% |
| setup.renameBuilding | 0 / 0 | 0% |
| setup.renameLevel | 0 / 0 | 0% |
| question.load_demand | 79 / 90 | 88% |

## Example Failures

1. **[question.get_panel]** how much dmd current is MCC 4490 pulling thanks
   - Expected: `{"v":1,"type":"question","question":{"tool":"get_panel","panel":"MCC-4490"}}`
   - Got: `{"v":1,"type":"question","question":{"tool":"load_demand","panel":"MCC-4490","measure":"current"}}`
2. **[refused]** quick check change the load on DB 4192 to 35 kVA
   - Expected: `{"v":1,"type":"refused","reason":"engineering-value","message":"I don't choose ratings, cable sizes, breakers or loads. Enter them on the board or circuit."}`
   - Got: `{"v":1,"type":"refused","reason":"edit","message":"I can rename panels (by level, renumber, or one name). Delete and move are on the board's menu."}`
3. **[question.load_demand]** pull up the total demand for level 1F
   - Expected: `{"v":1,"type":"question","question":{"tool":"load_demand","level":"1F"}}`
   - Got: `{"v":1,"type":"question","question":{"tool":"project_summary"}}`
4. **[question.get_panel]** how much dmd current is MCC 3165 pulling pls
   - Expected: `{"v":1,"type":"question","question":{"tool":"get_panel","panel":"MCC-3165"}}`
   - Got: `{"v":1,"type":"question","question":{"tool":"load_demand","panel":"MCC-3165","measure":"current"}}`
5. **[question.load_demand]** quick check 1f load demand thanks
   - Expected: `{"v":1,"type":"question","question":{"tool":"load_demand","level":"1F"}}`
   - Got: `{"v":1,"type":"question","question":{"tool":"project_summary"}}`
6. **[question.get_panel]** pls edb-4520 dmd amps
   - Expected: `{"v":1,"type":"question","question":{"tool":"get_panel","panel":"EDB-4520"}}`
   - Got: `{"v":1,"type":"refused","reason":"engineering-value","message":"I don't choose ratings, cable sizes, breakers or loads. Enter them on the board or circuit."}`
7. **[question.load_demand]** could you rf MD kva thx
   - Expected: `{"v":1,"type":"question","question":{"tool":"load_demand","level":"RF"}}`
   - Got: `{"v":1,"type":"question","question":{"tool":"load_demand","measure":"kva"}}`
8. **[question.get_panel]** pls esmdb-4835 MD figure
   - Expected: `{"v":1,"type":"question","question":{"tool":"get_panel","panel":"ESMDB-4835"}}`
   - Got: `{"v":1,"type":"goto","words":[],"panel":"ESMDB-4835","view":"figure"}`
9. **[question.load_demand]** can u 2f MD kva pls
   - Expected: `{"v":1,"type":"question","question":{"tool":"load_demand","level":"2F"}}`
   - Got: `{"v":1,"type":"question","question":{"tool":"load_demand","measure":"powerFactor"}}`
10. **[question.get_panel]** pls edb-3315 dmd amps
   - Expected: `{"v":1,"type":"question","question":{"tool":"get_panel","panel":"EDB-3315"}}`
   - Got: `{"v":1,"type":"refused","reason":"engineering-value","message":"I don't choose ratings, cable sizes, breakers or loads. Enter them on the board or circuit."}`
11. **[question.load_demand]** kindly gf MD kva thanks
   - Expected: `{"v":1,"type":"question","question":{"tool":"load_demand","level":"GF"}}`
   - Got: `{"v":1,"type":"question","question":{"tool":"load_demand","measure":"powerFactor"}}`
12. **[question.load_demand]** give me level one kva demand pls
   - Expected: `{"v":1,"type":"question","question":{"tool":"load_demand","level":"1F"}}`
   - Got: `{"v":1,"type":"question","question":{"tool":"project_summary"}}`
13. **[question.load_demand]** kindly dmd figure on the lower basement
   - Expected: `{"v":1,"type":"question","question":{"tool":"load_demand","level":"B1"}}`
   - Got: `{"v":1,"type":"question","question":{"tool":"load_demand","level":"B1","measure":"powerFactor"}}`
14. **[question.load_demand]** show the DF currently set on MCC-4680
   - Expected: `{"v":1,"type":"question","question":{"tool":"load_demand","panel":"MCC-4680","diversity":true}}`
   - Got: `{"v":1,"type":"question","question":{"tool":"get_panel","panel":"MCC-4680"}}`
15. **[question.load_demand]** plz ESMDB 3720 div setting thx
   - Expected: `{"v":1,"type":"question","question":{"tool":"load_demand","panel":"ESMDB-3720","diversity":true}}`
   - Got: `{"v":1,"type":"goto","words":[],"panel":"ESMDB-3720","view":"settings"}`
