"""Reproducible T01–T17, independent of the user's working database."""

import json
from copy import deepcopy
from pathlib import Path
from tempfile import TemporaryDirectory
from unittest import TestCase

from fastapi.testclient import TestClient

from backend.catalog import Catalog, DATA, seal
from backend.lab import BASE, Selection, Search, evaluate, alternatives, gpu_groups
from backend.layout import Layout
from backend.main import create_app
from backend.reports import changes


class Diagnostics(TestCase):
    def setUp(self):
        self.cat = Catalog((DATA / "teaching.json").read_text("utf8"))

    def selection(self, parts=None, **layout):
        return Selection(parts={**BASE, **(parts or {})}, budget=6000, version=1, layout=Layout(**layout))

    def inspect(self, parts=None, **layout):
        r = evaluate(self.cat, self.selection(parts, **layout))
        for c in r["checks"]:
            self.assertTrue(c["reason"])
            self.assertTrue(c["rule"] and c["reason"])
            self.assertNotIn("lesson", c)
        return {c["rule"]: c for c in r["checks"]}

    def test_t01_bios(self):
        self.assertEqual(self.inspect(bios="unknown")["D01.bios"]["status"], "unknown")
        self.assertEqual(self.inspect(bios="V1")["D01.bios"]["status"], "warning")
        self.assertEqual(self.inspect()["D01.bios"]["status"], "pass")

    def test_t02_display(self):
        p = dict(gpu=None, cpu="c4")
        self.assertEqual(self.inspect(p)["D03.output"]["status"], "pass")
        self.assertEqual(self.inspect(p)["D07.length"]["status"], "not_applicable")
        self.assertEqual(self.inspect(dict(gpu=None))["D03.output"]["status"], "fail")
        self.cat.items["c4"].specs["igpu"].status = "missing"
        self.assertEqual(self.inspect(p)["D03.output"]["status"], "unknown")

    def test_t03_memory(self):
        c = self.inspect(ram_sets=2)
        self.assertIn("4 / 2", c["D04.slots"]["reason"])
        self.assertEqual(c["D04.slots"]["status"], "fail")
        self.assertEqual(self.inspect(dict(ram="d4"))["D04.type"]["status"], "fail")
        self.assertEqual(evaluate(self.cat, self.selection(ram_sets=2))["price"]["fen"], 640900)

    def test_t04_shared_slots(self):
        plan = dict(second="s1", sata="SATA2", expansion="slot2")
        c = self.inspect(**plan)
        self.assertIn("SATA 1 空闲", c["D05.shared"]["reason"])
        self.assertEqual(c["D06.card"]["status"], "fail")
        plan["sata"] = "both"
        self.assertNotIn("空闲", self.inspect(**plan)["D05.shared"]["reason"])
        plan["sata"] = "SATA1"
        c = self.inspect(**plan)
        self.assertEqual(c["D05.shared"]["status"], "pass")
        self.assertEqual(c["D06.card"]["status"], "fail")
        self.assertEqual(self.inspect(**plan, sharing="unknown")["D05.shared"]["status"], "unknown")
        self.assertEqual(evaluate(self.cat, self.selection(**plan))["price"]["fen"], 628900)

    def test_t05_layout(self):
        self.cat.items["large"].specs["limit"].value = 330
        p = dict(gpu="max")
        self.assertEqual(self.inspect(p, radiator="unknown")["D07.length"]["status"], "unknown")
        self.assertIn("超出 15 mm", self.inspect(p, radiator="measured", net_mm=305)["D07.length"]["reason"])
        self.assertEqual(self.inspect(p, radiator="measured", net_mm=320)["D07.length"]["status"], "pass")

    def test_t06_lift_and_rack(self):
        self.assertIn("170 / 168", self.inspect(dict(cooler="tower", ram="d4"))["D08.height"]["reason"])
        self.assertEqual(self.inspect(rack=False, sata="SATA1")["D10.bays"]["status"], "fail")

    def test_t07_headers(self):
        c = self.inspect(dict(psu="p4"), front="required")
        self.assertEqual(c["D09.load"]["status"], "pass")
        self.assertEqual(c["D09.plugs"]["status"], "fail")
        self.assertEqual(c["D11.header"]["status"], "fail")
        self.assertEqual(self.inspect(front="usb")["D11.header"]["status"], "warning")

    def test_t08_workloads(self):
        a = self.inspect(workload="office")
        b = self.inspect(workload="inference", sessions=2)
        self.assertEqual(a["D07.length"], b["D07.length"])
        self.assertEqual(b["D13.vram"]["status"], "pass")
        self.assertEqual(self.inspect(workload="inference", sessions=3)["D13.vram"]["status"], "fail")
        self.assertEqual(self.inspect(workload="gaming")["D12.task"]["status"], "unknown")
        self.assertIn("模拟", self.inspect(workload="render")["D12.task"]["reason"])

    def test_mixed_plan_capacity(self):
        plan = dict(budget=8000, peripherals=700, game="", monitor="unknown", timing="together", machines=2)

        def result(**changes):
            return self.inspect(study_plan={**plan, **changes})["D13.plan"]

        self.assertNotIn("D13.plan", self.inspect())
        self.assertEqual(result()["status"], "pass")
        self.assertIn("30 GB", result()["reason"])
        self.assertEqual(result(machines=3)["status"], "fail")
        self.assertIn("20 GB", result(timing="alternate")["reason"])
        self.assertEqual(result(timing="unknown")["status"], "unknown")
        self.assertEqual(result(machines=None)["status"], "unknown")
        self.cat.items["d5"].specs["capacity"].status = "estimate"
        self.assertEqual(result()["status"], "unknown")

    def test_t09_invalid_bundle(self):
        old = evaluate(self.cat, self.selection())
        self.cat.pack.quotes = [q for q in self.cat.pack.quotes if "m4" not in q.items]
        now = evaluate(self.cat, self.selection(dict(board="m4")))
        diff = changes(old, now)
        self.assertIsNone(diff["delta"])
        self.assertIn("q-kit", diff["bundles"])
        self.assertTrue(diff["missing"])
        r = alternatives(self.cat, Search(parts=BASE, budget=10, locked=["gpu"], version=1))
        self.assertTrue(r["options"])
        self.assertTrue(all(o["parts"]["gpu"] == "mini" for o in r["options"]))

    def test_t10_recheck_export(self):
        tmp = TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        origin = "http://127.0.0.1:8765"
        c = TestClient(create_app(Path(tmp.name)), base_url=origin)
        prefix = "/api/v1/"
        headers = {"Origin": origin, "X-Generation": c.get(prefix + "state").json()["generation"]}

        def post(k, data):
            return c.post(prefix + k, headers=headers, json=data).raise_for_status().json()

        def export(key):
            return c.get(prefix + "lab/saved/" + key + "/export").raise_for_status().json()

        key = post("lab/save", dict(name="原始", **self.selection().model_dump()))["id"]
        frozen = export(key)
        source = json.loads(self.cat.text)
        source["version"] = 2
        source["items"][2]["specs"]["length"].update(value=290, raw="290")
        ticket = post("imports/preview", seal(source))
        self.assertFalse(ticket["blocked"])
        post("imports/apply", ticket)
        preview = post("lab/saved/" + key + "/preview", {})
        self.assertIn("D07.length", [r["rule"] for r in preview["changes"]["checks"]])
        updated = export(post("lab/recheck", preview)["id"])
        self.assertEqual(export(key), frozen)
        self.assertEqual(updated["parent"], key)
        self.assertNotEqual(updated["report"]["digest"], frozen["report"]["digest"])
        self.assertIn("290", str(updated["changes"]))
        self.assertTrue(updated["sources"] and frozen["sources"])

    def test_t11_disputed(self):
        self.assertEqual(self.inspect(included="unknown")["D02.included"]["status"], "unknown")
        bundled = evaluate(self.cat, self.selection(included="confirmed"))
        self.assertEqual(bundled["price"]["fen"], 575900)
        self.assertNotIn("q-air", [r["id"] for r in bundled["price"]["lines"]])
        mount = self.cat.items["air"].specs["mount"]
        mount.status = "missing"
        self.assertEqual(self.inspect()["D02.mount"]["status"], "unknown")
        mount.status = "given"
        c = self.inspect(workload="vm", software="disputed")
        self.assertEqual(c["D02.mount"]["status"], "pass")
        self.assertEqual(c["D13.software"]["status"], "unknown")

    def test_t12_exact_board(self):
        (group,) = gpu_groups(self.cat)
        self.assertEqual(group["status"], "unknown")
        self.assertEqual([r["length"] for r in group["items"]], [280, 320, None])
        items = [r["id"] for r in group["items"]]
        self.assertEqual(
            [self.inspect(dict(gpu=i, case="small"))["D07.length"]["status"] for i in items],
            ["pass", "fail", "unknown"],
        )
        self.assertIn("20 mm", self.inspect(dict(gpu="max", case="small"))["D07.length"]["reason"])
        with self.assertRaises(ValueError):
            self.inspect(dict(gpu="G8"))

    def test_t13_estimates(self):
        self.cat.items["mini"].specs["height"].status = "estimate"
        self.assertEqual(self.inspect()["D06.physical"]["status"], "unknown")
        self.assertTrue(evaluate(self.cat, self.selection(dict(gpu="sample")))["price"]["missing"])

    def test_t14_preview(self):
        s = self.selection(dict(gpu="max", case="small", ram="d4"))
        original = deepcopy(s)
        before = evaluate(self.cat, s)
        after = evaluate(self.cat, self.selection(dict(gpu="max", ram="d4")))
        self.assertEqual(s, original)
        changed = {x["rule"]: x for x in changes(before, after)["checks"]}
        self.assertEqual(changed["D07.length"]["after"], "pass")
        self.assertTrue(any(c["rule"] == "D04.type" and c["status"] == "fail" for c in after["checks"]))

    def test_t15_added_disk(self):
        original = self.selection(sata="SATA2")
        proposal = self.selection(sata="SATA2", second="s2")
        delta = changes(evaluate(self.cat, original), evaluate(self.cat, proposal))
        self.assertEqual(delta["delta"], 72000)
        self.assertIn("D05.shared", [x["rule"] for x in delta["checks"]])
        self.assertIsNone(original.layout.second)

    def test_t16_gap(self):
        # Locked, reused graphics card. External display belongs to this budget.
        s = Search(
            parts=BASE,
            budget=5000,
            version=1,
            locked=[k for k in BASE if k not in ("board", "disk")],
            layout=Layout(reused={"gpu": "mini"}, peripherals=1271),
        )
        next(q for q in self.cat.pack.quotes if q.id == "q-s2").fen = 66000
        other = deepcopy(self.cat.items["m5"])
        other.id = "m5-alt"
        self.cat.items[other.id] = other
        self.cat.pack.support.append(self.cat.pack.support[1].model_copy(update={"board": other.id}))
        result = alternatives(self.cat, s)
        self.assertEqual([result["minimum"], result["gap"]], [526000, 26000])
        self.assertEqual(result["options"][0]["fen"], 550000)
        self.assertIn("缺价", result["unknown"])
        self.assertEqual(s.budget, 5000)
        s.budget = 5260
        self.assertEqual(alternatives(self.cat, s)["within"], 1)

    def test_procurement_and_constraints(self):
        price = evaluate(self.cat, self.selection(reused={"gpu": "mini"}, shipping=20, paid=500, sold=120))[
            "price"
        ]
        self.assertEqual((price["fen"], price["pending"], price["net"]), (400900, 350900, 388900))
        with self.assertRaises(ValueError):
            self.inspect(reused={"cpu": "c4"})
        report = evaluate(self.cat, self.selection(workload="vm"))
        self.assertEqual({c["rule"][:3] for c in report["checks"]}, {f"D{i:02}" for i in range(1, 15)})

    def test_t17_unverified(self):
        s = Search(parts=BASE, version=1, budget=5000, layout=Layout(monitor="unknown"))
        result = alternatives(self.cat, s)
        self.assertIsNone(result["minimum"])
        self.assertIsNone(result["gap"])
        self.assertIn("显示链路", result["unknown"])
        self.assertFalse(result["options"])
