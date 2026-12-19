from pathlib import Path
from tempfile import TemporaryDirectory
import unittest

from fastapi.testclient import TestClient

from backend.main import create_app
from backend.domain import Draft, diagnose


class LearningTests(unittest.TestCase):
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
        self.assertEqual(self.client.get("/api/v1/health").json()["schema_version"], 2)

    def test_local_boundary(self):
        self.assertEqual(self.client.get("/", headers={"Host": "example.test"}).status_code, 403)
        for path in ["/database/learning.sqlite3", "/docs/AGENTS.md", "/backend/main.py"]:
            self.assertEqual(self.client.get(path).status_code, 404)
        for origin, code in [("https://example.test", 403), (self.url, 409)]:
            response = self.client.patch("/api/v1/settings", headers={"Origin": origin},
                                         json={"theme": "light"})
            self.assertEqual(response.status_code, code)

    def test_note_and_conflict(self):
        data = {"text": "中文笔记 <b>✔</b>", "base_revision": 0}
        put = lambda: self.client.put("/api/v1/notes/cpu", headers=self.headers, json=data)
        self.assertEqual(put().status_code, 200)
        self.assertEqual(put().status_code, 409)
        self.client = self.boot()
        self.assertEqual(self.state()["records"]["note"]["value"], data["text"])

    def test_d01(self):
        for cpu, bios, socket, firmware in [
            ("", "", "unknown", "unknown"), ("A", "V3", "fail", "not_applicable"),
            ("B", "", "pass", "unknown"), ("B", "V1", "pass", "warning"),
            ("B", "V2", "pass", "pass"), ("B", "V3", "pass", "pass")]:
            r = diagnose(Draft(cpu=cpu, bios=bios))
            self.assertEqual([x["status"] for x in r["checks"]], [socket, firmware])
            self.assertEqual(r["passed"], firmware == "pass")

    def test_attempt_retries_and_wrong_index(self):
        data = {"event_id": "test-choice", "question": 0, "choice": 0}
        post = lambda: self.client.post("/api/v1/attempts", headers=self.headers, json=data)
        self.assertFalse(post().json()["correct"])
        self.assertEqual(post().status_code, 200)
        data["choice"] = 1
        self.assertEqual(post().status_code, 409)
        data["event_id"] = "test-retry"
        self.assertTrue(post().json()["correct"])
        data["choice"] = 99
        self.assertEqual(post().status_code, 422)
        self.assertEqual(len(self.state()["events"]), 2)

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
