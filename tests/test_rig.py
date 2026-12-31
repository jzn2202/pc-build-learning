from pathlib import Path
from tempfile import TemporaryDirectory
from unittest import TestCase
from fastapi.testclient import TestClient
from backend.main import create_app
from backend.rig import evaluate, Plan


class RealTests(TestCase):
    def setUp(self):
        d = TemporaryDirectory()
        self.addCleanup(d.cleanup)
        self.dir = Path(d.name) / "isolated"
        self.connect()

    def connect(self):
        url = "http://127.0.0.1:8765"
        self.c = TestClient(create_app(self.dir), base_url=url)
        self.headers = {"Origin": url, "X-Generation": self.get("state")["generation"]}
        self.data = self.get("real")

    def get(self, k):
        return self.c.get("/api/v1/" + k).raise_for_status().json()

    def post(self, k, v, code=200):
        r = self.c.post("/api/v1/" + k, json=v, headers=self.headers)
        self.assertEqual(r.status_code, code, r.text[:200])
        return r.json()

    def test_coverage(self):
        t = self.data
        self.assertEqual(len(t["items"]), 370)
        self.assertEqual(len(t["presets"]), 7)
        for p in t["presets"]:
            result = self.post("real/check", p)
            self.assertIsNone(result["total"])
            self.assertFalse([c for c in result["checks"] if c["status"] == "冲突"])
        plan = Plan(**t["presets"][0])
        for i in t["items"].values():
            original = plan.parts[i["kind"]]
            plan.parts[i["kind"]] = i["id"]
            evaluate(plan, t["items"], {})
            plan.parts[i["kind"]] = original

    def test_diagnosis(self):
        p = self.data["presets"][1]
        p.update(bios="1300", layout="radiator360")
        p["parts"]["gpu"] = "prime-5070"
        r = self.post("real/check", p)
        self.assertEqual(
            {c["rule"] for c in r["checks"] if c["status"] == "冲突"},
            {"固件", "显卡长度"},
        )
        p["parts"]["gpu"] = p["parts"]["ram"]
        self.post("real/check", p, 422)

    def put_doc(self, path, value, revision=0, code=200):
        response = self.c.put(
            "/api/v1/desk/" + path,
            headers=self.headers,
            json=dict(revision=revision, value=value),
        )
        self.assertEqual(response.status_code, code, response.text[:500])
        return response.json()

    def archive(self):
        key = self.post("backups", {})["id"]
        return (
            self.c.get("/api/v1/backups/" + key + "/transfer")
            .raise_for_status()
            .content
        )

    def transfer(self, raw, code=200):
        r = self.c.post("/api/v1/transfers/preview", headers=self.headers, content=raw)
        self.assertEqual(r.status_code, code, r.text[:300])
        return r.json()

    def test_device_edits(self):
        from copy import deepcopy

        v = dict(
            name="家用主机",
            owned=["disk"],
            done=["boot"],
            review="正常",
            plan=deepcopy(self.data["presets"][2]),
        )
        self.put_doc("device/home", v)
        self.put_doc("device/home", v, 0, 409)
        self.put_doc("device/spare", v)
        v["plan"]["parts"]["gpu"] = None
        self.put_doc("device/home", v, 1, 422)
        v["changes"] = [
            dict(
                kind="gpu",
                old="prime-5070",
                new=None,
                day="2026-12-31",
                reason="改核显",
            )
        ]
        self.put_doc("device/home", v, 1)
        self.put_doc("device/home", dict(v, owned=["gpu"]), 2, 422)
        self.put_doc("device/home", dict(v, done=["bogus"]), 2, 422)
        self.put_doc("device/home", dict(v, changes=[]), 2, 422)
        self.assertEqual(len(self.get("desk")["device"]), 2)

    def test_transfer_roundtrip(self):
        from backend.market import today

        self.load_quotes()
        p = self.data["presets"][2]
        gpu = p["parts"]["gpu"]
        current = self.get("real")
        rev = current["digest"]
        snapshot = self.post("real/save?digest=" + rev, p)
        self.assertEqual(snapshot["value"]["report"]["total"], 80000)
        p["parent"] = snapshot["id"]
        self.put_doc(
            "device/office",
            dict(
                name="主机",
                owned=["cpu"],
                done=["mount", "boot"],
                review="正常",
                plan=p,
                favorites=[gpu],
            ),
        )
        self.put_doc("favorites/current", dict(ids=[gpu]))
        self.put_doc("profile/photo", p)
        self.put_doc("draft/current", p)
        self.put_doc("card/photo", dict(original="外部清单", memo="待核对", match=gpu))
        old = current["items"][gpu]["spec"]["length"]
        correction = dict(
            product=gpu,
            field="length",
            original=old,
            personal="310 mm",
            reason="个人测量",
            version=rev,
            day=str(today()),
        )
        self.put_doc("override/" + gpu, correction)
        docs = self.get("desk")
        pkg = self.get("market/package")
        pkg["version"] += 1
        next(i for i in pkg["gpus"] if i["id"] == gpu)["length"] += 1
        self.post("market/apply", self.post("market/preview", pkg))
        self.assertEqual(self.get("desk"), docs)
        self.put_doc("override/" + gpu, correction, 1, 409)
        self.assertEqual(
            self.post("real/check", p)["items"]["gpu"]["spec"]["length"], old + 1
        )
        self.c.patch(
            "/api/v1/settings", headers=self.headers, json=dict(theme="dark")
        ).raise_for_status()
        before = self.get("real")
        prices = self.get("market/package")
        raw = self.archive()
        self.dir = self.dir.parent / "second computer"
        self.connect()
        original = self.get("state")
        ticket = self.transfer(raw)
        self.assertEqual(ticket["after"]["devices"], 1)
        self.assertEqual(ticket["after"]["favorites"], 1)
        self.assertEqual(self.get("backups"), [])
        self.assertEqual(original, self.get("state"))
        self.put_doc("profile/local", p | dict(parent=None))
        self.post("transfers/apply", ticket, 422)
        self.post("transfers/apply", ticket, 409)
        safety = self.post("transfers/apply", self.transfer(raw))["backup"]
        self.post("backups", {}, 409)
        self.connect()
        self.assertEqual(self.get("state")["theme"], "dark")
        self.assertEqual(self.get("real"), before)
        self.assertEqual(self.get("desk"), docs)
        self.assertEqual(self.get("market/package"), prices)
        self.assertEqual(self.post("real/check", p)["total"], 80000)
        self.post("restores/apply", self.post("restores/preview", dict(id=safety)))
        self.connect()
        self.assertEqual(self.get("state")["theme"], original["theme"])
        self.assertEqual(self.get("desk")["profile"][0]["id"], "local")
        self.assertFalse(self.get("desk")["device"])

    def test_damaged_backup_visible(self):
        key = self.post("backups", {})["id"]
        manifest = self.dir / "backups" / key / "manifest.json"
        manifest.write_text("incomplete", encoding="utf8")
        self.assertTrue(self.get("backups")[0]["damaged"])
        self.assertIn(
            "清单", self.post("restores/preview", dict(id=key), 422)["detail"]
        )

    def test_invalid_transfer(self):
        from io import BytesIO
        from zipfile import ZipFile
        import json

        raw = self.archive()
        with ZipFile(BytesIO(raw)) as z:
            files = {k: z.read(k) for k in z.namelist()}
        original = self.get("state")
        self.transfer(raw[:100], 422)

        def pack(**changes):
            buf = BytesIO()
            with ZipFile(buf, "w") as z:
                for name, data in (files | changes).items():
                    z.writestr(name, data)
            return buf.getvalue()

        self.transfer(pack(**{"../wrong": b""}), 422)
        self.transfer(pack(**{"snapshot.sqlite3": b"invalid"}), 422)
        meta = json.loads(files["manifest.json"])
        self.transfer(
            pack(**{"manifest.json": json.dumps(meta | dict(id="../data"))}), 422
        )
        self.transfer(
            pack(**{"manifest.json": json.dumps(meta | dict(app="0.7.0-dev"))})
        )
        self.assertEqual(original, self.get("state"))
        self.assertEqual(len(self.get("backups")), 1)

    def load_quotes(self):
        from backend.market import today

        p = self.data["presets"][2]
        pkg = self.get("market/package")
        pkg.update(
            version=2,
            quotes=[
                dict(
                    product=i,
                    shop="隔离",
                    fen=10000,
                    day=str(today()),
                    expires=None,
                    source=dict(
                        url="https://example.org", location="测试", checked=str(today())
                    ),
                )
                for i in p["parts"].values()
            ],
        )
        self.post("market/apply", self.post("market/preview", pkg))

    def test_full_quote(self):
        self.load_quotes()
        p = self.data["presets"][2]
        self.assertEqual(self.post("real/check", p)["total"], 80000)
        p.update(reused=["gpu"], extras=30)
        self.assertEqual(self.post("real/check", p)["total"], 73000)

    def test_draft_conflict(self):
        value = self.data["presets"][0]

        def put(key, revision, p):
            return self.c.put(
                "/api/v1/desk/" + key,
                headers=self.headers,
                json=dict(value=p, revision=revision),
            )

        self.assertEqual(put("draft/current", 0, value).status_code, 200)
        self.assertEqual(
            put("draft/current", 0, self.data["presets"][1]).status_code, 409
        )
        self.assertEqual(
            put("profile/another", 0, self.data["presets"][1]).status_code, 200
        )
        self.assertEqual(
            put("shortlist/current", 0, {"ids": ["invalid"]}).status_code, 422
        )
        self.assertEqual(put("rig/foo", 0, {}).status_code, 422)
        self.connect()
        self.assertEqual(self.get("desk")["draft"][0]["value"]["name"], value["name"])
        self.assertEqual(len(self.get("desk")["profile"]), 1)

    def test_locked_search(self):
        p = self.data["presets"][2]
        p.update(
            reused=["cpu", "ram"], locked=["psu", "cooler", "case", "disk", "board"]
        )
        r = self.post("real/search", p)
        self.assertEqual(r["checked"], 68)
        self.assertTrue(r["options"])
        self.assertIsNone(r["gap"])
        self.assertTrue(all(i["kind"] == "gpu" for i in r["options"]))
        p["locked"].append("gpu")
        self.assertEqual(self.post("real/search", p)["checked"], 0)

    def test_snapshot_recovery(self):
        p = self.data["presets"][0]
        self.post("real/save?digest=old", p, 409)
        v = self.post("real/save?digest=" + self.data["digest"], p)
        backup = self.post("backups", {})
        self.post("real/save?digest=" + self.data["digest"], p)
        self.post("restores/apply", self.post("restores/preview", backup))
        self.connect()
        self.assertEqual([r["id"] for r in self.data["history"]], [v["id"]])
