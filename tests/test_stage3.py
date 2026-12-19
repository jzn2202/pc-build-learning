import json
from itertools import product
from pathlib import Path
from tempfile import TemporaryDirectory
from unittest import TestCase, mock
from datetime import timedelta

from fastapi.testclient import TestClient
from backend.catalog import DATA, Catalog, canonical, seal, read_templates
from backend.lab import BASE, SCENARIOS, Search, Selection, alternatives, evaluate, review
from backend.main import create_app
from backend.store import database


class TeachingTests(TestCase):
    def setUp(self):
        self.data = json.loads((DATA / "teaching.json").read_text("utf8"))
        self.cat = Catalog(canonical(self.data))

    def test_examples(self):
        self.assertEqual(seal(read_templates(DATA / "templates")), self.data)
        cases = review(self.cat)
        self.assertTrue(all(r["ok"] for r in cases))
        self.assertEqual([r["fen"] for r in cases], [315900, 586900, 587800, 398900])
        with self.assertRaisesRegex(ValueError, "料号.*单位.*修订版.*报价.*测试组"):
            Catalog((DATA / "invalid.json").read_text("utf8"))

    def test_prices(self):
        def price(kits=True, **parts):
            return evaluate(self.cat, Selection(version=1, parts=dict(BASE, **parts), kits=kits, budget=6000))["price"]
        self.assertEqual(price(False)["fen"], 606900)
        self.assertNotIn("q-kit", [q["id"] for q in price(board="m4")["lines"]])
        p = self.cat.pack
        p.as_of += timedelta(days=30)
        self.assertEqual(price()["fen"], 586900)
        p.as_of += timedelta(days=1)
        self.assertEqual(len(price()["missing"]), 8)
        self.assertEqual(price()["fen"], 0)

    def test_search_against_independent_enumeration(self):
        # This fixture has exactly two boards, kits, coolers, disks and supplies.
        # Enumerate article identities and nominal prices without the solver or pricing code.
        expected = []
        for cpu, gpu, board, ram, disk, psu, tower in product(
                ("c4", "c8"), ("mini", "max", "sample"), ("m4", "m5"), ("d4", "d5"),
                ("s1", "s2"), ("p4", "p6"), ("air", "tower")):
            if (gpu, board, ram, psu, tower) != ("mini", "m5", "d5", "p6", "air"):
                continue
            price = (1600 if cpu == "c4" else 2100) + (420 if disk == "s1" else 720)
            expected.append((price + 1880 + 540 + 450 + 110 + 249) * 100)
        s = Search(parts=SCENARIOS["fit"][3], budget=5000, version=1, locked=["case"])
        r = alternatives(self.cat, s)
        self.assertEqual(r["checked"], 192)
        self.assertEqual(r["minimum"], min(expected))
        self.assertEqual(r["gap"], 24900)
        self.assertEqual([v["fen"] for v in r["options"]], sorted(expected)[:3])
        self.assertTrue(all(v["parts"]["case"] == "small" for v in r["options"]))
        self.assertEqual(s.parts["gpu"], "max")
        self.assertEqual(alternatives(self.cat, s, limit=1)["checked"], 1)
        s.budget = 5249
        self.assertEqual(alternatives(self.cat, s)["within"], 1)
        s.locked.append("gpu")
        blocked = alternatives(self.cat, s)
        self.assertIsNone(blocked["gap"])
        self.assertIn("显卡长度", blocked["conflicts"])
        s.parts["gpu"] = "sample"
        missing = alternatives(self.cat, s)
        self.assertIsNone(missing["minimum"])
        self.assertIn("缺价", missing["unknown"])

    def test_change_parts(self):
        def check(**parts):
            report = evaluate(self.cat, Selection(version=1, parts=dict(BASE, **parts), budget=6000))
            return {c["rule"]: c for c in report["checks"]}
        self.assertEqual(check(gpu=None)["D03.output"]["status"], "fail")
        self.assertEqual(check(gpu=None, cpu="c4")["D03.output"]["status"], "pass")
        self.assertIn("超出 20 mm", check(gpu="max", case="small")["D07.length"]["reason"])
        self.assertEqual(check(ram="d4", case="large")["D04.type"]["status"], "fail")
        self.assertEqual(check(case="small")["D10.length"]["status"], "pass")
        self.cat.items["mini"].specs["length"].status = "estimate"
        self.assertEqual(check()["D07.length"]["status"], "unknown")
        with self.assertRaises(ValueError):
            check(psu="m5")


class LocalTests(TestCase):
    def setUp(self):
        tmp = TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.folder = Path(tmp.name) / "独立样本"
        self.path = self.folder / "learning.sqlite3"
        self.client = TestClient(create_app(self.folder), base_url="http://127.0.0.1:8765")
        self.headers = {"Origin":"http://127.0.0.1:8765", "X-Generation":self.get("state")["generation"]}

    def get(self, name):
        return self.client.get("/api/v1/" + name).raise_for_status().json()

    def post(self, name, data=None, code=200):
        response = self.client.post("/api/v1/" + name, headers=self.headers, json=data)
        self.assertEqual(response.status_code, code, response.text[:400])
        return response.json()

    def note(self, text, revision, code=200):
        response = self.client.put("/api/v1/notes/cpu", headers=self.headers,
                                   json=dict(text=text,base_revision=revision))
        self.assertEqual(response.status_code,code)

    def test_foundations_plan(self):
        plan = dict(budget=8000, peripherals=500, monitor="unknown", game="", machines=None, timing="unknown")

        def save(revision, **changes):
            return self.client.put("/api/v1/drafts/foundations", headers=self.headers,
                                   json=dict(base_revision=revision, plan={**plan, **changes}))

        self.assertIsNone(self.get("state")["plan"])
        for bad in ({"budget": 500}, {"machines": 0}, {"machines": 9}, {"game": "x" * 81}, {"budget": 3.5}):
            self.assertEqual(save(0, **bad).status_code, 422)
        self.assertEqual(save(0).status_code, 200)
        self.assertEqual(save(0, budget=9000).status_code, 409)
        self.assertFalse(self.get("state")["records"])
        record = self.post("lab/save", dict(version=1, name="混合用途", parts=BASE, budget=8000,
                                            layout=dict(study_plan=plan, peripherals=500)))
        export = f"lab/saved/{record['id']}/export"
        backup = self.post("backups")
        self.assertEqual(save(1, machines=3, timing="alternate").status_code, 200)
        self.assertEqual(self.get("state")["plan"]["value"]["machines"], 3)
        original = self.get(export)
        self.assertEqual(original["selection"]["layout"]["study_plan"], plan)
        self.assertEqual(original["report"]["price"]["fen"], 636900)
        self.assertEqual(next(c for c in original["report"]["checks"] if c["rule"] == "D13.plan")["status"],
                         "unknown")
        preview = self.post("restores/preview", backup)
        self.assertEqual(preview["after"]["plans"], 1)
        self.post("restores/apply", preview)
        self.assertEqual(self.get("state")["plan"], dict(revision=1, value=plan))
        self.assertEqual(self.get(export), original)

    def test_restore(self):
        self.note("原文", 0)
        self.post("lab/save", dict(version=1, name="第一套", parts=BASE, budget=6000))
        original = self.post("backups")
        preview = self.post("restores/preview", original)
        self.note("改后", 1)
        self.post("restores/apply", preview, 422)
        ticket = self.post("restores/preview", original)
        self.post("restores/apply", ticket)
        self.note("旧页写回", 1, 409)
        self.assertEqual(self.get("state")["records"]["note"]["value"],"原文")
        self.assertEqual(self.get("lab")["saved"][0]["name"], "第一套")
        self.assertEqual(len(self.get("backups")),2)
        self.client = TestClient(create_app(self.folder), base_url="http://127.0.0.1:8765")
        self.assertEqual(self.get("state")["records"]["note"]["value"],"原文")

    def test_damage(self):
        self.note("保留", 0)
        original = self.post("backups")
        ticket = self.post("restores/preview", original)
        target = self.folder / "backups" / original["id"] / "snapshot.sqlite3"
        target.write_bytes(b"broken")
        self.post("restores/apply", ticket, 422)
        self.post("restores/preview", original, 422)
        self.assertEqual(self.get("state")["records"]["note"]["value"],"保留")
        self.post("restores/preview", {"id":"../test"}, 422)
        with mock.patch("backend.recovery.shutil.disk_usage") as usage:
            usage.return_value.free = 0
            self.post("backups", code=422)

    def test_rollback(self):
        original = self.post("backups")
        self.note("不能丢失", 0)
        ticket = self.post("restores/preview", original)
        with mock.patch("backend.recovery.check", side_effect=[None,None,ValueError("模拟切换后验证失败")]):
            self.post("restores/apply", ticket, 422)
        self.assertEqual(self.get("state")["records"]["note"]["value"],"不能丢失")
        self.note("仍可更新",1)

    def test_upgrade(self):
        self.note("旧版",0)
        with database(self.path, write=True) as db:
            db.execute("DROP TABLE lab_imports")
            db.execute("DROP TABLE lab_builds")
            db.execute("DELETE FROM schema_versions WHERE number=3")
        self.client = TestClient(create_app(self.folder), base_url="http://127.0.0.1:8765")
        backup, = self.get("backups")
        self.assertEqual(backup["schema"],2)
        self.assertEqual(backup["reason"],"upgrade")
        self.note("新版",1)
        self.post("restores/apply", self.post("restores/preview",backup))
        self.assertEqual(self.get("state")["records"]["note"]["value"],"旧版")

    def test_import_preview_commit_and_revert(self):
        data = self.get("lab/package")
        self.assertTrue(self.post("imports/preview", data)["duplicate"])
        data["version"] = 2
        self.post("imports/preview",data,422)
        card = data["items"][2]["specs"]["length"]
        card["value"] = 350
        card["raw"] = "350"
        blocked = self.post("imports/preview", seal(data))
        self.assertTrue(blocked["blocked"])
        self.assertEqual([x["name"] for x in blocked["scenarios"] if not x["ok"]],
                         ["独显装机", "显卡 GPU · 实践", "电源 PSU · 实践"])
        card["value"] = 290
        card["raw"] = "290"
        ticket = self.post("imports/preview", seal(data))
        self.assertFalse(ticket["blocked"])
        self.assertEqual(self.get("lab")["version"],1)
        self.post("imports/apply", ticket)
        self.post("imports/apply", ticket,409)
        self.assertTrue(self.post("imports/preview", seal(data))["duplicate"])
        self.assertEqual(self.get("lab")["version"],2)
        self.post("lab/check",dict(version=1, parts=BASE, budget=4000),409)
        backup, = self.get("backups")
        self.post("restores/apply",self.post("restores/preview",backup))
        self.assertEqual(self.get("lab")["version"],1)
