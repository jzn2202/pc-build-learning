from datetime import date, timedelta
import json
from pathlib import Path
from tempfile import TemporaryDirectory
from unittest import TestCase

from fastapi.testclient import TestClient

from backend.catalog import canonical
from backend.main import create_app
from backend.market import Market, bundled, today
from backend.store import database


class MarketTests(TestCase):
    def setUp(self):
        tmp = TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.folder = Path(tmp.name) / "隔离库"
        self.path = self.folder / "learning.sqlite3"
        self.start()
        self.data = self.get("market/package")

    def start(self):
        url = "http://127.0.0.1:8765"
        self.client = TestClient(create_app(self.folder), base_url=url)
        self.headers = {"Origin": url, "X-Generation": self.get("state")["generation"]}

    def get(self, key):
        return self.client.get("/api/v1/" + key).raise_for_status().json()

    def post(self, key, data, code=200):
        r = self.client.post("/api/v1/" + key, headers=self.headers, json=data)
        self.assertEqual(r.status_code, code, r.text[:400])
        return r.json()

    def quote(self, day, fen=12345, shop="临时店", expires=None):
        return dict(
            product="prime-5070",
            shop=shop,
            day=str(day),
            fen=fen,
            expires=expires,
            source=dict(
                url="https://example.org/detail", location="隔离样本", checked=str(day)
            ),
        )

    def test_catalog_boundaries(self):
        view = self.get("market")
        self.assertEqual(len(view["gpus"]), 7)
        self.assertEqual(len(view["cases"]), 3)
        self.assertTrue(view["bundled"])
        self.assertEqual(view["quotes"], [])
        self.assertEqual(view["digest"], bundled().digest)
        self.assertTrue(self.post("market/preview", self.data)["duplicate"])
        self.post("imports/preview", self.data, 422)
        self.post("market/preview", self.get("lab/package"), 422)
        self.assertEqual(self.get("backups"), [])

    def test_identity_and_sources(self):
        self.data["version"] = 2
        gpu = self.data["gpus"][0]
        for patch in [
            dict(length=-1),
            dict(length=0),
            dict(length=True),
            dict(length=20.123),
            dict(part="new"),
            dict(id="north"),
            dict(chip=" "),
            dict(watts=0),
            dict(source={**gpu["source"], "url": "demo://sample"}),
            dict(source={**gpu["source"], "checked": str(today() + timedelta(days=1))}),
        ]:
            self.post(
                "market/preview",
                dict(self.data, gpus=[{**gpu, **patch}, *self.data["gpus"][1:]]),
                422,
            )
        self.post("market/preview", dict(self.data, cases=self.data["cases"][1:]), 422)
        self.post(
            "market/preview",
            dict(self.data, quotes=[{**self.quote(today()), "product": "fake"}]),
            422,
        )
        self.assertEqual(self.get("market/package"), json.loads(bundled().text))

    def test_expiry_and_newest_offer(self):
        day = date(2026, 12, 20)
        self.data["quotes"] = [
            self.quote(day - timedelta(days=30)),
            self.quote(day - timedelta(days=31), shop="旧报价"),
            self.quote(day - timedelta(days=5), shop="撤销"),
            self.quote(
                day - timedelta(days=4),
                shop="撤销",
                expires=str(day - timedelta(days=1)),
            ),
            self.quote(day, shop="当天", expires=str(day)),
        ]
        m = Market(canonical(self.data))
        self.assertEqual({k[1] for k in m.pricing(day)}, {"临时店", "当天"})
        self.assertFalse(m.pricing(day + timedelta(days=1)))
        self.data["quotes"].append(self.quote(day, shop="当天"))
        self.post("market/preview", self.data, 422)

    def test_change_impact(self):
        self.data["version"] = 2
        self.data["gpus"][0]["length"] = 318
        impact = self.post("market/preview", self.data)["impact"]
        self.assertEqual(impact["count"], 1)
        self.assertIn("长度满足 → 超长", impact["examples"][0])
        self.data["gpus"][0]["length"] = 315
        self.assertEqual(self.post("market/preview", self.data)["impact"]["count"], 0)
        del self.data["cases"][1]["limits"]["radiator360"]
        impact = self.post("market/preview", self.data)["impact"]
        self.assertEqual(impact["count"], 7)
        self.assertTrue(all("待核实" in row for row in impact["examples"]))
        self.assertEqual(self.get("market")["version"], 1)

    def test_confirm_restart_restore(self):
        demo = self.get("lab/package")
        self.data["version"] = 2
        self.data["quotes"] = [self.quote(today())]
        ticket = self.post("market/preview", self.data)
        stale = self.post("market/preview", self.data)
        self.assertFalse(self.get("market")["quotes"])
        self.assertFalse(self.get("backups"))
        before = self.post("market/apply", ticket)
        self.post("market/apply", stale, 409)
        self.post("market/apply", ticket, 409)
        self.start()
        view = self.get("market")
        self.assertTrue(view["quotes"][0]["active"])
        self.assertEqual(view["version"], 2)
        self.assertEqual(self.get("lab/package"), demo)
        self.post("market/preview", dict(self.data, version=3, quotes=[]), 422)
        preview = self.post("restores/preview", {"id": before["backup"]})
        self.assertEqual(preview["before"]["quotes"], 1)
        self.assertEqual(preview["after"]["quotes"], 0)
        safety = self.post("restores/apply", preview)
        self.start()
        self.assertTrue(self.get("market")["bundled"])
        self.post(
            "restores/apply", self.post("restores/preview", {"id": safety["backup"]})
        )
        self.assertEqual(self.get("market/package"), self.data)

    def test_upgrade_from_050(self):
        with database(self.path, write=True) as db:
            db.execute("DROP TABLE workspace")
            db.execute("DROP TABLE market_imports")
            db.execute("DELETE FROM schema_versions WHERE number>=4")
        self.start()
        (backup,) = self.get("backups")
        self.assertEqual((backup["schema"], backup["reason"]), (3, "upgrade"))
        file = self.folder / "backups" / backup["id"] / "manifest.json"
        backup["app"] = "0.5.0-dev"
        del backup["resources"]["market-v1.json"]
        del backup["resources"]["open-parts.json"]
        file.write_text(json.dumps(backup), encoding="utf8")
        self.post("restores/apply", self.post("restores/preview", backup))
        self.assertEqual(self.get("health")["schema_version"], 5)
        self.assertTrue(self.get("market")["bundled"])
