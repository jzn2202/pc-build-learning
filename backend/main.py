from pathlib import Path
from typing import Literal
import asyncio
import json
import os
import secrets

from fastapi import APIRouter, FastAPI, HTTPException, Request
from fastapi.responses import JSONResponse
from fastapi.staticfiles import StaticFiles
from .catalog import FIELDS
from .decisions import DecisionEdit, prepare
from pydantic import BaseModel, Field

from .maintenance import register
from .rig import register_real
from .desk import register_desk
from .recovery import APP_VERSION, Recovery
from .store import database, initialize
from .domain import Draft, CPUS, StudyPlan, diagnose

ROOT = Path(__file__).resolve().parents[1]


class Settings(BaseModel):
    theme: Literal["system", "light", "dark"]


class Record(BaseModel):
    base_revision: int = Field(ge=0)


class Edit(Record):
    draft: Draft


class PlanEdit(Record):
    plan: StudyPlan


class Save(BaseModel):
    name: str = Field(min_length=1, max_length=80)
    draft: Draft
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
            records, decisions, plan = {}, {}, None
            for r in db.execute("SELECT * FROM records WHERE kind IN ('plan','decision','draft')"):
                item = dict(value=json.loads(r["value"]), revision=r["revision"])
                if (r["kind"], r["key"]) == ("plan", "foundations"):
                    plan = item
                elif r["kind"] == "decision" and r["key"] in FIELDS:
                    decisions[r["key"]] = item
                elif (r["kind"], r["key"]) == ("draft", "cpu"):
                    records["draft"] = item
            events = [dict(kind=r["kind"], created=r["created"], id=r["event_id"], **json.loads(r["payload"]))
                      for r in db.execute("SELECT * FROM events WHERE kind IN ('build','step') ORDER BY seq DESC")]
            theme, generation = db.execute("SELECT theme,generation FROM settings").fetchone()
        draft = Draft(**records.get("draft", {}).get("value", {}))
        return dict(theme=theme, records=records, events=events, decisions=decisions, plan=plan,
                    generation=generation, cpus=CPUS,
                    draft=draft, report=diagnose(draft))

    @api.patch("/settings")
    def preferences(settings: Settings):
        with database(path, write=True) as db:
            db.execute("UPDATE settings SET theme=?", (settings.theme,))
        return settings

    def update(kind, obj, value, category="cpu"):
        if category not in FIELDS and (kind, category) != ("plan", "foundations"):
            raise HTTPException(422, "未知配件类别")
        with database(path, write=True) as db:
            prev = db.execute("SELECT revision, value FROM records WHERE kind=? AND key=?",
                              (kind, category)).fetchone()
            if obj.base_revision != (prev["revision"] if prev else 0):
                raise HTTPException(409, "另一页面已保存更改。请复制当前输入，再刷新对照。")
            if kind == "decision":
                value = prepare(db, category, value)
            rev = obj.base_revision + 1
            db.execute("""INSERT INTO records(kind,key,value,revision) VALUES(?,?,?,?)
                          ON CONFLICT(kind,key) DO UPDATE SET value=excluded.value,
                          revision=excluded.revision,updated=CURRENT_TIMESTAMP""",
                       (kind, category, json.dumps(value), rev))
            if kind == "draft":
                old = json.loads(prev["value"]) if prev else Draft().model_dump()
                if (old["cpu"], old["bios"]) != (value["cpu"], value["bios"]):
                    add_event(db, f"step-{rev}", "step", dict(draft=value, report=diagnose(Draft(**value))))
        return dict(value=value, revision=rev)

    @api.put("/drafts/foundations")
    def save_plan(obj: PlanEdit):
        return update("plan", obj, obj.plan.model_dump(), "foundations")

    @api.put("/decisions/{category}")
    def save_decision(category: str, obj: DecisionEdit):
        return update("decision", obj, obj.decision, category)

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

    register(app, api, recovery)
    register_real(api,path)
    register_desk(api,path)
    app.include_router(api)
    app.mount("/", StaticFiles(directory=ROOT / "frontend", html=True))
    return app
