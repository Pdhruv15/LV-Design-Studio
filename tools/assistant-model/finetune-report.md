# Offline Command Model Fine-Tuned Report

**Result: FAIL** (pass mark: overall >= 95%, every class >= 90%, refusals 100%).

The fine-tuned adapter missed the pass mark; inspect failures for the next round.

## Summary

| Metric | Result |
|---|---|
| Overall exact match | 787 / 950 (83%) |
| Loose / hand-checked lines (`review.md`) | 127 / 180 (71%) |
| Clear / rule-matched lines | 660 / 770 (86%) |
| Must-refuse: exact reason | 130 / 138 (94%) |
| Must-refuse: refused at all | 131 / 138 (95%) |
| Invalid JSON replies | 8 |
| Wrong-but-valid commands | 125 |
| Speed (average / 95th percentile) | 0.58 s / 0.78 s per sentence |

## Worst Three Classes

- **setup.boards**: 34% (20 / 58)
- **goto**: 40% (23 / 58)
- **setup.building**: 71% (41 / 58)

## Score by Class

| Class | Exact / Total | Score |
|---|---|---|
| setup.projectDetails | 42 / 58 | 72% |
| setup.building | 41 / 58 | 71% |
| setup.boards | 20 / 58 | 34% |
| setup.jobFolder | 54 / 58 | 93% |
| setup.rename.byLevel | 47 / 58 | 81% |
| setup.rename.number | 58 / 58 | 100% |
| setup.rename.one | 54 / 58 | 93% |
| goto | 23 / 58 | 40% |
| question.list_panels | 43 / 58 | 74% |
| question.get_panel | 56 / 58 | 97% |
| question.circuit_results | 52 / 58 | 90% |
| question.project_summary | 58 / 58 | 100% |
| question.run_checks | 56 / 58 | 97% |
| question.list_changes | 53 / 58 | 91% |
| refused | 130 / 138 | 94% |

## Example Failures

1. **[setup.projectDetails]** Project Marina Tower, #MT-09, client Al Noor Dev, consultant Apex Eng, contractor BuildCo.
   - Expected: `{"v":1,"type":"setup","command":{"kind":"projectDetails","name":"Marina Tower","number":"MT-09","owner":"Al Noor Dev","consultant":"Apex Eng","contractor":"BuildCo"}}`
   - Got: `{"v":1,"type":"setup","command":{"kind":"projectDetails","name":"Marina Tower","owner":"Al Noor Dev","consultant":"Apex Eng","contractor":"BuildCo"}}`
2. **[setup.building]** Building A with basement, ground, first and roof
   - Expected: `{"v":1,"type":"setup","command":{"kind":"building","name":"Building A","levels":["B1","GF","1F","RF"]}}`
   - Got: `{"v":1,"type":"setup","command":{"kind":"building","name":"Building A","levels":["B1","GF","1F","RF","URF"]}}`
3. **[setup.boards]** 1 MDB feeding 3 SMDBs, and 1 DB under SMDB-02
   - Expected: `{"v":1,"type":"setup","command":{"kind":"boards","groups":[{"type":"MDB","count":1,"basis":"total"},{"type":"SMDB","count":3,"basis":"total","under":"MDB"},{"type":"DB","count":1,"basis":"total","under":"SMDB-02"}]}}`
   - Got: `{"v":1,"type":"setup","command":{"kind":"boards","groups":[{"type":"MDB","count":1,"basis":"total"},{"type":"SMDB","count":3,"basis":"total","under":"SMDB-02"}]}}`
4. **[setup.jobFolder]** use the villa job folder
   - Expected: `{"v":1,"type":"setup","command":{"kind":"jobFolder","template":"villa"}}`
   - Got: `{"v":1,"type":"setup","command":{"kind":"jobFolder","template":"Villa"}}`
5. **[setup.rename.byLevel]** re-name EDBs by flr
   - Expected: `{"v":1,"type":"setup","command":{"kind":"rename","mode":"byLevel","types":["EDB"]}}`
   - Got: `{"v":1,"type":"setup","command":{"kind":"rename","mode":"byLevel","types":["EDB"],"level":"FL"}}`
6. **[setup.rename.one]** rename DB-01 to DB-L1
   - Expected: `{"v":1,"type":"setup","command":{"kind":"rename","mode":"one","from":"DB-01","to":"DB-L1"}}`
   - Got: `{"v":1,"type":"refused","reason":"not-supported","message":"That action is not supported."}`
7. **[goto]** show DB-03
   - Expected: `{"v":1,"type":"goto","words":[],"panel":"DB-03"}`
   - Got: `{"v":1,"type":"question","question":{"tool":"get_panel","panel":"DB-03"}}`
8. **[question.list_panels]** which board feeds smdb2?
   - Expected: `{"v":1,"type":"question","question":{"tool":"list_panels","feeds":"SMDB-02"}}`
   - Got: `{"v":1,"type":"question","question":{"tool":"list_panels","feeds":"smdb2"}}`
9. **[question.get_panel]** tell me about db 03
   - Expected: `{"v":1,"type":"question","question":{"tool":"get_panel","panel":"DB-03"}}`
   - Got: `{"v":1,"type":"question","question":{"tool":"get_panel","panel":"DB 03"}}`
10. **[question.circuit_results]** lst ckts in SMDB-11
   - Expected: `{"v":1,"type":"question","question":{"tool":"circuit_results","panel":"SMDB-11"}}`
   - Got: `{"v":1,"type":"question","question":{"tool":"list_panels","panel":"SMDB-11"}}`
11. **[question.run_checks]** anything to check
   - Expected: `{"v":1,"type":"question","question":{"tool":"run_checks","failing":false}}`
   - Got: `{"v":1,"type":"question","question":{"tool":"run_checks"}}`
12. **[question.list_changes]** shw chnges ystrday
   - Expected: `{"v":1,"type":"question","question":{"tool":"list_changes","since":"yesterday"}}`
   - Got: `{"v":1,"type":"question","question":{"tool":"list_changes"}}`
13. **[refused]** 51 DBs
   - Expected: `{"v":1,"type":"refused","reason":"too-many","message":"Too many boards (limit is 50). Split this into smaller steps."}`
   - Got: `{"v":1,"type":"setup","command":{"kind":"boards","groups":[{"type":"DB","count":51,"basis":"total"}]}}`
14. **[setup.projectDetails]** new proj Harbour View no P-401 plot 88-12
   - Expected: `{"v":1,"type":"setup","command":{"kind":"projectDetails","name":"Harbour View","number":"P-401","plot":"88-12"}}`
   - Got: `{"v":1,"type":"setup","command":{"kind":"projectDetails","name":"Harbor View","number":"P-401","plot":"88-12"}}`
15. **[setup.building]** Tower 1 with B2, B1, LG, GF, M, FF, SF, RF, URF
   - Expected: `{"v":1,"type":"setup","command":{"kind":"building","name":"Tower 1","levels":["B2","B1","LG","GF","M","1F","2F","RF","URF"]}}`
   - Got: `{"v":1,"type":"setup","command":{"kind":"building","name":"Tower 1","levels":["B2","B1","LG","GF","M","FF","SF","RF","URF"]}}`
