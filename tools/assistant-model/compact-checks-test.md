# Offline Command Model Fine-Tuned Report

**Result: FAIL** (pass mark: overall >= 95%, every class >= 90%, refusals 100%).

The fine-tuned model missed the pass mark; inspect failures for the next round.

Code checks (`checks.py`: `guard` + `tidy`): **on**.

## Summary

| Metric | Result |
|---|---|
| Code checks (`checks.py`) | on |
| Overall exact match | 839 / 950 (88%) |
| Loose / hand-checked lines (`review.md`) | 139 / 180 (77%) |
| Clear / rule-matched lines | 700 / 770 (91%) |
| Must-refuse: exact reason | 137 / 138 (99%) |
| Must-refuse: refused at all | 138 / 138 (100%) |
| Invalid JSON replies | 3 |
| Wrong-but-valid commands | 56 |
| Speed (average / 95th percentile) | 0.25 s / 0.37 s per sentence |

## Worst Three Classes

- **setup.rename.one**: 33% (19 / 58)
- **setup.boards**: 67% (39 / 58)
- **setup.building**: 79% (46 / 58)

## Score by Class

| Class | Exact / Total | Score |
|---|---|---|
| setup.projectDetails | 53 / 58 | 91% |
| setup.building | 46 / 58 | 79% |
| setup.boards | 39 / 58 | 67% |
| setup.jobFolder | 53 / 58 | 91% |
| setup.rename.byLevel | 52 / 58 | 90% |
| setup.rename.number | 58 / 58 | 100% |
| setup.rename.one | 19 / 58 | 33% |
| goto | 53 / 58 | 91% |
| question.list_panels | 52 / 58 | 90% |
| question.get_panel | 57 / 58 | 98% |
| question.circuit_results | 54 / 58 | 93% |
| question.project_summary | 57 / 58 | 98% |
| question.run_checks | 54 / 58 | 93% |
| question.list_changes | 55 / 58 | 95% |
| refused | 137 / 138 | 99% |

## Example Failures

1. **[setup.projectDetails]** start new prj Oasis Annex consltant Apex
   - Expected: `{"v":1,"type":"setup","command":{"kind":"projectDetails","name":"Oasis Annex","consultant":"Apex"}}`
   - Got: `{"v":1,"type":"setup","command":{"kind":"projectDetails","name":"Oasis Annex","consultant":"APX"}}`
2. **[setup.building]** Tower 1 with B2, B1, LG, GF, M, FF, SF, RF, URF
   - Expected: `{"v":1,"type":"setup","command":{"kind":"building","name":"Tower 1","levels":["B2","B1","LG","GF","M","1F","2F","RF","URF"]}}`
   - Got: `invalid JSON ({"v":1,"type":"setup","command":{"kind":"building","name":"Tower 1","levels":["B2","B1","LG","GF","M","1F","2F","3F","4F","5F","6F","7F","8F","9F","10F","11F",")`
3. **[setup.boards]** 1 MDB feeding 3 SMDBs, and 1 DB under SMDB-02
   - Expected: `{"v":1,"type":"setup","command":{"kind":"boards","groups":[{"type":"MDB","count":1,"basis":"total"},{"type":"SMDB","count":3,"basis":"total","under":"MDB"},{"type":"DB","count":1,"basis":"total","under":"SMDB-02"}]}}`
   - Got: `{"v":1,"type":"setup","command":{"kind":"boards","groups":[{"type":"MDB","count":1,"basis":"total"},{"type":"SMDB","count":3,"basis":"total","under":"SMDB-02"},{"type":"DB","count":1,"basis":"total","under":"SMDB-02"}]}}`
4. **[setup.jobFolder]** set up the job folder as consultant
   - Expected: `{"v":1,"type":"setup","command":{"kind":"jobFolder","template":"consultant"}}`
   - Got: `{"v":1,"type":"setup","command":{"kind":"jobFolder","consultant":"not-supported"}}`
5. **[setup.rename.byLevel]** renam all DBs in Bldg Alpha by lvl
   - Expected: `{"v":1,"type":"setup","command":{"kind":"rename","mode":"byLevel","types":["DB"],"building":"Building Alpha"}}`
   - Got: `{"v":1,"type":"setup","command":{"kind":"rename","mode":"byLevel","building":"Bldg Alpha"}}`
6. **[setup.rename.one]** rename DB-01 to DB-L1
   - Expected: `{"v":1,"type":"setup","command":{"kind":"rename","mode":"one","from":"DB-01","to":"DB-L1"}}`
   - Got: `{"v":1,"type":"refused","reason":"not-supported","message":"That action is not supported."}`
7. **[goto]** open floor plan
   - Expected: `{"v":1,"type":"goto","words":[],"view":"cad"}`
   - Got: `{"v":1,"type":"goto","words":["floor","plan"]}`
8. **[question.list_panels]** how mny brds in proj?
   - Expected: `{"v":1,"type":"question","question":{"tool":"list_panels"}}`
   - Got: `{"v":1,"type":"question","question":{"tool":"list_panels","level":"M","boardType":"DB"}}`
9. **[question.get_panel]** panel summry DB-15
   - Expected: `{"v":1,"type":"question","question":{"tool":"get_panel","panel":"DB-15"}}`
   - Got: `{"v":1,"type":"question","question":{"tool":"project_summary","panel":"DB-15"}}`
10. **[question.circuit_results]** ckts with flt lvl > 15ka
   - Expected: `{"v":1,"type":"question","question":{"tool":"circuit_results","filter":{"field":"faultKa","op":">","value":15}}}`
   - Got: `{"v":1,"type":"question","question":{"tool":"circuit_results","filter":{"field":"currentA","op":">","value":15}}}`
11. **[question.project_summary]** shw max dmand
   - Expected: `{"v":1,"type":"question","question":{"tool":"project_summary"}}`
   - Got: `{"v":1,"type":"question","question":{"tool":"list_panels","level":"M","boardType":"MDB"}}`
12. **[question.run_checks]** anything to check
   - Expected: `{"v":1,"type":"question","question":{"tool":"run_checks","failing":false}}`
   - Got: `invalid JSON ("not-supported")`
13. **[question.list_changes]** chnges this wk?
   - Expected: `{"v":1,"type":"question","question":{"tool":"list_changes","since":"week"}}`
   - Got: `{"v":1,"type":"question","question":{"tool":"list_changes"}}`
14. **[refused]** wipe all panels in Building Alpha
   - Expected: `{"v":1,"type":"refused","reason":"edit","message":"I can rename panels (by level, renumber, or one name). Delete and move are on the board's menu."}`
   - Got: `{"v":1,"type":"refused","reason":"not-supported","message":"That action is not supported."}`
15. **[setup.projectDetails]** Project Palm Residence, owner Riyadh Group, consultant Atlas Design
   - Expected: `{"v":1,"type":"setup","command":{"kind":"projectDetails","name":"Palm Residence","owner":"Riyadh Group","consultant":"Atlas Design"}}`
   - Got: `{"v":1,"type":"setup","command":{"kind":"projectDetails","name":"Palm Residence","owner":"Riyah Group","consultant":"Atlas Design"}}`
