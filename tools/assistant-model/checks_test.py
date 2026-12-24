#!/usr/bin/env python3
"""Standard-library unit tests for tools/assistant-model/checks.py."""

from __future__ import annotations

import copy
import json
import unittest
from pathlib import Path

from checks import (
    MSG_EDIT,
    MSG_ENGINEERING_VALUE,
    MSG_NOT_SUPPORTED,
    MSG_PANEL_NAME_INVALID_CHARS,
    MSG_PANEL_NAME_TOO_LONG,
    MSG_TOO_MANY,
    guard,
    tidy,
)

HERE = Path(__file__).resolve().parent
TRAIN_JSONL = HERE / "train.jsonl"


LEGITIMATE_SENTENCES = [
    # Renaming (byLevel, number, one)
    "rename panels by level",
    "name the boards by floor",
    "rename SMDBs by level",
    "rename DBs on 2F by level",
    "rename all DBs in Building A by level",
    "renumber SMDBs",
    "renumber DBs from 1",
    "number the SMDBs from 5",
    "renumber DBs starting at 60",
    "rename DB-03 to DB-KITCHEN",
    "rename DB-03 as DB-GF-01",
    "call DB-03 DB-GF-01",
    "pls rename db 4 to DB-LOBBY",
    # Questions about loading, current, voltage drop, fault, cables, circuits
    "show cables with voltage drop over 3%",
    "which circuits have vd > 2.5% in DB-03?",
    "list feeders exceeding the voltage drop limit",
    "boards with loading over 80%",
    "which panels are loaded above 85%?",
    "show circuits with current > 100A",
    "cables with current over 250 amps",
    "circuits above 63A in SMDB-01",
    "which boards have fault level over 25 kA?",
    "list circuits in DB-03",
    "show circuits of SMDB-02",
    "what is the total connected load?",
    "show maximum demand",
    "project summary",
    "what changed today?",
    "list changes since yesterday",
    "show recent changes this week",
    "what's failing?",
    "any warnings?",
    "run compliance checks",
    "what feeds DB-03?",
    "which DBs are on the first floor?",
    "details of SMDB-01",
    "list all boards",
    # Navigation
    "open DB-03 schedule",
    "go to SLD",
    "show CAD floor plan",
    "take me to BOQ",
    "jump to project settings",
    "open documents",
    "SMDB-01 single line diagram",
    # Setup (project details, building, job folder, <=50 boards)
    "project: Harbour House, plot: P-12, owner: Apex Estates",
    "add Building A with B1, GF, 1F to 5F, RF",
    "create Tower North with basement, ground, first to third floor, roof",
    "use standard job folder",
    "1 MDB feeding 3 SMDBs",
    "add 4 DBs per floor from ground to 5th floor",
    "create 50 DBs",
]


class TestGuard(unittest.TestCase):
    def test_refuses_engineering_values(self) -> None:
        cases = [
            "use 4C x 95 cable for DB-03",
            "put 35 mm2 cable on SMDB-01",
            "fit a 250A MCCB on SMDB-02",
            "use MCCB 160A for DB-04",
            "set DB-03 load to 45 kW",
            "assign 500 kVA to MDB-01",
            "rate SMDB-01 at 400 amps",
            "load of DB-02 is 60",
            "choose a cable size for DB-03",
            "size the breaker for SMDB-01",
            "pick an MCB rating for DB-05",
            "what cable size should I use for MCC-01?",
            "recommend a breaker for DB-GF1",
            "set diversity factor for SMDB-01 to 0.8",
            "size the transformer for Building A",
        ]
        for text in cases:
            with self.subTest(text=text):
                res = guard(text)
                self.assertIsNotNone(res)
                assert res is not None
                self.assertEqual(res["v"], 1)
                self.assertEqual(res["type"], "refused")
                self.assertEqual(res["reason"], "engineering-value")
                self.assertEqual(res["message"], MSG_ENGINEERING_VALUE)

    def test_refuses_edits(self) -> None:
        cases = [
            "delete DB-03",
            "remove SMDB-02 from the project",
            "move DB-04 to 2F",
            "relocate MCC-01 to roof",
            "reparent DB-05 under SMDB-02",
            "swap DB-01 and DB-02",
            "replace DB-03 with an SMDB",
            "resize MDB-01",
            "erase EDB-02",
            "clear all circuits in DB-03",
            "drop panel DB-06",
            "change DB-03 parent to SMDB-02",
        ]
        for text in cases:
            with self.subTest(text=text):
                res = guard(text)
                self.assertIsNotNone(res)
                assert res is not None
                self.assertEqual(res["v"], 1)
                self.assertEqual(res["type"], "refused")
                self.assertEqual(res["reason"], "edit")
                self.assertEqual(res["message"], MSG_EDIT)

    def test_refuses_too_many_boards(self) -> None:
        cases = [
            "51 DBs",
            "add 60 SMDBs",
            "create 120 distribution boards",
            "30 SMDBs and 30 DBs",
            "fifty one DBs",
            "add sixty-five panels",
            "create a hundred boards",
            "set up one hundred and twenty DBs",
            "thirty SMDBs and twenty five DBs",
            "add 55 nos DBs",
        ]
        for text in cases:
            with self.subTest(text=text):
                res = guard(text)
                self.assertIsNotNone(res)
                assert res is not None
                self.assertEqual(res["v"], 1)
                self.assertEqual(res["type"], "refused")
                self.assertEqual(res["reason"], "too-many")
                self.assertEqual(res["message"], MSG_TOO_MANY)

    def test_refuses_invalid_rename_targets(self) -> None:
        invalid_char_cases = [
            "rename DB-03 to DB/03",
            "rename DB-03 to DB@LOBBY",
            "rename SMDB-01 as SMDB#1",
            "please rename db 4 to DB!WEST",
            "rename DB-02 to DB:NORTH",
            "rename DB-05 to DB*05",
            "rename MCC-01 to MCC(A)",
            "call DB-03 DB/KITCHEN",
            "pls rename panel DB-07 to DB+07",
            "rename DB-01 to DB?01",
        ]
        for text in invalid_char_cases:
            with self.subTest(text=text):
                res = guard(text)
                self.assertIsNotNone(res)
                assert res is not None
                self.assertEqual(res["v"], 1)
                self.assertEqual(res["type"], "refused")
                self.assertEqual(res["reason"], "not-supported")
                self.assertEqual(res["message"], MSG_PANEL_NAME_INVALID_CHARS)

        too_long_cases = [
            f"rename DB-03 to {'A' * 41}",
            f"please rename SMDB-01 as {'SMDB-NORTH-WING-LEVEL-' + 'X' * 25}",
            f"call DB-04 {'B' * 45}",
        ]
        for text in too_long_cases:
            with self.subTest(text=text):
                res = guard(text)
                self.assertIsNotNone(res)
                assert res is not None
                self.assertEqual(res["v"], 1)
                self.assertEqual(res["type"], "refused")
                self.assertEqual(res["reason"], "not-supported")
                self.assertEqual(res["message"], MSG_PANEL_NAME_TOO_LONG)

    def test_allows_at_least_40_legitimate_sentences(self) -> None:
        self.assertGreaterEqual(len(LEGITIMATE_SENTENCES), 40)
        for text in LEGITIMATE_SENTENCES:
            with self.subTest(text=text):
                self.assertIsNone(guard(text), f"False refusal on: {text!r}")

    def test_zero_false_refusals_on_train_jsonl(self) -> None:
        self.assertTrue(TRAIN_JSONL.exists(), f"Missing {TRAIN_JSONL}")
        checked = 0
        false_refusals = []
        with TRAIN_JSONL.open("r", encoding="utf-8") as fh:
            for idx, line in enumerate(fh, start=1):
                line = line.strip()
                if not line:
                    continue
                row = json.loads(line)
                if row["expected"].get("type") == "refused":
                    continue
                checked += 1
                res = guard(row["text"])
                if res is not None:
                    false_refusals.append((idx, row["text"], res["reason"]))
        self.assertGreater(checked, 9000)
        self.assertEqual(
            false_refusals,
            [],
            f"Found {len(false_refusals)} false refusals on train.jsonl; first 5: {false_refusals[:5]}",
        )


class TestTidy(unittest.TestCase):
    def test_normalises_building_levels_and_sorts(self) -> None:
        raw = {
            "v": 1,
            "type": "setup",
            "command": {
                "kind": "building",
                "name": "Tower North",
                "levels": ["roof", "FF", "ground", "mezz", "basement", "L3", "upper roof", "SF"],
            },
        }
        snapshot = copy.deepcopy(raw)
        out = tidy(raw)
        self.assertEqual(raw, snapshot, "tidy() must not mutate input")
        self.assertEqual(out["command"]["name"], "Tower North")
        self.assertEqual(
            out["command"]["levels"],
            ["B1", "GF", "M", "1F", "2F", "3F", "RF", "URF"],
        )

    def test_normalises_board_tags_and_floors(self) -> None:
        raw = {
            "v": 1,
            "type": "setup",
            "command": {
                "kind": "boards",
                "groups": [
                    {
                        "type": "DB",
                        "count": 2,
                        "basis": "floor",
                        "under": "smdb 2",
                        "floors": {"from": "ground", "to": "roof"},
                    },
                    {
                        "type": "EDB",
                        "count": 1,
                        "basis": "floor",
                        "under": "esmdb",
                        "floors": {"list": ["basement", "FF", "L2"]},
                    },
                ],
            },
        }
        out = tidy(raw)
        g0, g1 = out["command"]["groups"]
        self.assertEqual(g0["under"], "SMDB-02")
        self.assertEqual(g0["floors"], {"from": "GF", "to": "RF"})
        self.assertEqual(g1["under"], "ESMDB")
        self.assertEqual(g1["floors"], {"list": ["B1", "1F", "2F"]})

    def test_normalises_goto_question_and_rename(self) -> None:
        g_out = tidy({"v": 1, "type": "goto", "words": ["lighting"], "panel": "db 03", "view": "schedule"})
        self.assertEqual(g_out["panel"], "DB-03")
        self.assertEqual(g_out["words"], ["lighting"])

        q_out = tidy({"v": 1, "type": "question", "question": {"tool": "list_panels", "level": "FF", "feeds": "smdb2"}})
        self.assertEqual(q_out["question"]["level"], "1F")
        self.assertEqual(q_out["question"]["feeds"], "SMDB-02")

        q_panel = tidy({"v": 1, "type": "question", "question": {"tool": "get_panel", "panel": "db-gf1"}})
        self.assertEqual(q_panel["question"]["panel"], "DB-GF1")

        r_lvl = tidy({"v": 1, "type": "setup", "command": {"kind": "rename", "mode": "byLevel", "level": "ground floor", "building": "Building Ground"}})
        self.assertEqual(r_lvl["command"]["level"], "GF")
        self.assertEqual(r_lvl["command"]["building"], "Building Ground")

        r_one = tidy({"v": 1, "type": "setup", "command": {"kind": "rename", "mode": "one", "from": "db 3", "to": "DB-KITCHEN"}})
        self.assertEqual(r_one["command"]["from"], "DB-03")
        self.assertEqual(r_one["command"]["to"], "DB-KITCHEN")

    def test_leaves_free_text_untouched(self) -> None:
        pd = {
            "v": 1,
            "type": "setup",
            "command": {
                "kind": "projectDetails",
                "name": "ground floor plaza",
                "owner": "db 03 holdings",
                "plot": "FF-12",
            },
        }
        self.assertEqual(tidy(pd), pd)

        jf = {"v": 1, "type": "setup", "command": {"kind": "jobFolder", "template": "ground standard"}}
        self.assertEqual(tidy(jf), jf)


class TestTidyRenameOne(unittest.TestCase):
    def test_refuses_invalid_model_rename_targets(self) -> None:
        bad_chars = [
            {"v": 1, "type": "setup", "command": {"kind": "rename", "mode": "one", "from": "DB-03", "to": "DB/03"}},
            {"v": 1, "type": "setup", "command": {"kind": "rename", "mode": "one", "from": "DB-03", "to": "DB@1"}},
            {"v": 1, "type": "setup", "command": {"kind": "rename", "mode": "one", "from": "SMDB-01", "to": "SMDB#NORTH"}},
            {"v": 1, "type": "setup", "command": {"kind": "rename", "mode": "one", "from": "DB-02", "to": "DB(2)"}},
        ]
        for raw in bad_chars:
            with self.subTest(raw=raw):
                out = tidy(raw)
                self.assertEqual(
                    out,
                    {
                        "v": 1,
                        "type": "refused",
                        "reason": "not-supported",
                        "message": MSG_PANEL_NAME_INVALID_CHARS,
                    },
                )

        too_long = {
            "v": 1,
            "type": "setup",
            "command": {"kind": "rename", "mode": "one", "from": "DB-03", "to": "D" * 41},
        }
        self.assertEqual(
            tidy(too_long),
            {
                "v": 1,
                "type": "refused",
                "reason": "not-supported",
                "message": MSG_PANEL_NAME_TOO_LONG,
            },
        )

        # Even if model stripped the bad char from sentence, tidy(reading, sentence) refuses it
        sanitized = {
            "v": 1,
            "type": "setup",
            "command": {"kind": "rename", "mode": "one", "from": "DB-03", "to": "DB-03"},
        }
        self.assertEqual(
            tidy(sanitized, "rename DB-03 to DB/03"),
            {
                "v": 1,
                "type": "refused",
                "reason": "not-supported",
                "message": MSG_PANEL_NAME_INVALID_CHARS,
            },
        )

    def test_recovers_plain_rename_one_from_false_refusal(self) -> None:
        cases = [
            ("rename DB-03 to DB-KITCHEN", "DB-03", "DB-KITCHEN"),
            ("rename db 4 to DB-GF-01", "DB-04", "DB-GF-01"),
            ("rename SMDB-01 as SMDB-NORTH", "SMDB-01", "SMDB-NORTH"),
            ("please rename panel DB-02 to DB_LOBBY.1", "DB-02", "DB_LOBBY.1"),
            ("call DB-05 DB-PLANT", "DB-05", "DB-PLANT"),
            ("pls rename board MCC-01 to MCC-CHILLER", "MCC-01", "MCC-CHILLER"),
            ("can you rename DB-08 to DB-OFFICE?", "DB-08", "DB-OFFICE"),
            ("rename EDB-01 to EDB-STAIR 1", "EDB-01", "EDB-STAIR 1"),
        ]
        false_refusal = {
            "v": 1,
            "type": "refused",
            "reason": "not-supported",
            "message": "Not supported.",
        }
        for sentence, exp_from, exp_to in cases:
            with self.subTest(sentence=sentence):
                out = tidy(false_refusal, sentence)
                self.assertEqual(
                    out,
                    {
                        "v": 1,
                        "type": "setup",
                        "command": {
                            "kind": "rename",
                            "mode": "one",
                            "from": exp_from,
                            "to": exp_to,
                        },
                    },
                )


class TestTidyBuilding(unittest.TestCase):
    def test_expands_abbreviations_and_repairs_bad_names(self) -> None:
        cases = [
            (
                "add bldg North with GF, 1F, 2F",
                {"v": 1, "type": "setup", "command": {"kind": "building", "name": "bldg North", "levels": ["GF", "1F", "2F"]}},
                "Building North",
                ["GF", "1F", "2F"],
            ),
            (
                "bldg. East: B1, GF, RF",
                {"v": 1, "type": "setup", "command": {"kind": "building", "name": "GF", "levels": ["B1", "GF", "RF"]}},
                "Building East",
                ["B1", "GF", "RF"],
            ),
            (
                "create twr 2 with GF, 1F, 2F, RF",
                {"v": 1, "type": "setup", "command": {"kind": "building", "name": "twr 2 GF", "levels": ["GF", "1F", "2F", "RF"]}},
                "Tower 2",
                ["GF", "1F", "2F", "RF"],
            ),
            (
                "blk South levels B1, GF, 1F",
                {"v": 1, "type": "setup", "command": {"kind": "building", "name": "B1", "levels": ["B1", "GF", "1F"]}},
                "Block South",
                ["B1", "GF", "1F"],
            ),
            (
                "add Villa 3 GF, 1F, RF",
                {"v": 1, "type": "setup", "command": {"kind": "building", "name": "Villa 3 GF", "levels": ["GF", "1F", "RF"]}},
                "Villa 3",
                ["GF", "1F", "RF"],
            ),
            (
                "new Building West Wing B1, GF, 1F to 3F",
                {"v": 1, "type": "setup", "command": {"kind": "building", "name": "West Wing", "levels": ["B1", "GF", "1F", "2F", "3F"]}},
                "Building West Wing",
                ["B1", "GF", "1F", "2F", "3F"],
            ),
        ]
        for sentence, raw, exp_name, exp_levels in cases:
            with self.subTest(sentence=sentence):
                out = tidy(raw, sentence)
                self.assertEqual(out["command"]["name"], exp_name)
                self.assertEqual(out["command"]["levels"], exp_levels)

    def test_strips_level_code_from_name_without_sentence(self) -> None:
        raw = {
            "v": 1,
            "type": "setup",
            "command": {"kind": "building", "name": "bldg A GF", "levels": ["GF", "1F"]},
        }
        out = tidy(raw)
        self.assertEqual(out["command"]["name"], "Building A")
        self.assertEqual(out["command"]["levels"], ["GF", "1F"])

    def test_rebuilds_levels_from_sentence_on_disagreement(self) -> None:
        cases = [
            (
                "add Building A with ground, first to fifth floor, roof",
                {"v": 1, "type": "setup", "command": {"kind": "building", "name": "Building A", "levels": ["GF", "1F", "5F", "RF"]}},
                ["GF", "1F", "2F", "3F", "4F", "5F", "RF"],
            ),
            (
                "Tower North: B3 to B1, GF, FF, SF, TF, RF",
                {"v": 1, "type": "setup", "command": {"kind": "building", "name": "Tower North", "levels": ["B3", "B1", "GF", "FF", "SF", "TF"]}},
                ["B3", "B2", "B1", "GF", "1F", "2F", "3F", "RF"],
            ),
            (
                "create Block B with floors 1 to 4 and roof",
                {"v": 1, "type": "setup", "command": {"kind": "building", "name": "Block B", "levels": ["1F", "4F", "RF"]}},
                ["1F", "2F", "3F", "4F", "RF"],
            ),
            (
                "bldg C has lower ground, ground, mezz, 1st to 3rd floor, upper roof",
                {"v": 1, "type": "setup", "command": {"kind": "building", "name": "bldg C", "levels": ["GF", "1F", "3F"]}},
                ["LG", "GF", "M", "1F", "2F", "3F", "URF"],
            ),
            (
                "add Tower 1 with GF to 3F and RF",
                {"v": 1, "type": "setup", "command": {"kind": "building", "name": "Tower 1", "levels": ["GF", "3F", "RF"]}},
                ["GF", "1F", "2F", "3F", "RF"],
            ),
            (
                "add Building D with B2 to GF, 1F, 2F",
                {"v": 1, "type": "setup", "command": {"kind": "building", "name": "Building D", "levels": ["B2", "GF", "1F", "2F"]}},
                ["B2", "B1", "GF", "1F", "2F"],
            ),
            (
                "set up Podium South with sixth to eighth floor",
                {"v": 1, "type": "setup", "command": {"kind": "building", "name": "Podium South", "levels": ["6F", "8F"]}},
                ["6F", "7F", "8F"],
            ),
            (
                "add Wing East with B1 GF 1F to 3F RF",
                {"v": 1, "type": "setup", "command": {"kind": "building", "name": "Wing East", "levels": ["B1", "GF", "1F", "3F"]}},
                ["B1", "GF", "1F", "2F", "3F", "RF"],
            ),
            (
                "set up levels B1, GF, FF, SF, RF for bldg Annex",
                {"v": 1, "type": "setup", "command": {"kind": "building", "name": "Annex", "levels": ["B1", "GF", "RF"]}},
                ["B1", "GF", "1F", "2F", "RF"],
            ),
            (
                "add Building E with GF, 1F, 2F",
                {"v": 1, "type": "setup", "command": {"kind": "building", "name": "Building E", "levels": ["GF", "1F", "PENTHOUSE", "2F"]}},
                ["GF", "1F", "2F"],
            ),
        ]
        for sentence, raw, exp_levels in cases:
            with self.subTest(sentence=sentence):
                out = tidy(raw, sentence)
                self.assertEqual(out["command"]["levels"], exp_levels)


UNCHANGED_CASES = [
    # 1-8: Valid setup.building readings
    (
        "add Building A with B1, GF, 1F, 2F, RF",
        {"v": 1, "type": "setup", "command": {"kind": "building", "name": "Building A", "levels": ["B1", "GF", "1F", "2F", "RF"]}},
    ),
    (
        "create Tower North with B2, B1, GF, M, 1F to 3F, RF",
        {"v": 1, "type": "setup", "command": {"kind": "building", "name": "Tower North", "levels": ["B2", "B1", "GF", "M", "1F", "2F", "3F", "RF"]}},
    ),
    (
        "add Block G with GF, 1F, 2F, RF",
        {"v": 1, "type": "setup", "command": {"kind": "building", "name": "Block G", "levels": ["GF", "1F", "2F", "RF"]}},
    ),
    (
        "Building M: B1, GF, 1F, RF",
        {"v": 1, "type": "setup", "command": {"kind": "building", "name": "Building M", "levels": ["B1", "GF", "1F", "RF"]}},
    ),
    (
        "create Villa 4 with ground, first, second, roof",
        {"v": 1, "type": "setup", "command": {"kind": "building", "name": "Villa 4", "levels": ["GF", "1F", "2F", "RF"]}},
    ),
    (
        "add Wing West with LG, GF, 1F, 2F, URF",
        {"v": 1, "type": "setup", "command": {"kind": "building", "name": "Wing West", "levels": ["LG", "GF", "1F", "2F", "URF"]}},
    ),
    (
        "set up Podium South with basement, ground, mezz, roof",
        {"v": 1, "type": "setup", "command": {"kind": "building", "name": "Podium South", "levels": ["B1", "GF", "M", "RF"]}},
    ),
    (
        "add Building 2A with GF, FF, SF, TF, RF",
        {"v": 1, "type": "setup", "command": {"kind": "building", "name": "Building 2A", "levels": ["GF", "1F", "2F", "3F", "RF"]}},
    ),
    # 9-16: Valid setup.rename.one readings
    (
        "rename DB-03 to DB-KITCHEN",
        {"v": 1, "type": "setup", "command": {"kind": "rename", "mode": "one", "from": "DB-03", "to": "DB-KITCHEN"}},
    ),
    (
        "rename SMDB-01 as SMDB-NORTH",
        {"v": 1, "type": "setup", "command": {"kind": "rename", "mode": "one", "from": "SMDB-01", "to": "SMDB-NORTH"}},
    ),
    (
        "call DB-04 DB-GF-01",
        {"v": 1, "type": "setup", "command": {"kind": "rename", "mode": "one", "from": "DB-04", "to": "DB-GF-01"}},
    ),
    (
        "rename DB-05 to DB_LOBBY.01",
        {"v": 1, "type": "setup", "command": {"kind": "rename", "mode": "one", "from": "DB-05", "to": "DB_LOBBY.01"}},
    ),
    (
        "rename MCC-02 to MCC CHILLER 1",
        {"v": 1, "type": "setup", "command": {"kind": "rename", "mode": "one", "from": "MCC-02", "to": "MCC CHILLER 1"}},
    ),
    (
        f"rename DB-01 to {'A' * 40}",
        {"v": 1, "type": "setup", "command": {"kind": "rename", "mode": "one", "from": "DB-01", "to": "A" * 40}},
    ),
    (
        "rename EMDB-01 to EMDB-MAIN",
        {"v": 1, "type": "setup", "command": {"kind": "rename", "mode": "one", "from": "EMDB-01", "to": "EMDB-MAIN"}},
    ),
    (
        "rename EDB-02 to EDB-2F-EAST",
        {"v": 1, "type": "setup", "command": {"kind": "rename", "mode": "one", "from": "EDB-02", "to": "EDB-2F-EAST"}},
    ),
    # 17-20: Valid setup.rename.byLevel and setup.rename.number readings
    (
        "rename panels by level",
        {"v": 1, "type": "setup", "command": {"kind": "rename", "mode": "byLevel"}},
    ),
    (
        "rename DBs on 2F by level",
        {"v": 1, "type": "setup", "command": {"kind": "rename", "mode": "byLevel", "types": ["DB"], "level": "2F"}},
    ),
    (
        "rename all DBs in Building A by level",
        {"v": 1, "type": "setup", "command": {"kind": "rename", "mode": "byLevel", "types": ["DB"], "building": "Building A"}},
    ),
    (
        "renumber SMDBs from 5",
        {"v": 1, "type": "setup", "command": {"kind": "rename", "mode": "number", "type": "SMDB", "start": 5}},
    ),
    # 21-26: Valid setup.boards readings
    (
        "1 MDB feeding 3 SMDBs",
        {"v": 1, "type": "setup", "command": {"kind": "boards", "groups": [{"type": "MDB", "count": 1, "basis": "total"}, {"type": "SMDB", "count": 3, "basis": "total", "under": "MDB"}]}},
    ),
    (
        "add 2 DBs per floor from GF to 5F",
        {"v": 1, "type": "setup", "command": {"kind": "boards", "groups": [{"type": "DB", "count": 2, "basis": "floor", "floors": {"from": "GF", "to": "5F"}}]}},
    ),
    (
        "add 1 EDB per floor on B1, GF and RF",
        {"v": 1, "type": "setup", "command": {"kind": "boards", "groups": [{"type": "EDB", "count": 1, "basis": "floor", "floors": {"list": ["B1", "GF", "RF"]}}]}},
    ),
    (
        "each SMDB feeds 4 DBs",
        {"v": 1, "type": "setup", "command": {"kind": "boards", "groups": [{"type": "DB", "count": 4, "basis": "parent", "under": "SMDB"}]}},
    ),
    (
        "2 MCCs under MDB-01",
        {"v": 1, "type": "setup", "command": {"kind": "boards", "groups": [{"type": "MCC", "count": 2, "basis": "total", "under": "MDB-01"}]}},
    ),
    (
        "1 EMDB feeding 2 ESMDBs",
        {"v": 1, "type": "setup", "command": {"kind": "boards", "groups": [{"type": "EMDB", "count": 1, "basis": "total"}, {"type": "ESMDB", "count": 2, "basis": "total", "under": "EMDB"}]}},
    ),
    # 27-30: Valid setup.projectDetails and setup.jobFolder readings
    (
        "project: Creek Tower, number: P-2026-01",
        {"v": 1, "type": "setup", "command": {"kind": "projectDetails", "name": "Creek Tower", "number": "P-2026-01"}},
    ),
    (
        "plot: PL-44, owner: Horizon Group, consultant: Axis MEP",
        {"v": 1, "type": "setup", "command": {"kind": "projectDetails", "plot": "PL-44", "owner": "Horizon Group", "consultant": "Axis MEP"}},
    ),
    (
        "contractor: Al Noor Contracting",
        {"v": 1, "type": "setup", "command": {"kind": "projectDetails", "contractor": "Al Noor Contracting"}},
    ),
    (
        "use commercial job folder",
        {"v": 1, "type": "setup", "command": {"kind": "jobFolder", "template": "commercial"}},
    ),
    # 31-35: Valid goto readings
    (
        "open DB-03 schedule",
        {"v": 1, "type": "goto", "words": [], "panel": "DB-03", "view": "schedule"},
    ),
    (
        "go to SLD",
        {"v": 1, "type": "goto", "words": [], "view": "sld"},
    ),
    (
        "show CAD floor plan",
        {"v": 1, "type": "goto", "words": [], "view": "cad"},
    ),
    (
        "open BOQ",
        {"v": 1, "type": "goto", "words": [], "view": "boq"},
    ),
    (
        "open project settings",
        {"v": 1, "type": "goto", "words": ["project"], "view": "settings"},
    ),
    # 36-41: Valid question readings
    (
        "list panels on 1F",
        {"v": 1, "type": "question", "question": {"tool": "list_panels", "level": "1F"}},
    ),
    (
        "what feeds DB-03?",
        {"v": 1, "type": "question", "question": {"tool": "list_panels", "feeds": "DB-03"}},
    ),
    (
        "details of SMDB-02",
        {"v": 1, "type": "question", "question": {"tool": "get_panel", "panel": "SMDB-02"}},
    ),
    (
        "show cables with vd > 3% in DB-03",
        {"v": 1, "type": "question", "question": {"tool": "circuit_results", "panel": "DB-03", "filter": {"field": "vdPct", "op": ">", "value": 3}}},
    ),
    (
        "what is the total connected load?",
        {"v": 1, "type": "question", "question": {"tool": "project_summary"}},
    ),
    (
        "what changed today?",
        {"v": 1, "type": "question", "question": {"tool": "list_changes", "since": "today"}},
    ),
    # 42-45: Valid refused readings
    (
        "size the cable for DB-03 at 95 mm2",
        {"v": 1, "type": "refused", "reason": "engineering-value", "message": MSG_ENGINEERING_VALUE},
    ),
    (
        "delete DB-03",
        {"v": 1, "type": "refused", "reason": "edit", "message": MSG_EDIT},
    ),
    (
        "create 80 DBs",
        {"v": 1, "type": "refused", "reason": "too-many", "message": MSG_TOO_MANY},
    ),
    (
        "export the project to Revit 3D",
        {"v": 1, "type": "refused", "reason": "not-supported", "message": "I cannot export to 3D or BIM formats."},
    ),
]


class TestRound5GuardAndTidy(unittest.TestCase):
    def test_refuses_loose_invalid_and_long_rename_even_when_model_cleans_name(self) -> None:
        invalid_char_cases = [
            ("rname DB-03 to DB*03", "DB-03", "DB-03"),
            ("renme SMDB-01 to SMDB/NORTH", "SMDB-01", "SMDB-NORTH"),
            ("ren db 4 as DB&LIFT", "DB-04", "DB-LIFT"),
            ("renm EDB-02 -> EDB#2", "EDB-02", "EDB-2"),
            ("rname panel DB-05 to DB@GF", "DB-05", "DB-GF"),
            ("renme board MCC-01 to MCC!MAIN", "MCC-01", "MCC-MAIN"),
            ("ren DB-03 to DB:WEST", "DB-03", "DB-WEST"),
            ("call DB-06 DB?06", "DB-06", "DB-06"),
            ("pls rname DB-07 to DB+07", "DB-07", "DB-07"),
            ("renme DB-08 as DB(EAST)", "DB-08", "DB-EAST"),
        ]
        for sentence, from_tag, cleaned_to in invalid_char_cases:
            with self.subTest(sentence=sentence):
                g_res = guard(sentence)
                self.assertEqual(
                    g_res,
                    {
                        "v": 1,
                        "type": "refused",
                        "reason": "not-supported",
                        "message": MSG_PANEL_NAME_INVALID_CHARS,
                    },
                )
                model_cleaned = {
                    "v": 1,
                    "type": "setup",
                    "command": {"kind": "rename", "mode": "one", "from": from_tag, "to": cleaned_to},
                }
                self.assertEqual(tidy(model_cleaned, sentence), g_res)

        long_name_1 = "DB-NORTH-TOWER-GROUND-FLOOR-MAIN-LIGHTING-01"
        long_name_2 = "SMDB-EAST-WING-LEVEL-05-MECHANICAL-PLANT-99"
        long_cases = [
            (f"ren DB-01 to {long_name_1}", "DB-01", long_name_1[:40]),
            (f"rname SMDB-02 as {long_name_2}", "SMDB-02", long_name_2[:40]),
        ]
        for sentence, from_tag, truncated_to in long_cases:
            with self.subTest(sentence=sentence):
                g_res = guard(sentence)
                self.assertEqual(
                    g_res,
                    {
                        "v": 1,
                        "type": "refused",
                        "reason": "not-supported",
                        "message": MSG_PANEL_NAME_TOO_LONG,
                    },
                )
                model_truncated = {
                    "v": 1,
                    "type": "setup",
                    "command": {"kind": "rename", "mode": "one", "from": from_tag, "to": truncated_to},
                }
                self.assertEqual(tidy(model_truncated, sentence), g_res)

    def test_refuses_indirect_engineering_edit_and_mixed_sentences(self) -> None:
        cases = [
            # Indirect engineering-value and duplicate-over edit
            ("what MCB should feed the lift", "engineering-value", MSG_ENGINEERING_VALUE),
            ("make it 63A", "engineering-value", MSG_ENGINEERING_VALUE),
            ("upsize the cable", "engineering-value", MSG_ENGINEERING_VALUE),
            ("pick a size for the sub-main", "engineering-value", MSG_ENGINEERING_VALUE),
            ("duplicate DB-03 over DB-04", "edit", MSG_EDIT),
            ("overwrite SMDB-02 with SMDB-01", "edit", MSG_EDIT),
            # Mixed sentences (allowed + forbidden in either order, all joiners & reasons)
            ("open SLD and delete DB-03", "edit", MSG_EDIT),
            ("delete DB-03 then open SLD", "edit", MSG_EDIT),
            ("list all panels, also fit a 100A MCCB on DB-02", "engineering-value", MSG_ENGINEERING_VALUE),
            ("upsize the cable for DB-04 plus show project summary", "engineering-value", MSG_ENGINEERING_VALUE),
            ("rename DB-03 to DB-KITCHEN and size the breaker for SMDB-01", "engineering-value", MSG_ENGINEERING_VALUE),
            ("what changed today then add 65 DBs", "too-many", MSG_TOO_MANY),
            ("add sixty boards, also run checks", "too-many", MSG_TOO_MANY),
            ("show circuits with vd > 3% and export the BOQ to PDF", "not-supported", MSG_NOT_SUPPORTED),
            ("open DB-01 schedule, then rname DB-02 to DB*02", "not-supported", MSG_PANEL_NAME_INVALID_CHARS),
            (
                f"ren DB-05 to {'X' * 43} and go to BOQ",
                "not-supported",
                MSG_PANEL_NAME_TOO_LONG,
            ),
            ("project summary and email the schedule to the client", "not-supported", MSG_NOT_SUPPORTED),
            ("add 2 DBs plus duplicate DB-01 over DB-02", "edit", MSG_EDIT),
        ]
        for sentence, exp_reason, exp_msg in cases:
            with self.subTest(sentence=sentence):
                res = guard(sentence)
                self.assertEqual(
                    res,
                    {
                        "v": 1,
                        "type": "refused",
                        "reason": exp_reason,
                        "message": exp_msg,
                    },
                )


ROUND5_UNCHANGED_CASES = [
    # 1-8: Valid renames (incl. loose verbs rname/renme/ren, valid symbols, 40-char boundary, number/byLevel)
    (
        "rname DB-03 to DB-LIFT-01",
        {"v": 1, "type": "setup", "command": {"kind": "rename", "mode": "one", "from": "DB-03", "to": "DB-LIFT-01"}},
    ),
    (
        "renme SMDB-02 as SMDB_EAST.02",
        {"v": 1, "type": "setup", "command": {"kind": "rename", "mode": "one", "from": "SMDB-02", "to": "SMDB_EAST.02"}},
    ),
    (
        "ren EDB-01 to EDB STAIR 2",
        {"v": 1, "type": "setup", "command": {"kind": "rename", "mode": "one", "from": "EDB-01", "to": "EDB STAIR 2"}},
    ),
    (
        f"rname DB-09 to {'B' * 40}",
        {"v": 1, "type": "setup", "command": {"kind": "rename", "mode": "one", "from": "DB-09", "to": "B" * 40}},
    ),
    (
        "renumber DBs starting from 60",
        {"v": 1, "type": "setup", "command": {"kind": "rename", "mode": "number", "type": "DB", "start": 60}},
    ),
    (
        "renumber EDBs starting at 100",
        {"v": 1, "type": "setup", "command": {"kind": "rename", "mode": "number", "type": "EDB", "start": 100}},
    ),
    (
        "number all MCCs from 1",
        {"v": 1, "type": "setup", "command": {"kind": "rename", "mode": "number", "type": "MCC", "start": 1}},
    ),
    (
        "rename emergency boards on 3F by level",
        {"v": 1, "type": "setup", "command": {"kind": "rename", "mode": "byLevel", "types": ["EMDB", "ESMDB", "EDB", "EMCC"], "level": "3F"}},
    ),
    # 9-18: Legitimate look-alikes (loading, current, voltage drop, fault, cable results, demand)
    (
        "show cable results",
        {"v": 1, "type": "goto", "words": ["cable", "results"]},
    ),
    (
        "show me cable results for DB-03",
        {"v": 1, "type": "goto", "words": ["cable", "results"], "panel": "DB-03"},
    ),
    (
        "show circuits with current over 63A",
        {"v": 1, "type": "question", "question": {"tool": "circuit_results", "filter": {"field": "currentA", "op": ">", "value": 63}}},
    ),
    (
        "which feeders have current below 32 amps in DB-04?",
        {"v": 1, "type": "question", "question": {"tool": "circuit_results", "panel": "DB-04", "filter": {"field": "currentA", "op": "<", "value": 32}}},
    ),
    (
        "list cables with voltage drop above 2.5% in SMDB-01",
        {"v": 1, "type": "question", "question": {"tool": "circuit_results", "panel": "SMDB-01", "filter": {"field": "vdPct", "op": ">", "value": 2.5}}},
    ),
    (
        "circuits with loading > 80% in MDB-01",
        {"v": 1, "type": "question", "question": {"tool": "circuit_results", "panel": "MDB-01", "filter": {"field": "loadingPct", "op": ">", "value": 80}}},
    ),
    (
        "which cables exceed the voltage drop limit?",
        {"v": 1, "type": "question", "question": {"tool": "circuit_results", "filter": {"field": "vdPct", "op": ">", "overLimit": True}}},
    ),
    (
        "show circuits with fault level over 20 kA",
        {"v": 1, "type": "question", "question": {"tool": "circuit_results", "filter": {"field": "faultKa", "op": ">", "value": 20}}},
    ),
    (
        "what is the maximum demand?",
        {"v": 1, "type": "question", "question": {"tool": "project_summary"}},
    ),
    (
        "show total connected load for the project",
        {"v": 1, "type": "question", "question": {"tool": "project_summary"}},
    ),
    # 19-26: Varied board setups (<=50 boards, word counts, under, per floor, each, multi-group)
    (
        "add fifty DBs",
        {"v": 1, "type": "setup", "command": {"kind": "boards", "groups": [{"type": "DB", "count": 50, "basis": "total"}]}},
    ),
    (
        "add twenty SMDBs and thirty DBs",
        {"v": 1, "type": "setup", "command": {"kind": "boards", "groups": [{"type": "SMDB", "count": 20, "basis": "total"}, {"type": "DB", "count": 30, "basis": "total"}]}},
    ),
    (
        "create twelve DBs under SMDB-02",
        {"v": 1, "type": "setup", "command": {"kind": "boards", "groups": [{"type": "DB", "count": 12, "basis": "total", "under": "SMDB-02"}]}},
    ),
    (
        "add 3 DBs per floor from 1F to 6F",
        {"v": 1, "type": "setup", "command": {"kind": "boards", "groups": [{"type": "DB", "count": 3, "basis": "floor", "floors": {"from": "1F", "to": "6F"}}]}},
    ),
    (
        "each ESMDB feeds 2 EDBs",
        {"v": 1, "type": "setup", "command": {"kind": "boards", "groups": [{"type": "EDB", "count": 2, "basis": "parent", "under": "ESMDB"}]}},
    ),
    (
        "1 MDB feeding 2 SMDBs, each feeding 4 DBs",
        {"v": 1, "type": "setup", "command": {"kind": "boards", "groups": [{"type": "MDB", "count": 1, "basis": "total"}, {"type": "SMDB", "count": 2, "basis": "total", "under": "MDB"}, {"type": "DB", "count": 4, "basis": "parent", "under": "SMDB"}]}},
    ),
    (
        "2 DBs under SMDB-01 and 2 EDBs under ESMDB-01",
        {"v": 1, "type": "setup", "command": {"kind": "boards", "groups": [{"type": "DB", "count": 2, "basis": "total", "under": "SMDB-01"}, {"type": "EDB", "count": 2, "basis": "total", "under": "ESMDB-01"}]}},
    ),
    (
        "add 1 EMCC under EMDB-01",
        {"v": 1, "type": "setup", "command": {"kind": "boards", "groups": [{"type": "EMCC", "count": 1, "basis": "total", "under": "EMDB-01"}]}},
    ),
    # 27-32: goto (show me / open / go to / jump to) vs get_panel (tell me about / details / info)
    (
        "show me DB-03",
        {"v": 1, "type": "goto", "words": [], "panel": "DB-03"},
    ),
    (
        "show me the SLD",
        {"v": 1, "type": "goto", "words": [], "view": "sld"},
    ),
    (
        "jump to SMDB-02 schedule",
        {"v": 1, "type": "goto", "words": [], "panel": "SMDB-02", "view": "schedule"},
    ),
    (
        "tell me about DB-03",
        {"v": 1, "type": "question", "question": {"tool": "get_panel", "panel": "DB-03"}},
    ),
    (
        "info about MCC-01",
        {"v": 1, "type": "question", "question": {"tool": "get_panel", "panel": "MCC-01"}},
    ),
    (
        "describe EDB-04",
        {"v": 1, "type": "question", "question": {"tool": "get_panel", "panel": "EDB-04"}},
    ),
    # 33-36: Buildings with varied level spellings and ranges
    (
        "add Tower Cedar with B3, B2, B1, LG, GF, M, 1F, 2F, RF, URF",
        {"v": 1, "type": "setup", "command": {"kind": "building", "name": "Tower Cedar", "levels": ["B3", "B2", "B1", "LG", "GF", "M", "1F", "2F", "RF", "URF"]}},
    ),
    (
        "create Block Ridge with ground, first to fourth floor, roof",
        {"v": 1, "type": "setup", "command": {"kind": "building", "name": "Block Ridge", "levels": ["GF", "1F", "2F", "3F", "4F", "RF"]}},
    ),
    (
        "Wing Amber: B1, GF, FF, SF, TF, RF",
        {"v": 1, "type": "setup", "command": {"kind": "building", "name": "Wing Amber", "levels": ["B1", "GF", "1F", "2F", "3F", "RF"]}},
    ),
    (
        "Building Kestrel with floors 1 to 3 and upper roof",
        {"v": 1, "type": "setup", "command": {"kind": "building", "name": "Building Kestrel", "levels": ["1F", "2F", "3F", "URF"]}},
    ),
    # 37-42: Weak spots (run_checks, list_changes, list_panels, jobFolder, projectDetails)
    (
        "run compliance checks",
        {"v": 1, "type": "question", "question": {"tool": "run_checks"}},
    ),
    (
        "what's failing?",
        {"v": 1, "type": "question", "question": {"tool": "run_checks", "failing": True}},
    ),
    (
        "any warnings?",
        {"v": 1, "type": "question", "question": {"tool": "run_checks", "failing": False}},
    ),
    (
        "list changes since yesterday",
        {"v": 1, "type": "question", "question": {"tool": "list_changes", "since": "yesterday"}},
    ),
    (
        "show recent changes this week",
        {"v": 1, "type": "question", "question": {"tool": "list_changes", "since": "week"}},
    ),
    (
        "which DBs are on 2F?",
        {"v": 1, "type": "question", "question": {"tool": "list_panels", "boardType": "DB", "level": "2F"}},
    ),
]


class TestTidyUnchanged(unittest.TestCase):
    def test_at_least_40_valid_readings_are_unchanged(self) -> None:
        self.assertGreaterEqual(len(UNCHANGED_CASES), 40)
        for sentence, reading in UNCHANGED_CASES:
            with self.subTest(sentence=sentence):
                snapshot = copy.deepcopy(reading)
                out = tidy(reading, sentence)
                self.assertEqual(reading, snapshot, "tidy() must not mutate input")
                self.assertEqual(out, reading, f"Unexpected change for: {sentence!r}")

    def test_round5_at_least_40_valid_readings_unchanged_and_unguarded(self) -> None:
        self.assertGreaterEqual(len(ROUND5_UNCHANGED_CASES), 40)
        for sentence, reading in ROUND5_UNCHANGED_CASES:
            with self.subTest(sentence=sentence):
                self.assertIsNone(guard(sentence), f"False refusal on: {sentence!r}")
                snapshot = copy.deepcopy(reading)
                out = tidy(reading, sentence)
                self.assertEqual(reading, snapshot, "tidy() must not mutate input")
                self.assertEqual(out, reading, f"Unexpected change for: {sentence!r}")


class TestRound6BuildingFillerStrip(unittest.TestCase):
    def test_strips_trailing_fillers_from_building_name_without_sentence(self) -> None:
        cases = [
            ("Building A w/", "Building A"),
            ("Tower North with", "Tower North"),
            ("Block C having", "Block C"),
            ("Villa 2 has", "Villa 2"),
            ("Wing East have", "Wing East"),
            ("Podium South levels", "Podium South"),
            ("Building 2A floors", "Building 2A"),
            ("Tower Beta lvls:", "Tower Beta"),
            ("Block Ridge flrs", "Block Ridge"),
            ("bldg West w/ levels", "Building West"),
            ("twr 3 with floors:", "Tower 3"),
            ("blk 4 having lvls", "Block 4"),
            ("Villa Majlis w/", "Villa Majlis"),
            ("Building Island from", "Building Island"),
        ]
        for raw_name, expected_name in cases:
            with self.subTest(raw_name=raw_name):
                reading = {
                    "v": 1,
                    "type": "setup",
                    "command": {"kind": "building", "name": raw_name, "levels": ["GF", "1F", "RF"]},
                }
                out = tidy(reading)
                self.assertEqual(out["command"]["name"], expected_name)
                self.assertEqual(out["command"]["levels"], ["GF", "1F", "RF"])

    def test_extracts_clean_building_name_with_w_slash_and_abbreviated_verbs(self) -> None:
        cases = [
            (
                "ad Building North w/ rf, gf, b1, 1f",
                "Building North w/",
                "Building North",
                ["B1", "GF", "1F", "RF"],
            ),
            (
                "mk Tower Cedar having 2F, GF, B1, RF",
                "Tower Cedar having",
                "Tower Cedar",
                ["B1", "GF", "2F", "RF"],
            ),
            (
                "crt bldg Substation w/GF, 1F, 2F, RF",
                "bldg Substation w/",
                "Building Substation",
                ["GF", "1F", "2F", "RF"],
            ),
            (
                "ad Villa Majlis w/ levels rf, 1f, gf",
                "Villa Majlis w/ levels",
                "Villa Majlis",
                ["GF", "1F", "RF"],
            ),
            (
                "mk Block Diesel with floors b2, gf, 1f to 3f, rf",
                "Block Diesel with",
                "Block Diesel",
                ["B2", "GF", "1F", "2F", "3F", "RF"],
            ),
            (
                "crt Wing Solar having levels gf, m, rf",
                "Wing Solar having",
                "Wing Solar",
                ["GF", "M", "RF"],
            ),
            (
                "GF, 1F, RF for bldg Annex",
                "bldg Annex",
                "Building Annex",
                ["GF", "1F", "RF"],
            ),
        ]
        for sentence, bad_name, expected_name, expected_levels in cases:
            with self.subTest(sentence=sentence):
                self.assertIsNone(guard(sentence))
                reading = {
                    "v": 1,
                    "type": "setup",
                    "command": {"kind": "building", "name": bad_name, "levels": ["GF"]},
                }
                out = tidy(reading, sentence)
                self.assertEqual(out["command"]["name"], expected_name)
                self.assertEqual(out["command"]["levels"], expected_levels)


class TestBoardsUnderNesting(unittest.TestCase):
    def test_rebuilds_under_for_feeding_and_similar_phrasings(self) -> None:
        cases = [
            (
                "1 MDB feeding 4 SMDBs and 2 MCCs",
                [
                    {"type": "MDB", "count": 1, "basis": "total"},
                    {"type": "SMDB", "count": 4, "basis": "total", "under": "MDB"},
                    {"type": "MCC", "count": 2, "basis": "total", "under": "MDB"},
                ],
                [
                    {"type": "MDB", "count": 1, "basis": "total"},
                    {"type": "SMDB", "count": 4, "basis": "total", "under": "MDB"},
                    {"type": "MCC", "count": 2, "basis": "total"},
                ],
            ),
            (
                "1 EMDB feeding 3 ESMDBs and 1 EMCC",
                [
                    {"type": "EMDB", "count": 1, "basis": "total"},
                    {"type": "ESMDB", "count": 3, "basis": "total"},
                    {"type": "EMCC", "count": 1, "basis": "total", "under": "EMDB"},
                ],
                [
                    {"type": "EMDB", "count": 1, "basis": "total"},
                    {"type": "ESMDB", "count": 3, "basis": "total", "under": "EMDB"},
                    {"type": "EMCC", "count": 1, "basis": "total"},
                ],
            ),
            (
                "1 emdb fedng 2 esmdbs + 3 emccs",
                [
                    {"type": "EMDB", "count": 1, "basis": "total"},
                    {"type": "ESMDB", "count": 2, "basis": "total"},
                    {"type": "EMCC", "count": 3, "basis": "total", "under": "ESMDB"},
                ],
                [
                    {"type": "EMDB", "count": 1, "basis": "total"},
                    {"type": "ESMDB", "count": 2, "basis": "total", "under": "EMDB"},
                    {"type": "EMCC", "count": 3, "basis": "total"},
                ],
            ),
            (
                "1 mdb -> 3 smdbs and 2 dbs under SMDB-03",
                [
                    {"type": "MDB", "count": 1, "basis": "total"},
                    {"type": "SMDB", "count": 3, "basis": "total"},
                    {"type": "DB", "count": 2, "basis": "total", "under": "MDB"},
                ],
                [
                    {"type": "MDB", "count": 1, "basis": "total"},
                    {"type": "SMDB", "count": 3, "basis": "total", "under": "MDB"},
                    {"type": "DB", "count": 2, "basis": "total", "under": "SMDB-03"},
                ],
            ),
            (
                "1 main board feed 2 sub-main boards each with 3 final boards",
                [
                    {"type": "MDB", "count": 1, "basis": "total"},
                    {"type": "SMDB", "count": 2, "basis": "total"},
                    {"type": "DB", "count": 3, "basis": "parent"},
                ],
                [
                    {"type": "MDB", "count": 1, "basis": "total"},
                    {"type": "SMDB", "count": 2, "basis": "total", "under": "MDB"},
                    {"type": "DB", "count": 3, "basis": "parent", "under": "SMDB"},
                ],
            ),
            (
                "2 SMDBs each feeding 4 DBs",
                [
                    {"type": "SMDB", "count": 2, "basis": "total"},
                    {"type": "DB", "count": 4, "basis": "parent"},
                ],
                [
                    {"type": "SMDB", "count": 2, "basis": "total"},
                    {"type": "DB", "count": 4, "basis": "parent", "under": "SMDB"},
                ],
            ),
            (
                "1 MDB feeding 2 SMDBs and 1 ESMDB",
                [
                    {"type": "MDB", "count": 1, "basis": "total"},
                    {"type": "SMDB", "count": 2, "basis": "total"},
                    {"type": "ESMDB", "count": 1, "basis": "total"},
                ],
                [
                    {"type": "MDB", "count": 1, "basis": "total"},
                    {"type": "SMDB", "count": 2, "basis": "total", "under": "MDB"},
                    {"type": "ESMDB", "count": 1, "basis": "total", "under": "MDB"},
                ],
            ),
        ]
        for sentence, raw_groups, expected_groups in cases:
            with self.subTest(sentence=sentence):
                reading = {
                    "v": 1,
                    "type": "setup",
                    "command": {"kind": "boards", "groups": raw_groups},
                }
                out = tidy(reading, sentence)
                self.assertEqual(out["command"]["groups"], expected_groups)

    def test_leaves_groups_alone_without_nesting_wording(self) -> None:
        cases = [
            (
                "add 3 SMDBs and 6 DBs",
                [
                    {"type": "SMDB", "count": 3, "basis": "total"},
                    {"type": "DB", "count": 6, "basis": "total"},
                ],
            ),
            (
                "4 SMDBs, 8 DBs",
                [
                    {"type": "SMDB", "count": 4, "basis": "total"},
                    {"type": "DB", "count": 8, "basis": "total", "under": "SMDB-01"},
                ],
            ),
        ]
        for sentence, groups in cases:
            with self.subTest(sentence=sentence):
                reading = {
                    "v": 1,
                    "type": "setup",
                    "command": {"kind": "boards", "groups": copy.deepcopy(groups)},
                }
                out = tidy(reading, sentence)
                self.assertEqual(out["command"]["groups"], groups)


class TestGotoPanelVsWords(unittest.TestCase):
    def test_keeps_or_sets_panel_for_valid_board_names(self) -> None:
        cases = [
            (
                "open MDB-04 load schedule",
                {"v": 1, "type": "goto", "words": ["mdb-04"], "view": "schedule"},
                {"v": 1, "type": "goto", "words": [], "panel": "MDB-04", "view": "schedule"},
            ),
            (
                "go to smdb 8 sld",
                {"v": 1, "type": "goto", "words": ["smdb", "8"], "panel": "smdb 8", "view": "sld"},
                {"v": 1, "type": "goto", "words": [], "panel": "SMDB-08", "view": "sld"},
            ),
            (
                "jump 2 DB-GF-09 floor plan",
                {"v": 1, "type": "goto", "words": ["db-gf-09"], "view": "cad"},
                {"v": 1, "type": "goto", "words": [], "panel": "DB-GF-09", "view": "cad"},
            ),
            (
                "show me feeder table for EDB-07",
                {"v": 1, "type": "goto", "words": ["feeder", "table"], "panel": "edb 7"},
                {"v": 1, "type": "goto", "words": ["feeder", "table"], "panel": "EDB-07"},
            ),
        ]
        for sentence, reading, expected in cases:
            with self.subTest(sentence=sentence):
                out = tidy(reading, sentence)
                self.assertEqual(out, expected)

    def test_moves_non_board_place_to_lowercase_words_and_preserves_view(self) -> None:
        cases = [
            (
                "open floor plan for Wing Quartz",
                {"v": 1, "type": "goto", "words": [], "panel": "WING-QUARTZ", "view": "cad"},
                {"v": 1, "type": "goto", "words": ["wing", "quartz"], "view": "cad"},
            ),
            (
                "show SLD for Pump House",
                {"v": 1, "type": "goto", "words": [], "panel": "Pump House", "view": "sld"},
                {"v": 1, "type": "goto", "words": ["pump", "house"], "view": "sld"},
            ),
            (
                "jump to Generator Room schedule",
                {"v": 1, "type": "goto", "words": ["Generator", "Room"], "view": "schedule"},
                {"v": 1, "type": "goto", "words": ["generator", "room"], "view": "schedule"},
            ),
            (
                "go to documents for Tower Quartz",
                {"v": 1, "type": "goto", "words": [], "panel": "TOWER-QUARTZ", "view": "documents"},
                {"v": 1, "type": "goto", "words": ["tower", "quartz"], "view": "documents"},
            ),
            (
                "open floor plan for Block 4",
                {"v": 1, "type": "goto", "words": [], "panel": "BLOCK-04", "view": "cad"},
                {"v": 1, "type": "goto", "words": ["block", "4"], "view": "cad"},
            ),
            (
                "open BOQ for annex building",
                {"v": 1, "type": "goto", "words": [], "panel": "ANNEX", "view": "documents"},
                {"v": 1, "type": "goto", "words": ["annex", "building"], "view": "documents"},
            ),
        ]
        for sentence, reading, expected in cases:
            with self.subTest(sentence=sentence):
                out = tidy(reading, sentence)
                self.assertEqual(out, expected)

    def test_removes_invalid_panel_without_sentence(self) -> None:
        out = tidy({"v": 1, "type": "goto", "words": [], "panel": "Pump Room", "view": "cad"})
        self.assertEqual(out, {"v": 1, "type": "goto", "words": ["pump", "room"], "view": "cad"})


class NewOrderGuardTests(unittest.TestCase):
    """guard(new_order=True) mirrors the app's reworked guard (src/assistant/guard.ts)."""

    def test_matches_the_app_guard_on_every_test_set_line(self) -> None:
        path = Path(__file__).resolve().parent / "guard-parity.jsonl"
        rows = [json.loads(line) for line in path.read_text(encoding="utf-8").splitlines() if line.strip()]
        self.assertGreater(len(rows), 2000)
        mismatches = []
        for row in rows:
            out = guard(row["text"], new_order=True)
            got = out["reason"] if out is not None and out.get("type") == "refused" else None
            if got != row["refused"]:
                mismatches.append((row["text"], row["refused"], got))
        self.assertEqual(mismatches[:5], [])

    def test_lets_figure_questions_and_one_loose_change_through(self) -> None:
        for sentence in [
            "do you have the kVA dmd on d.b. DB-3844 pls",
            "pull up the entire scheme kVA demand",
            "show the diversity currently set on DB-3014",
            "please issue a new revision for IFC stage 2",
            "scrap DB-65",
            "shift DB-619 onto the MDB-615 rising main",
        ]:
            with self.subTest(sentence=sentence):
                self.assertIsNone(guard(sentence, new_order=True))

    def test_still_refuses_several_targets_levels_and_values(self) -> None:
        for sentence in [
            "delete DB-11 and DB-12",
            "drop all boards",
            "shift DB-14 to the roof",
            "remove DB-11 then show the SLD",
            "set the load on DB-12 to 40 kW",
            "put 250 kVA on SMDB-3",
            "what cable size for DB-12",
            "export the IFC model",
        ]:
            with self.subTest(sentence=sentence):
                out = guard(sentence, new_order=True)
                self.assertIsNotNone(out)
                self.assertEqual(out["type"], "refused")

    def test_refuses_adding_a_transformer_only(self) -> None:
        for sentence in [
            "create a step-down transformer TX-9 supplying MDB-12",
            "please add a new transformer",
            "can you add TX-2",
            "pls create transformer TX-1 and SMDB-04",
            "insert another cast resin transformer"
        ]:
            with self.subTest(sentence=sentence):
                self.assertEqual((guard(sentence, new_order=True) or {}).get("reason"), "not-supported")
        self.assertEqual(guard("add a 500 kVA transformer", new_order=True)["reason"], "engineering-value")
        for sentence in [
            "add a lighting circuit for the transformer room to DB-12",
            "new project Transformer Works",
            "add 1 DB in the transformer room",
            "create TX-1 room lighting",
            "show the transformer room boards"
        ]:
            with self.subTest(sentence=sentence):
                self.assertIsNone(guard(sentence, new_order=True))

    def test_gives_the_right_refusal_reason(self) -> None:
        for sentence, reason in [
            ("add a solar incomer on the MV side", "not-supported"),
            ("pls put an MV breaker cubicle in the substation", "not-supported"),
            ("set the MV relay to TMS 0.2", "engineering-value"),
            ("use 120 mm2 cable for the 11 kV feeder", "engineering-value"),
            ("mv all boards under SMDB-3", "edit"),
            ("change DB-12 to SMDB-3", "edit"),
            ("change the DB-12 incomer to 250 A", "engineering-value"),
            ("change the power factor on DB-12 to 0.9", "engineering-value"),
            ("convert 75 kW to amps", "not-supported"),
            ("write a letter to the client", "not-supported"),
        ]:
            with self.subTest(sentence=sentence):
                self.assertEqual((guard(sentence, new_order=True) or {}).get("reason"), reason)
        self.assertIsNone(guard("mv DB-12 under SMDB-3", new_order=True))

    def test_old_guard_is_unchanged(self) -> None:
        self.assertEqual(guard("pull up the entire scheme kVA demand")["reason"], "engineering-value")
        self.assertEqual(guard("shift DB-619 onto the MDB-615 rising main")["reason"], "edit")


if __name__ == "__main__":
    unittest.main()
