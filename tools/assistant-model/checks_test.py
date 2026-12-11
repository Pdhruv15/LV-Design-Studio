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


if __name__ == "__main__":
    unittest.main()
