"""Local SQLite snapshots. Restore data rows inside one rollback-capable transaction."""
from contextlib import closing, contextmanager
from datetime import datetime, timezone
from hashlib import file_digest, sha256
import json
from pathlib import Path
import secrets
import shutil
import sqlite3
from tempfile import TemporaryDirectory

from .store import database, initialize
from .catalog import DATA, Catalog, current, canonical
from .domain import Draft, StudyPlan
from .decisions import SavedDecision
from .curriculum import COURSES, CONTENT, TOPICS

APP_VERSION = "0.4.1-dev"
TABLES = ("settings", "records", "events", "lab_imports", "lab_builds")
ROOT = Path(__file__).resolve().parents[1]


def digest(path):
    with path.open("rb") as f:
        return file_digest(f, "sha256").hexdigest()


def resources(legacy=False, *, topics=True):
    files = [DATA / "fields.json", DATA / "teaching.json",
             ROOT / "courses" / "cpu.md", ROOT / "courses" / "quiz.json"]
    if not legacy:
        files.extend([CONTENT / "index.json", *(CONTENT / f"{key}.md" for key in COURSES if key != "cpu")])
        if topics:
            files.append(CONTENT / "topics.json")
    # A checkout using CRLF has the same course and catalog as an LF checkout.
    return {f.name: sha256(f.read_text("utf8").encode()).hexdigest() for f in files}


def space(folder, size):
    if shutil.disk_usage(folder).free < size * 3 + 1024**2:
        raise ValueError("可用空间不足，请清理磁盘或将旧备份另存后重试。")


def schema(db):
    return db.execute("SELECT max(number) FROM schema_versions").fetchone()[0]


def check(db):
    if db.execute("PRAGMA integrity_check").fetchone()[0] != "ok" or db.execute("PRAGMA foreign_key_check").fetchone():
        raise ValueError("数据库完整性检查未通过")
    if db.execute("SELECT COUNT(*) FROM settings").fetchone()[0] != 1:
        raise ValueError("缺少本机设置")
    if schema(db) == 1:
        return
    for kind, course, raw in db.execute("SELECT kind,key,value FROM records"):
        if (kind, course) == ("plan", "foundations"):
            StudyPlan.model_validate_json(raw)
            continue
        if course not in COURSES:
            raise ValueError("学习记录的课程不存在")
        v = json.loads(raw)
        if kind == "decision":
            SavedDecision.model_validate(v).validate_kind(course)
        elif kind == "draft":
            Draft.model_validate(v)
        elif kind == "progress" and (not isinstance(v, dict) or v.get("section") not in range(len(COURSES[course]["sections"]))):
            raise ValueError("阅读章节引用无效")
        elif kind.startswith("note") and not isinstance(v, str):
            raise ValueError("笔记格式错误")
    for kind, raw in db.execute("SELECT kind,payload FROM events"):
        v = json.loads(raw)
        if kind == "topic" and v.get("choice") not in range(len(TOPICS.get(v.get("topic"), {}).get("options", []))):
            raise ValueError("专题题目引用无效")
        if kind == "quiz" and v.get("question") not in range(len(COURSES.get(v.get("course", "cpu"), {}).get("questions", []))):
            raise ValueError("题目引用无效")
        if kind in ("step", "build"):
            Draft.model_validate(v["draft"])
            if not isinstance(v["report"]["checks"], list):
                raise ValueError("方案快照缺少诊断")
    if schema(db) >= 3:
        for version, expected, text in db.execute("SELECT version,digest,package FROM lab_imports"):
            cat = Catalog(text)
            if version != cat.pack.version or expected != cat.digest:
                raise ValueError("历史教学包校验失败")
        for row in db.execute("SELECT snapshot FROM lab_builds"):
            saved = json.loads(row[0])
            if set(saved["report"]["models"]) != set(saved["selection"]["parts"]):
                raise ValueError("教学快照选件缺失")


def summary(db):
    if schema(db) == 1:
        return dict(notes=0, attempts=0, builds=0, lab=0, catalog=0)
    return dict(plans=db.execute("SELECT count(*) FROM records WHERE kind='plan'").fetchone()[0],
                decisions=db.execute("SELECT count(*) FROM records WHERE kind='decision'").fetchone()[0],
                notes=db.execute("SELECT count(*) FROM records WHERE kind LIKE 'note%'").fetchone()[0],
                attempts=db.execute("SELECT count(*) FROM events WHERE kind='quiz'").fetchone()[0],
                topic_attempts=db.execute("SELECT count(*) FROM events WHERE kind='topic'").fetchone()[0],
                builds=db.execute("SELECT count(*) FROM events WHERE kind='build'").fetchone()[0],
                lab=db.execute("SELECT count(*) FROM lab_builds").fetchone()[0] if schema(db) >= 3 else 0,
                catalog=current(db).pack.version if schema(db) >= 3 else 0)


def fingerprint(db):
    h = sha256()
    for table in TABLES:
        for row in db.execute(f"SELECT * FROM {table} ORDER BY rowid"):
            h.update(canonical([table, *row]).encode())
    return h.hexdigest()


class Recovery:
    def __init__(self, path):
        self.path = path
        self.folder = (ROOT / "backups" if path.parent == ROOT / "database" else path.parent / "backups")
        self.folder.mkdir(exist_ok=True)
        if path.exists() and path.stat().st_size:
            with database(path) as db:
                version = schema(db)
            if version in (1, 2):
                self.create("upgrade")

    def create(self, reason):
        key = secrets.token_hex(16)
        space(self.folder, self.path.stat().st_size)
        with TemporaryDirectory(dir=self.folder) as tmp:
            target = Path(tmp) / "snapshot.sqlite3"
            with closing(sqlite3.connect(self.path)) as src, closing(sqlite3.connect(target)) as out:
                src.backup(out)
                version = schema(out)
                check(out)
                info = dict(id=key, app=APP_VERSION, schema=version, reason=reason,
                            created=datetime.now(timezone.utc).isoformat(), counts=summary(out),
                            content="hardware-v1", resources=resources(),
                            size=target.stat().st_size, sha256=digest(target))
            (target.parent / "manifest.json").write_text(canonical(info), encoding="utf8")
            target.parent.rename(self.folder / key)
        return info

    def list(self):
        result = []
        for f in self.folder.glob("*/manifest.json"):
            try:
                data = json.loads(f.read_text("utf8"))
                if (data["id"] == f.parent.name and isinstance(data["created"], str)
                        and data["reason"] in ("manual", "upgrade", "import", "restore")
                        and isinstance(data["counts"], dict)
                        and all(type(data["counts"].get(k)) is int for k in ("notes","attempts","builds","lab"))):
                    result.append(data)
            except (OSError, ValueError, TypeError, KeyError):
                continue
        return sorted(result, key=lambda v: v["created"], reverse=True)

    @contextmanager
    def verified(self, key):
        directory = self.folder / key
        if not (len(key) == 32 and all(c in "0123456789abcdef" for c in key)
                and directory.resolve().parent == self.folder.resolve()):
            raise ValueError("无效的备份编号")
        meta = json.loads((directory / "manifest.json").read_text("utf8"))
        src = directory / "snapshot.sqlite3"
        legacy = isinstance(meta, dict) and meta.get("app") == "0.3.0"
        if not isinstance(meta, dict) or meta.get("resources") != resources(legacy, topics=meta.get("app") == APP_VERSION):
            raise ValueError("备份清单或课程、教学包版本不匹配，请核对原始程序文件。")
        if (meta["id"] != key or meta["schema"] not in (1, 2, 3) or meta["content"] != ("cpu-v1" if legacy else "hardware-v1")
                or meta["app"] not in ("0.3.0", "0.3.1", "0.3.2", "0.4.0-dev", APP_VERSION)):
            raise ValueError("备份版本不兼容，请使用对应版本的应用。")
        space(self.path.parent, src.stat().st_size + self.path.stat().st_size)
        with TemporaryDirectory(dir=self.path.parent) as tmp:
            copy = Path(tmp) / "check.sqlite3"
            shutil.copyfile(src, copy)
            if digest(copy) != meta["sha256"] or copy.stat().st_size != meta["size"]:
                raise ValueError("备份损坏，文件校验失败。请选择其他备份。")
            with database(copy) as db:
                if schema(db) != meta["schema"]:
                    raise ValueError("备份结构版本不符")
            try:
                initialize(copy)
            except RuntimeError as exc:
                raise ValueError("备份结构不兼容，请使用对应程序版本。") from exc
            with database(copy) as db:
                check(db)
                yield db, meta

    def preview(self, key):
        with self.verified(key) as (source, meta), database(self.path) as db:
            return dict(id=key, sha256=meta["sha256"], base=fingerprint(db),
                        before=summary(db), after=summary(source))

    def restore(self, ticket):
        with self.verified(ticket["id"]) as (source, meta):
            if meta["sha256"] != ticket["sha256"]:
                raise ValueError("目标备份已改变，请重新预检。")
            with database(self.path) as db:
                if fingerprint(db) != ticket["base"]:
                    raise ValueError("本机记录已变化，请重新预检。")
            safety = self.create("restore")
            with database(self.path, write=True) as db:
                if fingerprint(db) != ticket["base"]:
                    raise ValueError("本机记录已变化，请重新预检。")
                for table in TABLES:
                    db.execute(f"DELETE FROM {table}")
                    rows = source.execute(f"SELECT * FROM {table}")
                    marks = ",".join("?" for _ in rows.description)
                    db.executemany(f"INSERT INTO {table} VALUES({marks})", rows)
                if fingerprint(db) != fingerprint(source):
                    raise ValueError("恢复后内容不一致，已撤销。")
                generation = secrets.token_hex(16)
                db.execute("UPDATE settings SET generation=?", (generation,))
                check(db)
        return generation, safety["id"]
