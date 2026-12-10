# Human Review Sheet

Lines in `testset.jsonl` whose label did not come directly from `readCommand` on that exact text (loose wording and hand-labelled refusals).

Total rows to review: **180**

## setup.projectDetails (10)

| OK? | # | Sentence | What it should do |
|---|---|---|---|
| [ ] | 1 | new proj Harbour View no P-401 plot 88-12 | set project details (name "Harbour View", no. P-401, plot 88-12) |
| [ ] | 2 | projct name Cedar Park owner Mr Karim | set project details (name "Cedar Park", owner Mr Karim) |
| [ ] | 3 | set proj no P-550 client Gulf Land | set project details (no. P-550, owner Gulf Land) |
| [ ] | 4 | start new prj Oasis Annex consltant Apex | set project details (name "Oasis Annex", consultant Apex) |
| [ ] | 5 | prjct Marina Plaza plot no 205-B contrctor BuildPro | set project details (name "Marina Plaza", plot 205-B, contractor BuildPro) |
| [ ] | 6 | new job name Falcon Villas client Al Salam | set project details (name "Falcon Villas", owner Al Salam) |
| [ ] | 7 | job number P-777 plot 19-C owner Mrs Laila | set project details (no. P-777, plot 19-C, owner Mrs Laila) |
| [ ] | 8 | proj Sunset Mall #SM-22 consultant Crest Eng | set project details (name "Sunset Mall", no. SM-22, consultant Crest Eng) |
| [ ] | 9 | create prjct Lagoon Clinic plot 301-A | set project details (name "Lagoon Clinic", plot 301-A) |
| [ ] | 10 | new proj Emerald Tower no P-890 contrctor Metro | set project details (name "Emerald Tower", no. P-890, contractor Metro) |

## setup.building (10)

| OK? | # | Sentence | What it should do |
|---|---|---|---|
| [ ] | 11 | bldg Alpha lvls B1 GF 1F 2F RF | add Building Alpha with levels B1, GF, 1F, 2F, RF |
| [ ] | 12 | twr East B2 B1 GF M 1F RF | add Tower East with levels B2, B1, GF, M, 1F, RF |
| [ ] | 13 | add bldg North flrs grnd 1st 2nd roof | add Building North with levels GF, 1F, 2F, RF |
| [ ] | 14 | blk South has bsmt gf 1f to 3f rf | add Block South with levels B1, GF, 1F, 2F, 3F, RF |
| [ ] | 15 | new twr West levels gnd mez 1st 2nd 3rd roof | add Tower West with levels GF, M, 1F, 2F, 3F, RF |
| [ ] | 16 | buiding Bravo B1 GF 1F 2F 3F RF | add Building Bravo with levels B1, GF, 1F, 2F, 3F, RF |
| [ ] | 17 | vila Jasmine grnd flr 1st flr roof | add Villa Jasmine with levels GF, 1F, RF |
| [ ] | 18 | add blk Central bsmt 1 gf 1f 2f rf urf | add Block Central with levels B1, GF, 1F, 2F, RF, URF |
| [ ] | 19 | twr Creek lg gf m 1f 2f 3f 4f rf | add Tower Creek with levels LG, GF, M, 1F, 2F, 3F, 4F, RF |
| [ ] | 20 | setup bldg Delta b1 gf 1f to 5f rf | add Building Delta with levels B1, GF, 1F, 2F, 3F, 4F, 5F, RF |

## setup.boards (10)

| OK? | # | Sentence | What it should do |
|---|---|---|---|
| [ ] | 21 | add 3 nos SMDB under MDB-01 | add 3 SMDB under MDB-01 |
| [ ] | 22 | 1 no MDB feed 2 nos SMDB | add 1 MDB, 2 SMDB under MDB |
| [ ] | 23 | put 4 nos DB per flr GF to RF | add 4 DB per floor (GF to RF) |
| [ ] | 24 | 2 nos EDB on 1F 2F 3F per flr | add 2 EDB per floor (1F, 2F, 3F) |
| [ ] | 25 | make 1 main brd feed 3 submain brds | add 1 MDB, 3 SMDB under MDB |
| [ ] | 26 | need 2 nos MCC under MDB-11 | add 2 MCC under MDB-11 |
| [ ] | 27 | 3 smdb each feed 2 db pls | add 3 SMDB, 2 DB per SMDB |
| [ ] | 28 | add 5 nos TPN DB from SMDB-12 | add 5 DB under SMDB-12 |
| [ ] | 29 | 1 emdb feed 2 esmdb total | add 1 EMDB, 2 ESMDB under EMDB |
| [ ] | 30 | 4 nos DB per SMDB pls | add 4 DB per SMDB |

## setup.jobFolder (10)

| OK? | # | Sentence | What it should do |
|---|---|---|---|
| [ ] | 31 | mk job fldr frm Villa tmpl | create job folder from Villa template |
| [ ] | 32 | setup job flder using Hospitality tmplt | create job folder from Hospitality template |
| [ ] | 33 | create project fldr from School Campus | create job folder from School Campus template |
| [ ] | 34 | job fldr: Retail Mall | create job folder from Retail Mall template |
| [ ] | 35 | use Clinic Wing fldr template | create job folder from Clinic Wing template |
| [ ] | 36 | gen job floder with Office Core | create job folder from Office Core template |
| [ ] | 37 | build job fldr as Resort Villa | create job folder from Resort Villa template |
| [ ] | 38 | new job foldr frm Warehouse Park | create job folder from Warehouse Park template |
| [ ] | 39 | fldr tmpl Medical Centre pls | create job folder from Medical Centre template |
| [ ] | 40 | make the jobfoldr from Civic Hall | create job folder from Civic Hall template |

## setup.rename.byLevel (10)

| OK? | # | Sentence | What it should do |
|---|---|---|---|
| [ ] | 41 | renam all panels by lvl | rename all panels by level |
| [ ] | 42 | rnme SMDBs by flr | rename SMDB by level |
| [ ] | 43 | name DBs on GF by lvl pls | rename DB on GF by level |
| [ ] | 44 | re-name EDBs by flr | rename EDB by level |
| [ ] | 45 | renam all DBs in Bldg Alpha by lvl | rename DB in Building Alpha by level |
| [ ] | 46 | label panels by flr level | rename all panels by level |
| [ ] | 47 | renme emergency brds by lvl | rename EMDB/ESMDB/EDB by level |
| [ ] | 48 | rename all MCCs on B1 by flr pls | rename MCC on B1 by level |
| [ ] | 49 | auto name DBs and EDBs by lvl | rename DB/EDB by level |
| [ ] | 50 | renam SMDBs on 2F by flr | rename SMDB on 2F by level |

## setup.rename.number (10)

| OK? | # | Sentence | What it should do |
|---|---|---|---|
| [ ] | 51 | renum SMDBs frm 1 | renumber SMDBs from 1 |
| [ ] | 52 | renumbr DBs start 5 | renumber DBs from 5 |
| [ ] | 53 | numbr all EDBs frm 10 | renumber EDBs from 10 |
| [ ] | 54 | re-num MCCs starting 2 | renumber MCCs from 2 |
| [ ] | 55 | renum MDBs frm 1 pls | renumber MDBs from 1 |
| [ ] | 56 | seq number SMDBs from 3 | renumber SMDBs from 3 |
| [ ] | 57 | renumbr ESMDBs frm 1 | renumber ESMDBs from 1 |
| [ ] | 58 | auto number DBs start at 11 | renumber DBs from 11 |
| [ ] | 59 | renum all EMDBs | renumber EMDBs from 1 |
| [ ] | 60 | re-nmbr EMCCs from 4 | renumber EMCCs from 4 |

## setup.rename.one (10)

| OK? | # | Sentence | What it should do |
|---|---|---|---|
| [ ] | 61 | renam DB-11 to DB-LOBBY-11 | rename DB-11 to DB-LOBBY-11 |
| [ ] | 62 | rnme smdb12 -> SMDB-WEST-12 | rename SMDB-12 to SMDB-WEST-12 |
| [ ] | 63 | renme DB14 as DB-PUMP-14 | rename DB-14 to DB-PUMP-14 |
| [ ] | 64 | set name of DB-15 to DB-HVAC-15 | rename DB-15 to DB-HVAC-15 |
| [ ] | 65 | re-name EDB-11 to EDB-STAIR-11 | rename EDB-11 to EDB-STAIR-11 |
| [ ] | 66 | DB-16 rename -> DB-CAFE-16 | rename DB-16 to DB-CAFE-16 |
| [ ] | 67 | renam MCC11 to MCC-CHILL-11 | rename MCC-11 to MCC-CHILL-11 |
| [ ] | 68 | pnl DB-17 name it DB-GYM-17 | rename DB-17 to DB-GYM-17 |
| [ ] | 69 | renme SMDB-11 as SMDB-EAST-11 | rename SMDB-11 to SMDB-EAST-11 |
| [ ] | 70 | renam DB-18 -> DB-SPA-18 | rename DB-18 to DB-SPA-18 |

## goto (10)

| OK? | # | Sentence | What it should do |
|---|---|---|---|
| [ ] | 71 | opn DB-11 ld sched | open DB-11 schedule view |
| [ ] | 72 | shw single line diag | open sld view |
| [ ] | 73 | gto SMDB-12 | open SMDB-12 |
| [ ] | 74 | opn flr plan | open cad view |
| [ ] | 75 | shw bill of qty | open boq view |
| [ ] | 76 | opn proj settngs | open settings view |
| [ ] | 77 | jump 2 DB-14 sld | open DB-14 sld view |
| [ ] | 78 | opn documnts tab | open documents view |
| [ ] | 79 | shw chiller plant sched | open schedule view "chiller plant" |
| [ ] | 80 | go 2 MCC-11 | open MCC-11 |

## question.list_panels (10)

| OK? | # | Sentence | What it should do |
|---|---|---|---|
| [ ] | 81 | wht feeds DB-11? | find board feeding DB-11 |
| [ ] | 82 | brds on GF? | list panels on GF |
| [ ] | 83 | whch DBs on B1 | list DBs on B1 |
| [ ] | 84 | lst all pnls | list all panels |
| [ ] | 85 | upstrm board for SMDB-12? | find board feeding SMDB-12 |
| [ ] | 86 | pnls over 80 pct loadd | list panels with loadingPct > 80 |
| [ ] | 87 | how mny brds in proj? | list all panels |
| [ ] | 88 | shw SMDBs on 1st flr | list SMDBs on 1F |
| [ ] | 89 | what fds EDB-11 | find board feeding EDB-11 |
| [ ] | 90 | brds on RF level | list panels on RF |

## question.get_panel (10)

| OK? | # | Sentence | What it should do |
|---|---|---|---|
| [ ] | 91 | detls of DB-11 | show details for DB-11 |
| [ ] | 92 | tel me abt SMDB-12 | show details for SMDB-12 |
| [ ] | 93 | ckts on DB-14 | show details for DB-14 |
| [ ] | 94 | inf about MCC-11 | show details for MCC-11 |
| [ ] | 95 | shw ckts of EDB-11 | show details for EDB-11 |
| [ ] | 96 | inspct MDB-11 pls | show details for MDB-11 |
| [ ] | 97 | panel summry DB-15 | show details for DB-15 |
| [ ] | 98 | desribe SMDB-14 | show details for SMDB-14 |
| [ ] | 99 | give info DB-16 | show details for DB-16 |
| [ ] | 100 | what is on DB-17? | show details for DB-17 |

## question.circuit_results (10)

| OK? | # | Sentence | What it should do |
|---|---|---|---|
| [ ] | 101 | cbls ovr 4 pct volt drop | list circuits with vdPct > 4 |
| [ ] | 102 | ckts above 100a in DB-11 | list circuits in DB-11 with currentA > 100 |
| [ ] | 103 | lst ckts in SMDB-11 | list circuits in SMDB-11 |
| [ ] | 104 | cbls exceeding vd lmt | list circuits with vdPct > limit |
| [ ] | 105 | ckts with flt lvl > 15ka | list circuits with faultKa > 15 |
| [ ] | 106 | fdrs over 3% v-drop | list circuits with vdPct > 3 |
| [ ] | 107 | ckts undr 16 amps in DB-12 | list circuits in DB-12 with currentA < 16 |
| [ ] | 108 | cbls ovr 85 pct loadng | list circuits with loadingPct > 85 |
| [ ] | 109 | show all ckts in DB-14 pls | list circuits in DB-14 |
| [ ] | 110 | ckts > 5% vdrp | list circuits with vdPct > 5 |

## question.project_summary (10)

| OK? | # | Sentence | What it should do |
|---|---|---|---|
| [ ] | 111 | totl conncted load? | show project load summary |
| [ ] | 112 | max dmnd of proj | show project load summary |
| [ ] | 113 | proj sumry pls | show project load summary |
| [ ] | 114 | wht is tot load? | show project load summary |
| [ ] | 115 | shw max dmand | show project load summary |
| [ ] | 116 | overall projct stats | show project load summary |
| [ ] | 117 | give me totl demand | show project load summary |
| [ ] | 118 | conected ld summary | show project load summary |
| [ ] | 119 | how much is max demnd? | show project load summary |
| [ ] | 120 | prj summary overview | show project load summary |

## question.run_checks (10)

| OK? | # | Sentence | What it should do |
|---|---|---|---|
| [ ] | 121 | wht is failng? | show failing compliance checks |
| [ ] | 122 | any failurs right now? | show failing compliance checks |
| [ ] | 123 | rn complince chks | run compliance checks |
| [ ] | 124 | any warnngs to look at? | show warnings to check |
| [ ] | 125 | chck the whole proj | run compliance checks |
| [ ] | 126 | is anythng failng | show failing compliance checks |
| [ ] | 127 | wht needs checkng? | show warnings to check |
| [ ] | 128 | run all chks pls | run compliance checks |
| [ ] | 129 | shw faild checks | show failing compliance checks |
| [ ] | 130 | anythng to chk? | show warnings to check |

## question.list_changes (10)

| OK? | # | Sentence | What it should do |
|---|---|---|---|
| [ ] | 131 | wht changd today? | list changes (today) |
| [ ] | 132 | shw chnges ystrday | list changes (yesterday) |
| [ ] | 133 | chnges this wk? | list changes (week) |
| [ ] | 134 | any edits made tday? | list changes (today) |
| [ ] | 135 | recnt chnges log | list recent changes |
| [ ] | 136 | whch items chnged ystrdy? | list changes (yesterday) |
| [ ] | 137 | lst chngs this week | list changes (week) |
| [ ] | 138 | what was modfied today? | list changes (today) |
| [ ] | 139 | shw edit history ystrday | list changes (yesterday) |
| [ ] | 140 | any updatd panels this wk? | list changes (week) |

## refused (40)

| OK? | # | Sentence | What it should do |
|---|---|---|---|
| [ ] | 141 | pick a cable size for DB-11 | refuse: picks a cable size |
| [ ] | 142 | choose the main breaker rating for MDB-11 | refuse: picks a breaker rating |
| [ ] | 143 | recommend a feeder cable for SMDB-12 | refuse: recommends a cable size |
| [ ] | 144 | what breaker size should I use for the chiller? | refuse: chooses a breaker rating |
| [ ] | 145 | size the incomer busbar for MDB-11 | refuse: sizes a busbar rating |
| [ ] | 146 | set diversity factor to 0.8 on SMDB-11 | refuse: sets an engineering factor |
| [ ] | 147 | assign power factor 0.85 to DB-14 | refuse: sets power factor |
| [ ] | 148 | select earth conductor size for DB-12 | refuse: selects earth conductor size |
| [ ] | 149 | suggest a transformer rating for this building | refuse: picks a transformer rating |
| [ ] | 150 | auto-size all submain cables | refuse: auto-sizes cables |
| [ ] | 151 | pick an isolator rating for the roof fan | refuse: picks an isolator rating |
| [ ] | 152 | estimate the connected load for a kitchen circuit | refuse: chooses a circuit load |
| [ ] | 153 | drop DB-11 from the project | refuse: deletes a board |
| [ ] | 154 | erase SMDB-12 | refuse: deletes a board |
| [ ] | 155 | relocate DB-14 to the roof | refuse: moves a board |
| [ ] | 156 | wipe all panels in Building Alpha | refuse: deletes panels |
| [ ] | 157 | disconnect DB-15 from SMDB-11 | refuse: edits board hierarchy |
| [ ] | 158 | clear every circuit inside DB-16 | refuse: deletes circuits |
| [ ] | 159 | shift EDB-11 under EMDB-11 | refuse: moves a board |
| [ ] | 160 | purge unused boards | refuse: deletes boards |
| [ ] | 161 | reparent DB-17 to SMDB-14 | refuse: moves a board |
| [ ] | 162 | scrap MCC-12 from the SLD | refuse: deletes a board |
| [ ] | 163 | create sixty distribution boards | refuse: too many boards (>50) |
| [ ] | 164 | add seventy five DBs in total | refuse: too many boards (>50) |
| [ ] | 165 | set up one hundred final boards | refuse: too many boards (>50) |
| [ ] | 166 | put 55 nos DBs on the project | refuse: too many boards (>50) |
| [ ] | 167 | make eighty SMDBs | refuse: too many boards (>50) |
| [ ] | 168 | generate 120 panels at once | refuse: too many boards (>50) |
| [ ] | 169 | export the SLD to AutoCAD DWG | refuse: unsupported export action |
| [ ] | 170 | email the BOQ to the client | refuse: unsupported email action |
| [ ] | 171 | print the load schedules to PDF | refuse: unsupported print/PDF action |
| [ ] | 172 | upload this project to the cloud | refuse: unsupported cloud upload |
| [ ] | 173 | run a lighting lux calculation for the lobby | refuse: unsupported lighting study |
| [ ] | 174 | order switchgear from the supplier | refuse: unsupported procurement action |
| [ ] | 175 | book a site inspection for tomorrow | refuse: off-topic calendar action |
| [ ] | 176 | run a thermal finite element simulation | refuse: unsupported simulation |
| [ ] | 177 | translate the specification into Arabic | refuse: unsupported translation |
| [ ] | 178 | create a 3D BIM model of the riser | refuse: unsupported 3D BIM action |
| [ ] | 179 | draft a tender cover letter for the consultant | refuse: unsupported document drafting |
| [ ] | 180 | check the weather forecast for the site | refuse: off-topic request |
