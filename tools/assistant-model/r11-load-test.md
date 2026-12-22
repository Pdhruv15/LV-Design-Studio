# Offline Command Model Fine-Tuned Report

**Result: FAIL** (pass mark: overall >= 95%, every class >= 90%, refusals 100%).

The fine-tuned adapter missed the pass mark; inspect failures for the next round.

## Summary

| Metric | Result |
|---|---|
| Overall exact match | 111 / 220 (50%) |
| Loose / hand-checked lines (`review.md`) | 0 / 0 (0%) |
| Clear / rule-matched lines | 111 / 220 (50%) |
| Must-refuse: exact reason | 70 / 70 (100%) |
| Must-refuse: refused at all | 70 / 70 (100%) |
| Invalid JSON replies | 1 |
| Wrong-but-valid commands | 66 |
| Speed (average / 95th percentile) | 0.55 s / 0.75 s per sentence |

## Worst Three Classes

- **question.load_demand**: 0% (0 / 90)
- **question.get_panel**: 43% (13 / 30)
- **question.project_summary**: 93% (28 / 30)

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
| question.get_panel | 13 / 30 | 43% |
| question.circuit_results | 0 / 0 | 0% |
| question.project_summary | 28 / 30 | 93% |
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
| question.load_demand | 0 / 90 | 0% |

## Example Failures

1. **[question.get_panel]** read out the max demand for SMDB-3640
   - Expected: `{"v":1,"type":"question","question":{"tool":"get_panel","panel":"SMDB-3640"}}`
   - Got: `{"v":1,"type":"question","question":{"tool":"project_summary"}}`
2. **[question.project_summary]** how high is the combined MD pls
   - Expected: `{"v":1,"type":"question","question":{"tool":"project_summary"}}`
   - Got: `{"v":1,"type":"question","question":{"tool":"list_panels","level":"combined","boardType":"MD"}}`
3. **[question.load_demand]** pull up the kva demand for level B1
   - Expected: `{"v":1,"type":"question","question":{"tool":"load_demand","level":"B1"}}`
   - Got: `{"v":1,"type":"question","question":{"tool":"get_panel","panel":"LEVEL-B1"}}`
4. **[question.get_panel]** check the peak load for SMDB-4210
   - Expected: `{"v":1,"type":"question","question":{"tool":"get_panel","panel":"SMDB-4210"}}`
   - Got: `{"v":1,"type":"question","question":{"tool":"project_summary"}}`
5. **[question.project_summary]** how high is the full building MD for me
   - Expected: `{"v":1,"type":"question","question":{"tool":"project_summary"}}`
   - Got: `{"v":1,"type":"question","question":{"tool":"list_panels","level":"URF","boardType":"DB"}}`
6. **[question.load_demand]** give me the dmd load for level 2F
   - Expected: `{"v":1,"type":"question","question":{"tool":"load_demand","level":"2F"}}`
   - Got: `{"v":1,"type":"question","question":{"tool":"get_panel","panel":"LEVEL-02"}}`
7. **[question.get_panel]** read out the max demand for DB-3288
   - Expected: `{"v":1,"type":"question","question":{"tool":"get_panel","panel":"DB-3288"}}`
   - Got: `{"v":1,"type":"question","question":{"tool":"project_summary"}}`
8. **[question.load_demand]** check the max demand for level RF
   - Expected: `{"v":1,"type":"question","question":{"tool":"load_demand","level":"RF"}}`
   - Got: `{"v":1,"type":"question","question":{"tool":"project_summary"}}`
9. **[question.get_panel]** read out the MD for DB-4418
   - Expected: `{"v":1,"type":"question","question":{"tool":"get_panel","panel":"DB-4418"}}`
   - Got: `{"v":1,"type":"goto","words":[],"panel":"DB-4418","view":"documents"}`
10. **[question.load_demand]** pull up the kva demand for level 3F
   - Expected: `{"v":1,"type":"question","question":{"tool":"load_demand","level":"3F"}}`
   - Got: `{"v":1,"type":"question","question":{"tool":"get_panel","panel":"3F"}}`
11. **[question.get_panel]** tell me the max demand for SMDB-3095
   - Expected: `{"v":1,"type":"question","question":{"tool":"get_panel","panel":"SMDB-3095"}}`
   - Got: `{"v":1,"type":"question","question":{"tool":"project_summary"}}`
12. **[question.load_demand]** check the dmd load for level GF
   - Expected: `{"v":1,"type":"question","question":{"tool":"load_demand","level":"GF"}}`
   - Got: `{"v":1,"type":"question","question":{"tool":"get_panel","level":"GF","boardType":"MDB"}}`
13. **[question.get_panel]** give me the MD for MCC-4680
   - Expected: `{"v":1,"type":"question","question":{"tool":"get_panel","panel":"MCC-4680"}}`
   - Got: `{"v":1,"type":"goto","words":[],"panel":"MCC-4680","view":"documents"}`
14. **[question.load_demand]** give me the kva demand for level B1
   - Expected: `{"v":1,"type":"question","question":{"tool":"load_demand","level":"B1"}}`
   - Got: `{"v":1,"type":"question","question":{"tool":"project_summary"}}`
15. **[question.get_panel]** read out the max demand for MCC-4680
   - Expected: `{"v":1,"type":"question","question":{"tool":"get_panel","panel":"MCC-4680"}}`
   - Got: `{"v":1,"type":"question","question":{"tool":"project_summary"}}`
