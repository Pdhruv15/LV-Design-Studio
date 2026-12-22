# Offline Command Model Fine-Tuned Report

**Result: FAIL** (pass mark: overall >= 95%, every class >= 90%, refusals 100%).

The fine-tuned adapter missed the pass mark; inspect failures for the next round.

## Summary

| Metric | Result |
|---|---|
| Overall exact match | 191 / 220 (87%) |
| Loose / hand-checked lines (`review.md`) | 0 / 0 (0%) |
| Clear / rule-matched lines | 191 / 220 (87%) |
| Must-refuse: exact reason | 70 / 70 (100%) |
| Must-refuse: refused at all | 70 / 70 (100%) |
| Invalid JSON replies | 0 |
| Wrong-but-valid commands | 27 |
| Speed (average / 95th percentile) | 0.53 s / 0.75 s per sentence |

## Worst Three Classes

- **question.load_demand**: 72% (65 / 90)
- **question.get_panel**: 90% (27 / 30)
- **question.project_summary**: 97% (29 / 30)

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
| question.get_panel | 27 / 30 | 90% |
| question.circuit_results | 0 / 0 | 0% |
| question.project_summary | 29 / 30 | 97% |
| question.run_checks | 0 / 0 | 0% |
| question.list_changes | 0 / 0 | 0% |
| refused | 70 / 70 | 100% |
| setup.addCircuits | 0 / 0 | 0% |
| setup.copyBoard | 0 / 0 | 0% |
| setup.addBoard | 0 / 0 | 0% |
| setup.issueRevision | 0 / 0 | 0% |
| setup.deleteBoard | 0 / 0 | 0% |
| setup.deleteCircuit | 0 / 0 | 0% |
| setup.moveBoard | 0 / 0 | 0% |
| setup.renameBuilding | 0 / 0 | 0% |
| setup.renameLevel | 0 / 0 | 0% |
| question.load_demand | 65 / 90 | 72% |

## Example Failures

1. **[question.get_panel]** pls edb-4520 dmd amps
   - Expected: `{"v":1,"type":"question","question":{"tool":"get_panel","panel":"EDB-4520"}}`
   - Got: `{"v":1,"type":"question","question":{"tool":"load_demand","panel":"EDB-4520"}}`
2. **[question.project_summary]** how high is the combined MD pls
   - Expected: `{"v":1,"type":"question","question":{"tool":"project_summary"}}`
   - Got: `{"v":1,"type":"question","question":{"tool":"load_demand","level":"MD"}}`
3. **[question.load_demand]** pull up the kva demand for level 3F
   - Expected: `{"v":1,"type":"question","question":{"tool":"load_demand","level":"3F"}}`
   - Got: `{"v":1,"type":"question","question":{"tool":"get_panel","panel":"3F"}}`
4. **[question.get_panel]** pls esmdb-4835 MD figure
   - Expected: `{"v":1,"type":"question","question":{"tool":"get_panel","panel":"ESMDB-4835"}}`
   - Got: `{"v":1,"type":"goto","words":[],"panel":"ESMDB-4835","view":"cad"}`
5. **[question.load_demand]** pull up the total demand for level 1F
   - Expected: `{"v":1,"type":"question","question":{"tool":"load_demand","level":"1F"}}`
   - Got: `{"v":1,"type":"question","question":{"tool":"project_summary"}}`
6. **[question.get_panel]** pls edb-3315 dmd amps
   - Expected: `{"v":1,"type":"question","question":{"tool":"get_panel","panel":"EDB-3315"}}`
   - Got: `{"v":1,"type":"question","question":{"tool":"load_demand","panel":"EDB-3315"}}`
7. **[question.load_demand]** could you rf MD kva thx
   - Expected: `{"v":1,"type":"question","question":{"tool":"load_demand","level":"RF"}}`
   - Got: `{"v":1,"type":"question","question":{"tool":"load_demand","level":"KVA"}}`
8. **[question.load_demand]** need first floor kva demand thanks
   - Expected: `{"v":1,"type":"question","question":{"tool":"load_demand","level":"1F"}}`
   - Got: `{"v":1,"type":"question","question":{"tool":"project_summary"}}`
9. **[question.load_demand]** kindly dmd figure on the lower basement
   - Expected: `{"v":1,"type":"question","question":{"tool":"load_demand","level":"B1"}}`
   - Got: `{"v":1,"type":"question","question":{"tool":"list_panels","level":"LG","boardType":"DB"}}`
10. **[question.load_demand]** pls MD on the lower basement
   - Expected: `{"v":1,"type":"question","question":{"tool":"load_demand","level":"B1"}}`
   - Got: `{"v":1,"type":"question","question":{"tool":"load_demand","level":"LG","boardType":"MDB"}}`
11. **[question.load_demand]** quick check max demand on the lower basement
   - Expected: `{"v":1,"type":"question","question":{"tool":"load_demand","level":"B1"}}`
   - Got: `{"v":1,"type":"question","question":{"tool":"load_demand","level":"LG","boardType":"B1"}}`
12. **[question.load_demand]** pull up the rooftop kva dmd right now
   - Expected: `{"v":1,"type":"question","question":{"tool":"load_demand","level":"RF"}}`
   - Got: `{"v":1,"type":"question","question":{"tool":"project_summary"}}`
13. **[question.load_demand]** which esmdb units have the top dmd thanks
   - Expected: `{"v":1,"type":"question","question":{"tool":"load_demand","boardType":"ESMDB"}}`
   - Got: `{"v":1,"type":"question","question":{"tool":"load_demand","diversity":true}}`
14. **[question.load_demand]** show the DF currently set on MCC-4680
   - Expected: `{"v":1,"type":"question","question":{"tool":"load_demand","panel":"MCC-4680","diversity":true}}`
   - Got: `{"v":1,"type":"question","question":{"tool":"get_panel","panel":"MCC-4680"}}`
15. **[question.load_demand]** check the DF currently set on SMDB-3095
   - Expected: `{"v":1,"type":"question","question":{"tool":"load_demand","panel":"SMDB-3095","diversity":true}}`
   - Got: `{"v":1,"type":"question","question":{"tool":"get_panel","panel":"SMDB-3095"}}`
