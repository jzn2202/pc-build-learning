from pathlib import Path
from typing import Literal
import time
import asyncio
import json
import os
import secrets

from fastapi import APIRouter, FastAPI, HTTPException, Request
from fastapi.responses import JSONResponse
from fastapi.staticfiles import StaticFiles
from .curriculum import COURSES, TOPICS
from .decisions import DecisionEdit, prepare
from pydantic import BaseModel, Field

from .maintenance import register
from .recovery import APP_VERSION, Recovery
from .store import database, initialize
from .domain import Draft, CPUS, StudyPlan, diagnose

ROOT = Path(__file__).resolve().parents[1]


class Settings(BaseModel):
    theme: Literal["system", "light", "dark"]


class Record(BaseModel):
    base_revision: int = Field(ge=0)


class Note(Record):
    text: str = Field(max_length=6000)


class Progress(Record):
    section: int = Field(ge=0, le=3)
    offset: int = Field(ge=0, le=200000)
    completed: bool


class Reading(Record):
    offset: int = Field(ge=0, le=200000)
    completed: bool


class Edit(Record):
    draft: Draft


class PlanEdit(Record):
    plan: StudyPlan


class TopicAnswer(BaseModel):
    choice: int = Field(strict=True, ge=0)
    event_id: str = Field(min_length=8, max_length=80)


class Save(BaseModel):
    name: str = Field(min_length=1, max_length=80)
    draft: Draft
    event_id: str = Field(min_length=8, max_length=80)


class Answer(BaseModel):
    course: str = "cpu"
    question: int = Field(ge=0)
    choice: int = Field(ge=0)
    event_id: str = Field(min_length=8, max_length=80)


def create_app(folder: Path, instance=None, port=8765):
    folder.mkdir(parents=True, exist_ok=True)
    path = folder / "learning.sqlite3"
    recovery = Recovery(path)
    version = initialize(path)
    writes = asyncio.Lock()
    instance = instance or secrets.token_hex(16)
    app = FastAPI(docs_url=None, redoc_url=None, openapi_url=None)
    api = APIRouter(prefix="/api/v1")
    with database(path) as db:
        app.state.generation = db.execute("SELECT generation FROM settings").fetchone()[0]
    host = f"127.0.0.1:{port}"

    @app.middleware("http")
    async def local_only(request: Request, call_next):
        if request.headers.get("host") != host:
            return JSONResponse({"detail": "仅允许本机访问"}, 403)
        if request.method not in ("GET", "HEAD"):
            if request.headers.get("origin") != "http://" + host:
                return JSONResponse({"detail": "请从本站提交"}, 403)
            async with writes:
                if request.headers.get("x-generation") != app.state.generation:
                    return JSONResponse({"detail": "本机数据已更换，请重新加载"}, 409)
                response = await call_next(request)
        else:
            response = await call_next(request)
        response.headers["Cache-Control"] = "no-store"
        response.headers["Content-Security-Policy"] = (
            "default-src 'self'; style-src 'self' 'unsafe-inline'; object-src 'none'; "
            "frame-ancestors 'none'; base-uri 'none'; form-action 'self'")
        response.headers["Referrer-Policy"] = "no-referrer"
        return response

    @api.get("/health")
    def health():
        return dict(ready=True, instance_id=instance, pid=os.getpid(), schema_version=version,
                    data_generation=app.state.generation, app_version=APP_VERSION)

    @api.get("/state")
    def state():
        with database(path) as db:
            library = {key: dict(course, records={}, passed=False) for key, course in COURSES.items()}
            plan = None
            for r in db.execute("SELECT * FROM records"):
                if (r["kind"], r["key"]) == ("plan", "foundations"):
                    plan = dict(value=json.loads(r["value"]), revision=r["revision"])
                elif r["key"] in library:
                    library[r["key"]]["records"][r["kind"]] = dict(value=json.loads(r["value"]),
                                                                     revision=r["revision"])
            for r in db.execute("SELECT snapshot FROM lab_builds"):
                snapshot = json.loads(r[0])
                course = snapshot.get("course")
                if course in library and snapshot.get("passed"):
                    library[course]["passed"] = True
            records = library["cpu"]["records"]
            events = [dict(kind=r["kind"], created=r["created"], id=r["event_id"], **json.loads(r["payload"]))
                      for r in db.execute("SELECT * FROM events ORDER BY seq DESC")]
            theme, generation = db.execute("SELECT theme,generation FROM settings").fetchone()
        draft = Draft(**records.get("draft", {}).get("value", {}))
        return dict(theme=theme, records=records, events=events, library=library, plan=plan, topics=TOPICS,
                    sections=library["cpu"]["sections"], questions=library["cpu"]["questions"], generation=generation, cpus=CPUS,
                    draft=draft, report=diagnose(draft))

    @api.patch("/settings")
    def preferences(settings: Settings):
        with database(path, write=True) as db:
            db.execute("UPDATE settings SET theme=?", (settings.theme,))
        return settings

    def update(kind, obj, value, course="cpu"):
        if course not in COURSES and (kind, course) != ("plan", "foundations"):
            raise HTTPException(422, "未知课程")
        with database(path, write=True) as db:
            prev = db.execute("SELECT revision, value FROM records WHERE kind=? AND key=?",
                              (kind, course)).fetchone()
            if obj.base_revision != (prev["revision"] if prev else 0):
                raise HTTPException(409, "另一页面已保存更改。请复制当前输入，再刷新对照。")
            if kind == "decision":
                value = prepare(db, course, value)
            elif callable(value):
                value = value(json.loads(prev["value"]) if prev else {})
            elif kind == "progress" and prev:
                # An older open tab cannot silently replace detailed chapter progress.
                previous = json.loads(prev["value"])
                if "readings" in previous and "readings" not in value:
                    raise HTTPException(409, "课程已更新，请刷新页面后继续。")
            rev = obj.base_revision + 1
            db.execute("""INSERT INTO records(kind,key,value,revision) VALUES(?,?,?,?)
                          ON CONFLICT(kind,key) DO UPDATE SET value=excluded.value,
                          revision=excluded.revision,updated=CURRENT_TIMESTAMP""",
                       (kind, course, json.dumps(value), rev))
            if kind == "draft":
                old = json.loads(prev["value"]) if prev else Draft().model_dump()
                if (old["cpu"], old["bios"]) != (value["cpu"], value["bios"]):
                    add_event(db, f"step-{rev}", "step", dict(draft=value, report=diagnose(Draft(**value))))
        return dict(value=value, revision=rev)

    def section_ids(course, section_id):
        ids = [s["id"] for s in COURSES.get(course, {}).get("sections", [])]
        if section_id not in ids:
            raise HTTPException(422, "未找到对应课程章节")
        return ids

    @api.put("/drafts/foundations")
    def save_plan(obj: PlanEdit):
        return update("plan", obj, obj.plan.model_dump(), "foundations")

    @api.put("/decisions/{course}")
    def save_decision(course: str, obj: DecisionEdit):
        return update("decision", obj, obj.decision, course)

    @api.put("/notes/{course}")
    def note(course: str, obj: Note):
        return update("note", obj, obj.text, course)

    @api.put("/notes/{course}/{section_id}")
    def section_note(course: str, section_id: str, obj: Note):
        section_ids(course, section_id)
        return update("note-" + section_id, obj, obj.text, course)

    @api.put("/reading/{course}/{section_id}")
    def reading(course: str, section_id: str, obj: Reading):
        ids = section_ids(course, section_id)

        def merge(previous):
            readings = previous.get("readings", {})
            # Preserve the previous whole-lesson reading mark and last scroll position.
            if "readings" not in previous:
                for i, slug in enumerate(ids):
                    if previous.get("completed") or previous.get("section") == i:
                        readings[slug] = dict(completed=previous.get("completed", False),
                                              offset=previous.get("offset", 0) if previous.get("section") == i else 0)
            readings[section_id] = dict(offset=obj.offset, completed=obj.completed)
            return dict(section=ids.index(section_id), visited=time.time_ns() // 1000,
                          offset=obj.offset, readings=readings,
                          completed=all(readings.get(s, {}).get("completed") for s in ids))

        return update("progress", obj, merge, course)

    @api.put("/progress/cpu")
    def progress(obj: Progress):
        return update("progress", obj, obj.model_dump(exclude={"base_revision"}))

    @api.put("/drafts/cpu")
    def draft(obj: Edit):
        return update("draft", obj, obj.draft.model_dump())

    @api.post("/builds/check")
    def check(obj: Draft):
        return diagnose(obj)

    def add_event(db, key, kind, payload):
        serialized = json.dumps(payload, sort_keys=True)
        existing = db.execute("SELECT payload FROM events WHERE event_id=?", (key,)).fetchone()
        if existing:
            if existing[0] != serialized:
                raise HTTPException(409, "重复提交的内容不一致")
            return
        db.execute("INSERT INTO events(event_id,kind,payload) VALUES(?,?,?)",
                   (key, kind, serialized))

    @api.post("/builds")
    def save(obj: Save):
        if not obj.name.strip() or not obj.draft.cpu:
            raise HTTPException(422, "请填写方案名称并选择处理器")
        data = dict(name=obj.name.strip(), draft=obj.draft.model_dump(),
                    report=diagnose(obj.draft), version="cpu-v1")
        with database(path, write=True) as db:
            add_event(db, "build-" + obj.event_id, "build", data)
        return dict(id="build-" + obj.event_id, **data)

    @api.post("/topics/{key}/attempts")
    def topic_attempt(key: str, obj: TopicAnswer):
        topic = TOPICS.get(key)
        if not topic or obj.choice >= len(topic["options"]):
            raise HTTPException(422, "专题或选项不存在")
        selected, explanation = topic["options"][obj.choice]
        data = dict(topic=key, version="topics-v1", title=topic["question"], choice=obj.choice,
                    correct=obj.choice == topic["answer"], selected=selected, explanation=explanation,
                    solution=topic["options"][topic["answer"]][0])
        with database(path, write=True) as db:
            add_event(db, "topic-" + obj.event_id, "topic", data)
        return data

    @api.post("/attempts")
    def attempt(obj: Answer):
        questions = COURSES.get(obj.course, {}).get("questions", [])
        if obj.question >= len(questions) or obj.choice >= len(questions[obj.question]["options"]):
            raise HTTPException(422, "题目或选项不存在")
        question = questions[obj.question]
        data = dict(question=obj.question, choice=obj.choice, title=question["title"],
                    correct=question["answer"] == obj.choice, version=obj.course+"-v1",
                    course=obj.course, question_id=question["id"],
                    selected=question["options"][obj.choice], explanation=question["explanation"])
        with database(path, write=True) as db:
            add_event(db, "quiz-" + obj.event_id, "quiz", data)
        return data

    register(app, api, recovery)
    app.include_router(api)
    app.mount("/", StaticFiles(directory=ROOT / "frontend", html=True))
    return app
