"""Course state and teaching tasks use disposable local databases."""
from pathlib import Path
from tempfile import TemporaryDirectory
from unittest import TestCase

from fastapi.testclient import TestClient

from backend.curriculum import COURSES
from backend.main import create_app
from backend.recovery import resources
from backend.store import database
import json


class CourseTests(TestCase):
    def setUp(self):
        tmp = TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.folder = Path(tmp.name)
        self.origin = "http://127.0.0.1:8765"
        self.start()
        self.headers = {"Origin": self.origin, "X-Generation": self.state()["generation"]}

    def start(self):
        self.client = TestClient(create_app(self.folder), base_url=self.origin)

    def state(self):
        return self.client.get("/api/v1/state").raise_for_status().json()

    def send(self, path, code=200, **data):
        method = "PUT" if path.startswith(("reading/", "notes/")) else "POST"
        r = self.client.request(method, "/api/v1/" + path, headers=self.headers, json=data)
        self.assertEqual(r.status_code, code, r.text[:300])
        return r.json()

    def test_all_courses_independent(self):
        self.assertEqual(len(COURSES), 8)
        for key, c in COURSES.items():
            self.assertEqual(len(c["questions"]), 4)
            self.send("notes/" + key, text=key, base_revision=0)
            for i, s in enumerate(c["sections"]):
                self.assertTrue(len(s["html"]) > 150)
                self.send(f"notes/{key}/{s['id']}", text=key+str(i), base_revision=0)
                self.send(f"reading/{key}/{s['id']}", offset=42+i, completed=True, base_revision=i)
                result = self.send("attempts", question=i, choice=c["questions"][i]["answer"],
                                   event_id=f"answer-{key}-{i}", course=key)
                self.assertTrue(result["correct"])
        self.start()
        state = self.state()
        self.assertEqual(len(state["events"]),32)
        self.assertEqual(state["records"], state["library"]["cpu"]["records"])
        for key, course in state["library"].items():
            records = course["records"]
            self.assertEqual(records["note"]["value"], key)
            self.assertEqual(records["progress"]["value"]["offset"], 45)
            self.assertTrue(records["progress"]["value"]["completed"])
            self.assertEqual(len([v for v in state["events"] if v["course"] == key]), 4)
            for i, section in enumerate(course["sections"]):
                self.assertEqual(records["note-"+section["id"]]["value"],key+str(i))
        self.send("notes/no-course", 422, text="unknown", base_revision=0)
        self.send("reading/gpu/cores", 422, offset=1, completed=True, base_revision=4)
        self.send("attempts", 422, question=0, choice=1, course="unknown", event_id="unknown-test")

    def test_topic_attempts_and_previous_backups(self):
        topics = self.state()["topics"]
        self.assertEqual(set(topics), {"display", "upgrade", "software", "research", "inspection"})
        previous = self.send("backups")
        manifest = self.folder / "backups" / previous["id"] / "manifest.json"
        previous.update(app="0.4.0-dev", resources=resources(topics=False))
        manifest.write_text(json.dumps(previous), "utf8")
        for key, topic in topics.items():
            path = f"topics/{key}/attempts"
            self.send(path, 422, choice=99, event_id="bad-choice")
            for i, (option, why) in enumerate(topic["options"]):
                data = dict(choice=i, event_id=f"test-{key}-{i}")
                result = self.send(path, **data)
                self.assertEqual(result, self.send(path, **data))
                self.assertEqual(result["correct"], i == topic["answer"])
                self.assertEqual((result["selected"], result["explanation"]), (option, why))
            self.send(path, 409, choice=0, event_id=data["event_id"])
        self.start()
        self.assertEqual(len(self.state()["events"]), 15)
        self.assertFalse(self.state()["records"])
        latest = self.send("backups")
        self.assertEqual(latest["counts"]["attempts"], 0)
        self.assertEqual(latest["counts"]["topic_attempts"], 15)
        self.send("restores/apply", **self.send("restores/preview", id=previous["id"]))
        self.assertFalse(self.state()["events"])
        self.headers["X-Generation"] = self.state()["generation"]
        self.send("restores/apply", **self.send("restores/preview", id=latest["id"]))
        self.assertEqual(len(self.state()["events"]), 15)

    def test_hardware_tasks(self):
        for k, c in COURSES.items():
            if k == "cpu":
                continue
            p = c["practice"]
            selection = dict(course=k, parts=p["parts"].copy(), budget=p["budget"], version=1)
            before = self.send("lab/check", **selection)
            self.assertFalse(before["passed"])
            if k == "disk":
                self.assertEqual(before["checks"][-1]["rule"], "D13.capacity")
            self.assertFalse(self.send("lab/save", name=k, **selection)["passed"])
            self.assertFalse(self.state()["library"][k]["passed"])
            selection["parts"][k] = p["required"]
            self.assertTrue(self.send("lab/check", **selection)["passed"])
            self.assertTrue(self.send("lab/save", name=k, **selection)["passed"])
            selection["budget"] += 1
            self.send("lab/save", 422, name=k, **selection)
        self.start()
        state = self.state()
        self.assertFalse(state["events"])
        for k, c in state["library"].items():
            self.assertEqual(c["passed"], k != "cpu")
        self.assertEqual(self.send("backups")["counts"]["lab"],14)

    def test_prior_backup_and_multicourse_restore(self):
        self.send("notes/cpu", base_revision=0, text="原笔记")
        with database(self.folder / "learning.sqlite3", write=True) as db:
            db.execute("INSERT INTO events(event_id,kind,payload) VALUES(?,?,?)",
                       ("old-quiz", "quiz", json.dumps(dict(question=0, choice=1, version="cpu-v1",
                                                            correct=True, title="原题", selected="原选项"))))
        legacy = self.send("backups")
        manifest = self.folder / "backups" / legacy["id"] / "manifest.json"
        legacy.update(resources=resources(True), app="0.3.0", content="cpu-v1")
        manifest.write_text(json.dumps(legacy),"utf8")
        self.send("notes/gpu",base_revision=0,text="显卡")
        newer = self.send("backups")
        self.send("restores/apply", **self.send("restores/preview",id=legacy["id"]))
        state = self.state()
        self.assertEqual(state["records"]["note"]["value"],"原笔记")
        self.assertNotIn("note",state["library"]["gpu"]["records"])
        self.assertEqual(state["events"][0]["title"],"原题")
        self.headers["X-Generation"] = state["generation"]
        self.send("restores/apply", **self.send("restores/preview",id=newer["id"]))
        self.assertEqual(self.state()["library"]["gpu"]["records"]["note"]["value"],"显卡")
