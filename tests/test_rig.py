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

    def test_full_quote(self):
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
        self.assertEqual(self.post("real/check", p)["total"], 80000)
        p.update(reused=["gpu"], extras=30)
        self.assertEqual(self.post("real/check", p)["total"], 73000)

    def test_snapshot_recovery(self):
        p = self.data["presets"][0]
        self.post("real/save?digest=old", p, 409)
        v = self.post("real/save?digest=" + self.data["digest"], p)
        backup = self.post("backups", {})
        self.post("real/save?digest=" + self.data["digest"], p)
        self.post("restores/apply", self.post("restores/preview", backup))
        self.connect()
        self.assertEqual([r["id"] for r in self.data["history"]], [v["id"]])
