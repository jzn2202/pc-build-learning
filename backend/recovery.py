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
from .catalog import DATA, FIELDS, Catalog, current, canonical
from .market import check_history, current_market
from .domain import Draft, StudyPlan
from .decisions import SavedDecision

from io import BytesIO
from zipfile import BadZipFile, ZipFile, ZIP_STORED
import re

APP_VERSION = "0.8.0-dev"
TRANSFER_LIMIT = 64 * 1024 * 1024
FILES = ("manifest.json", "snapshot.sqlite3")
TABLES = (
    "settings",
    "records",
    "events",
    "lab_imports",
    "lab_builds",
    "market_imports",
    "workspace",
)
ROOT = Path(__file__).resolve().parents[1]


def digest(path):
    with path.open("rb") as f:
        return file_digest(f, "sha256").hexdigest()


# Match old manifests without shipping or rendering the retired content.
LEGACY_HASHES = {
    "cpu.md": "f1779826171590adacf8967d230251d44c662d151423bd5630da05d2970a670b",
    "quiz.json": "c2b686f4032d0a5bc8129b237a9ecd1720db30d3483efdb3352a6c4af702789a",
    "index.json": "1ab7e7eea47e94acb3ed684618788be9130c651a0b68ebef757bf2d0760721c7",
    "gpu.md": "678d4d4643fb2c1d4fa25db7d3d07594a2e974c3ea6fb53045e80cc0b3e708fe",
    "board.md": "39c2edfe30b653106c8da774bd55e2c44db252a9b28f5abdd429abb61714c930",
    "ram.md": "35938a4b19c1ccc7f90cfafa8f19fbfc0a2cfaa585aa50bd81126e49f1d31089",
    "disk.md": "8a1942a2c3439c9169ec8e38c452cdc3f5e0ddbef5147905fc828fb4b412953a",
    "psu.md": "fbfb5b2fda6f8c8b0bd01f488b74c5e19b4f0c8df8325f962881c47304293013",
    "cooler.md": "7bcd35b3e40cc39a0842eb3d716ec1e16b3ed7ad597d977b3aad22210ed11bc3",
    "case.md": "74611f6ba8868b2c922b61c1a49636d5e20218c5444d3cf90d9526c715cd5077",
    "topics.json": "c7a386998d2cce4ef49270cbe2faa61a512bc3796627920df3c21f1149da00ec",
}
LEGACY_TOPICS = {"display", "upgrade", "software", "research", "inspection"}


def resources(version=APP_VERSION):
    files = [DATA / "fields.json", DATA / "teaching.json"]
    if version in ("0.5.1-dev", "0.6.0-dev", "0.7.0-dev", APP_VERSION):
        files.append(DATA / "market-v1.json")
    if version in ("0.6.0-dev", "0.7.0-dev", APP_VERSION):
        files.append(DATA / "open-parts.json")
    result = {f.name: sha256(f.read_text("utf8").encode()).hexdigest() for f in files}
    if version == "0.3.0":
        result.update({k: LEGACY_HASHES[k] for k in ("cpu.md", "quiz.json")})
    elif version in ("0.3.1", "0.3.2", "0.4.0-dev", "0.4.1-dev"):
        result.update(LEGACY_HASHES)
        if version != "0.4.1-dev":
            del result["topics.json"]
    return result


def space(folder, size):
    if shutil.disk_usage(folder).free < size * 3 + 1024**2:
        raise ValueError("可用空间不足，请清理磁盘或将旧备份另存后重试。")


def schema(db):
    return db.execute("SELECT max(number) FROM schema_versions").fetchone()[0]


def check(db):
    if (
        db.execute("PRAGMA integrity_check").fetchone()[0] != "ok"
        or db.execute("PRAGMA foreign_key_check").fetchone()
    ):
        raise ValueError("数据库完整性检查未通过")
    if db.execute("SELECT COUNT(*) FROM settings").fetchone()[0] != 1:
        raise ValueError("缺少本机设置")
    if schema(db) == 1:
        return
    for kind, course, raw in db.execute("SELECT kind,key,value FROM records"):
        if (kind, course) == ("plan", "foundations"):
            StudyPlan.model_validate_json(raw)
            continue
        if course not in FIELDS:
            raise ValueError("记录类别不存在")
        v = json.loads(raw)
        if kind == "decision":
            SavedDecision.model_validate(v).validate_kind(course)
        elif kind == "draft":
            Draft.model_validate(v)
        elif kind == "progress" and (
            not isinstance(v, dict) or v.get("section") not in range(4)
        ):
            raise ValueError("阅读章节引用无效")
        elif kind.startswith("note") and not isinstance(v, str):
            raise ValueError("笔记格式错误")
    for kind, raw in db.execute("SELECT kind,payload FROM events"):
        v = json.loads(raw)
        if kind == "topic" and (
            v.get("topic") not in LEGACY_TOPICS or v.get("choice") not in range(3)
        ):
            raise ValueError("专题题目引用无效")
        if kind == "quiz" and (
            v.get("course", "cpu") not in FIELDS or v.get("question") not in range(4)
        ):
            raise ValueError("题目引用无效")
        if kind in ("step", "build"):
            Draft.model_validate(v["draft"])
            if not isinstance(v["report"]["checks"], list):
                raise ValueError("方案快照缺少诊断")
    if schema(db) >= 5:
        from .desk import check_workspace

        check_workspace(db)
    if schema(db) >= 4:
        check_history(db)
    if schema(db) >= 3:
        for version, expected, text in db.execute(
            "SELECT version,digest,package FROM lab_imports"
        ):
            cat = Catalog(text)
            if version != cat.pack.version or expected != cat.digest:
                raise ValueError("历史示例包校验失败")
        for row in db.execute("SELECT snapshot FROM lab_builds"):
            saved = json.loads(row[0])
            if set(saved["report"]["models"]) != set(saved["selection"]["parts"]):
                raise ValueError("示例快照选件缺失")


def summary(db):
    if schema(db) == 1:
        return dict(plans=0, decisions=0, builds=0, lab=0, catalog=0)
    market = current_market(db).pack if schema(db) >= 4 else None
    totals = {}
    if schema(db) >= 5:
        totals = dict(db.execute("SELECT kind,count(*) FROM workspace GROUP BY kind"))
        saved = db.execute(
            "SELECT payload FROM workspace WHERE kind='favorites'"
        ).fetchone()
        totals["favorites"] = len(json.loads(saved[0])["ids"]) if saved else 0
    return dict(
        devices=totals.get("device", 0),
        favorites=totals.get("favorites", 0),
        overrides=totals.get("override", 0),
        profiles=totals.get("profile", 0),
        cards=totals.get("card", 0),
        rigs=db.execute("SELECT count(*) FROM workspace WHERE kind='rig'").fetchone()[0]
        if schema(db) >= 5
        else 0,
        market=market.version if market else 1,
        quotes=len(market.quotes) if market else 0,
        plans=db.execute("SELECT count(*) FROM records WHERE kind='plan'").fetchone()[
            0
        ],
        decisions=db.execute(
            "SELECT count(*) FROM records WHERE kind='decision'"
        ).fetchone()[0],
        builds=db.execute("SELECT count(*) FROM events WHERE kind='build'").fetchone()[
            0
        ],
        lab=db.execute("SELECT count(*) FROM lab_builds").fetchone()[0]
        if schema(db) >= 3
        else 0,
        catalog=current(db).pack.version if schema(db) >= 3 else 0,
    )


def fingerprint(db):
    h = sha256()
    for table in TABLES:
        for row in db.execute(f"SELECT * FROM {table} ORDER BY rowid"):
            h.update(canonical([table, *row]).encode())
    return h.hexdigest()


class Recovery:
    def __init__(self, path):
        self.path = path
        self.folder = (
            ROOT / "backups"
            if path.parent == ROOT / "database"
            else path.parent / "backups"
        )
        self.folder.mkdir(exist_ok=True)
        if path.exists() and path.stat().st_size:
            with database(path) as db:
                version = schema(db)
            if version in (1, 2, 3, 4):
                self.create("upgrade")

    def create(self, reason):
        key = secrets.token_hex(16)
        space(self.folder, self.path.stat().st_size)
        with TemporaryDirectory(dir=self.folder) as tmp:
            target = Path(tmp) / "snapshot.sqlite3"
            with (
                closing(sqlite3.connect(self.path)) as src,
                closing(sqlite3.connect(target)) as out,
            ):
                src.backup(out)
                version = schema(out)
                check(out)
                info = dict(
                    id=key,
                    app=APP_VERSION,
                    schema=version,
                    reason=reason,
                    created=datetime.now(timezone.utc).isoformat(),
                    counts=summary(out),
                    content="hardware-v1",
                    resources=resources(),
                    size=target.stat().st_size,
                    sha256=digest(target),
                )
            (target.parent / "manifest.json").write_text(
                canonical(info), encoding="utf8"
            )
            target.parent.rename(self.folder / key)
        return info

    def list(self):
        result = []
        for directory in self.folder.iterdir():
            if (
                not re.fullmatch("[0-9a-f]{32}", directory.name)
                or not directory.is_dir()
            ):
                continue
            f = directory / "manifest.json"
            try:
                data = json.loads(f.read_text("utf8"))
                if (
                    data["id"] == f.parent.name
                    and isinstance(data["created"], str)
                    and data["reason"] in ("manual", "upgrade", "import", "restore")
                    and isinstance(data["counts"], dict)
                    and all(
                        type(data["counts"].get(k)) is int for k in ("builds", "lab")
                    )
                ):
                    result.append(data)
                    continue
            except (OSError, ValueError, TypeError, KeyError, RecursionError):
                pass
            result.append(dict(id=directory.name, created="", damaged=True))
        return sorted(result, key=lambda v: v["created"], reverse=True)

    @contextmanager
    def verified(self, key, folder=None):
        folder = folder or self.folder
        directory = folder / key
        if not (
            len(key) == 32
            and all(c in "0123456789abcdef" for c in key)
            and directory.resolve().parent == folder.resolve()
        ):
            raise ValueError("无效的备份编号")
        try:
            meta = json.loads((directory / "manifest.json").read_text("utf8"))
        except (OSError, ValueError) as exc:
            raise ValueError(
                "备份清单损坏或缺失，请从原机重新复制完整备份目录。"
            ) from exc
        src = directory / "snapshot.sqlite3"
        legacy = isinstance(meta, dict) and meta.get("app") == "0.3.0"
        if (
            not isinstance(meta, dict)
            or not {"id", "schema", "content", "app", "size", "sha256"}.issubset(meta)
            or meta.get("resources") != resources(meta.get("app"))
        ):
            raise ValueError("备份清单或示例包版本不匹配，请核对原始程序文件。")
        if (
            meta["id"] != key
            or meta["schema"] not in (1, 2, 3, 4, 5)
            or meta["content"] != ("cpu-v1" if legacy else "hardware-v1")
            or meta["app"]
            not in (
                "0.3.0",
                "0.3.1",
                "0.3.2",
                "0.4.0-dev",
                "0.4.1-dev",
                "0.5.0-dev",
                "0.5.1-dev",
                "0.6.0-dev",
                "0.7.0-dev",
                APP_VERSION,
            )
        ):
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
                if folder != self.folder:
                    with database(self.path) as current_db:
                        for table in TABLES:
                            columns = f"PRAGMA table_info({table})"
                            if list(db.execute(columns)) != list(
                                current_db.execute(columns)
                            ):
                                raise ValueError(
                                    "迁移数据表结构不匹配，请核对原机与本机程序版本。"
                                )
                check(db)
                yield db, meta

    def download(self, key):
        with self.verified(key):
            folder = self.folder / key
            if (
                sum((folder / file).stat().st_size for file in FILES)
                > TRANSFER_LIMIT - 1024
            ):
                raise ValueError("迁移包超过 64 MB，请保留原始备份并使用备份目录迁移。")
            stream = BytesIO()
            with ZipFile(stream, "w") as pack:
                for name in FILES:
                    pack.write(folder / name, name)
            return stream.getvalue()

    @contextmanager
    def unpack(self, body):
        with TemporaryDirectory(dir=self.path.parent) as tmp:
            try:
                with ZipFile(BytesIO(body)) as pack:
                    if (
                        sorted(pack.namelist()) != list(FILES)
                        or any(
                            i.compress_type != ZIP_STORED
                            or i.file_size != i.compress_size
                            or i.flag_bits & 1
                            for i in pack.infolist()
                        )
                        or pack.getinfo(FILES[0]).file_size > 65536
                        or sum(i.file_size for i in pack.infolist()) > TRANSFER_LIMIT
                    ):
                        raise ValueError(
                            "应选择本程序原样导出的迁移 ZIP，请勿重压或添加文件。"
                        )
                    manifest = pack.read(FILES[0])
                    meta = json.loads(manifest)
                    key = meta["id"]
                    if not re.fullmatch("[0-9a-f]{32}", key):
                        raise ValueError("备份编号不正确，请从原机重新导出。")
                    folder = Path(tmp) / key
                    folder.mkdir()
                    (folder / FILES[0]).write_bytes(manifest)
                    (folder / FILES[1]).write_bytes(pack.read(FILES[1]))
            except (
                BadZipFile,
                KeyError,
                TypeError,
                RuntimeError,
                UnicodeError,
                json.JSONDecodeError,
                EOFError,
            ) as exc:
                raise ValueError(
                    "迁移包损坏或清单不全，请从原机重新导出完整 ZIP。"
                ) from exc
            try:
                yield key, Path(tmp)
            except (
                sqlite3.DatabaseError,
                KeyError,
                TypeError,
                AttributeError,
                IndexError,
            ) as exc:
                raise ValueError(
                    "迁移数据库或记录不完整，请重新导出或改选其他备份。"
                ) from exc

    def preview(self, key, folder=None):
        with self.verified(key, folder) as (source, meta), database(self.path) as db:
            return dict(
                id=key,
                sha256=meta["sha256"],
                base=fingerprint(db),
                before=summary(db),
                after=summary(source),
            )

    def restore(self, ticket, folder=None):
        with self.verified(ticket["id"], folder) as (source, meta):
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
