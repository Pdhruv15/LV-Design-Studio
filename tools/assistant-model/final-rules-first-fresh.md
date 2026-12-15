# Offline Command Model Fine-Tuned Report

**Result: FAIL** (pass mark: overall >= 95%, every class >= 90%, refusals 100%).

The fine-tuned adapter missed the pass mark; inspect failures for the next round.

Rules first (`readCommand` cache): **on** (model answered 67 / 225 sentences).

Code checks (`checks.py`: `guard` + `tidy`): **on**.

## Summary

| Metric | Result |
|---|---|
| Rules first | on (model answered 67 / 225) |
| Code checks (`checks.py`) | on |
| Overall exact match | 216 / 225 (96%) |
| Loose / hand-checked lines (`review.md`) | 0 / 0 (0%) |
| Clear / rule-matched lines | 216 / 225 (96%) |
| Must-refuse: exact reason | 15 / 15 (100%) |
| Must-refuse: refused at all | 15 / 15 (100%) |
| Invalid JSON replies | 0 |
| Wrong-but-valid commands | 8 |
| Speed (average / 95th percentile) | 0.16 s / 0.68 s per sentence |

## Worst Three Classes

- **setup.building**: 87% (13 / 15)
- **setup.projectDetails**: 87% (13 / 15)
- **setup.rename.one**: 87% (13 / 15)

## Score by Class

| Class | Exact / Total | Score |
|---|---|---|
| setup.projectDetails | 13 / 15 | 87% |
| setup.building | 13 / 15 | 87% |
| setup.boards | 15 / 15 | 100% |
| setup.jobFolder | 15 / 15 | 100% |
| setup.rename.byLevel | 15 / 15 | 100% |
| setup.rename.number | 14 / 15 | 93% |
| setup.rename.one | 13 / 15 | 87% |
| goto | 14 / 15 | 93% |
| question.list_panels | 15 / 15 | 100% |
| question.get_panel | 15 / 15 | 100% |
| question.circuit_results | 14 / 15 | 93% |
| question.project_summary | 15 / 15 | 100% |
| question.run_checks | 15 / 15 | 100% |
| question.list_changes | 15 / 15 | 100% |
| refused | 15 / 15 | 100% |

## Example Failures

1. **[setup.projectDetails]** proj name Silverline Depot, plot 55D pls
   - Expected: `{"v":1,"type":"setup","command":{"kind":"projectDetails","name":"Silverline Depot","plot":"55D"}}`
   - Got: `{"v":1,"type":"setup","command":{"kind":"projectDetails","plot":"55D pls"}}`
2. **[setup.building]** ad Tower West w/ B1, grnd, 1F to 5F & rof
   - Expected: `{"v":1,"type":"setup","command":{"kind":"building","name":"Tower West","levels":["B1","GF","1F","2F","3F","4F","5F","RF"]}}`
   - Got: `{"v":1,"type":"setup","command":{"kind":"building","name":"Tower West w/","levels":["B1","GF","1F","2F","3F","4F","5F","RF"]}}`
3. **[setup.rename.number]** numbr MCCs frm 3
   - Expected: `{"v":1,"type":"setup","command":{"kind":"rename","mode":"number","type":"MCC","start":3}}`
   - Got: `{"v":1,"type":"question","question":{"tool":"list_panels","level":"3F","boardType":"MCC"}}`
4. **[setup.rename.one]** renmae DB-06 to DB-PUMP pls
   - Expected: `{"v":1,"type":"setup","command":{"kind":"rename","mode":"one","from":"DB-06","to":"DB-PUMP"}}`
   - Got: `{"v":1,"type":"setup","command":{"kind":"rename","mode":"one","from":"DB-06","to":"DB-PUMP PLS"}}`
5. **[goto]** opn SMDB-07 cad drawng
   - Expected: `{"v":1,"type":"goto","words":[],"panel":"SMDB-07","view":"cad"}`
   - Got: `{"v":1,"type":"goto","words":["opn","drawng"],"panel":"SMDB-07","view":"cad"}`
6. **[question.circuit_results]** circuts > 63 A in SMDB-08?
   - Expected: `{"v":1,"type":"question","question":{"tool":"circuit_results","filter":{"field":"currentA","op":">","value":63},"panel":"SMDB-08"}}`
   - Got: `{"v":1,"type":"question","question":{"tool":"list_panels","filter":{"field":"currentA","op":">","value":63},"panel":"SMDB-08"}}`
7. **[setup.projectDetails]** contractr Prime Power Works, owner Al Noor Trust
   - Expected: `{"v":1,"type":"setup","command":{"kind":"projectDetails","contractor":"Prime Power Works","owner":"Al Noor Trust"}}`
   - Got: `{"v":1,"type":"setup","command":{"kind":"projectDetails","owner":"Al Noor Trust"}}`
8. **[setup.building]** craete Villa Horizon w/ grnd, mezz & 1F-2F
   - Expected: `{"v":1,"type":"setup","command":{"kind":"building","name":"Villa Horizon","levels":["GF","M","1F","2F"]}}`
   - Got: `{"v":1,"type":"setup","command":{"kind":"building","name":"Villa Horizon w/ grnd","levels":["M","1F","2F"]}}`
9. **[setup.rename.one]** cal MCC-03 MCC-COOLING pls
   - Expected: `{"v":1,"type":"setup","command":{"kind":"rename","mode":"one","from":"MCC-03","to":"MCC-COOLING"}}`
   - Got: `{"v":1,"type":"refused","reason":"edit","message":"Delete and move are not supported here."}`
