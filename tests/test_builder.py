import json
from pathlib import Path
from backend.lab import BASE
from backend.recovery import resources
from backend.store import database
from tempfile import TemporaryDirectory
import unittest

from fastapi.testclient import TestClient

from backend.main import create_app
from backend.domain import Draft, diagnose


class BuilderTests(unittest.TestCase):
    def setUp(self):
        self.temp = TemporaryDirectory()
        self.addCleanup(self.temp.cleanup)
        self.data = Path(self.temp.name) / "独立测试 数据"
        self.url = "http://127.0.0.1:8765"
        self.client = self.boot()
        self.headers = {"Origin": self.url, "X-Generation": self.state()["generation"]}

    def boot(self):
        return TestClient(create_app(self.data), base_url=self.url)

    def state(self):
        return self.client.get("/api/v1/state").json()

    def test_migration_and_theme(self):
        self.assertEqual(self.state()["theme"], "system")
        self.assertFalse(self.state()["events"])
        self.assertFalse(self.state()["records"])
        self.assertEqual(self.client.patch("/api/v1/settings", headers=self.headers,
                                          json={"theme": "dark"}).status_code, 200)
        self.client = self.boot()
        self.assertEqual(self.state()["theme"], "dark")
        self.assertEqual(self.client.get("/api/v1/health").json()["schema_version"], 5)

    def test_local_boundary(self):
        self.assertEqual(self.client.get("/", headers={"Host": "example.test"}).status_code, 403)
        for path in ["/database/learning.sqlite3", "/docs/AGENTS.md", "/backend/main.py"]:
            self.assertEqual(self.client.get(path).status_code, 404)
        for origin, code in [("https://example.test", 403), (self.url, 409)]:
            response = self.client.patch("/api/v1/settings", headers={"Origin": origin},
                                         json={"theme": "light"})
            self.assertEqual(response.status_code, code)

    def test_draft_and_conflict(self):
        data = {"draft": {"reason":"中文理由 <b>✔</b>"}, "base_revision": 0}
        def put():
            return self.client.put("/api/v1/drafts/cpu", headers=self.headers, json=data)

        self.assertEqual(put().status_code, 200)
        self.assertEqual(put().status_code, 409)
        self.client = self.boot()
        self.assertEqual(self.state()["records"]["draft"]["value"]["reason"], data["draft"]["reason"])

    def test_d01(self):
        for cpu, bios, socket, firmware in [
            ("", "", "unknown", "unknown"), ("A", "V3", "fail", "not_applicable"),
            ("B", "", "pass", "unknown"), ("B", "V1", "pass", "warning"),
            ("B", "V2", "pass", "pass"), ("B", "V3", "pass", "pass")]:
            r = diagnose(Draft(cpu=cpu, bios=bios))
            self.assertEqual([x["status"] for x in r["checks"]], [socket, firmware])
            self.assertEqual(r["passed"], firmware == "pass")

    def test_retired_endpoints(self):
        for path in ["notes/cpu", "notes/ram/clock", "reading/cpu/clock", "progress/cpu",
                     "attempts", "topics/display/attempts"]:
            method = "POST" if path.endswith("attempts") else "PUT"
            r = self.client.request(method, "/api/v1/" + path, headers=self.headers, json={})
            self.assertIn(r.status_code, (404, 405))
        for page in ["course", "learning", "topics", "demonstrations"]:
            self.assertEqual(self.client.get(f"/js/{page}.js").status_code, 404)

    def test_no_grading(self):
        selection = dict(parts=BASE, version=1, budget=6000)
        for path in ["lab/check", "lab/save"]:
            if path.endswith("save"):
                selection["name"] = "配置"
            response = self.client.post("/api/v1/" + path, headers=self.headers, json=selection)
            self.assertNotIn("passed", response.raise_for_status().json())
            obsolete = self.client.post("/api/v1/" + path, headers=self.headers,
                                        json=dict(selection, course="ram"))
            self.assertEqual(obsolete.status_code, 422)

    def test_legacy_records_and_manifests(self):
        path = self.data / "learning.sqlite3"
        with database(path, write=True) as db:
            db.execute("INSERT INTO records(kind,key,value,revision) VALUES('note','cpu',?,1)",
                       (json.dumps("历史内容"),))
            db.execute("INSERT INTO records(kind,key,value,revision) VALUES('progress','cpu',?,1)",
                       (json.dumps(dict(section=3)),))
            for kind, payload in [("quiz", dict(question=2)), ("topic", dict(topic="research", choice=1))]:
                db.execute("INSERT INTO events(kind,event_id,payload) VALUES(?,?,?)",
                           (kind, kind, json.dumps(payload)))

        def post(key, data=None):
            return self.client.post("/api/v1/" + key, headers=self.headers, json=data).raise_for_status().json()

        self.assertFalse(self.state()["events"])
        self.assertFalse(self.state()["records"])
        self.assertFalse({"topics", "library", "questions", "sections"} & self.state().keys())
        backup = post("backups")
        self.assertEqual(set(backup["resources"]), {"fields.json", "teaching.json", "market-v1.json", "open-parts.json"})
        manifest = self.data / "backups" / backup["id"] / "manifest.json"
        with database(path, write=True) as db:
            db.execute("DELETE FROM records")
            db.execute("DELETE FROM events")
        for version, count in [("0.3.0",4), ("0.3.1",12), ("0.3.2",12), ("0.4.0-dev",12), ("0.4.1-dev",13)]:
            old = dict(backup, app=version, resources=resources(version),
                       content="cpu-v1" if version == "0.3.0" else "hardware-v1")
            self.assertEqual(len(old["resources"]), count)
            manifest.write_text(json.dumps(old), encoding="utf8")
            preview = post("restores/preview", backup)
        post("restores/apply", preview)
        with database(path) as db:
            self.assertEqual(json.loads(db.execute("SELECT value FROM records WHERE kind='note'").fetchone()[0]),
                             "历史内容")
            self.assertEqual(db.execute("SELECT count(*) FROM events").fetchone()[0], 2)
        self.assertFalse(self.state()["events"])
        self.assertFalse(self.state()["records"])
        self.headers["X-Generation"] = self.state()["generation"]
        old["resources"]["cpu.md"] = "bad"
        manifest.write_text(json.dumps(old), encoding="utf8")
        self.assertEqual(self.client.post("/api/v1/restores/preview", headers=self.headers,
                                          json=backup).status_code, 422)

    def test_historical_snapshot(self):
        data = {"name": "旧机", "draft": {"cpu": "A"}, "event_id": "snapshot1"}
        result = self.client.post("/api/v1/builds", headers=self.headers, json=data)
        self.assertEqual(result.status_code, 200)
        self.client.put("/api/v1/drafts/cpu", headers=self.headers,
                        json={"base_revision": 0, "draft": {"cpu": "B", "bios": "V3"}}).raise_for_status()
        self.client = self.boot()
        state = self.state()
        self.assertTrue(state["report"]["passed"])
        self.assertFalse(state["events"][-1]["report"]["passed"])
        self.assertEqual(state["events"][-1]["draft"]["cpu"], "A")
