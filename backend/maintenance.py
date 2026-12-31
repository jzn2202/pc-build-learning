"""Configuration checks, import previews and local recovery endpoints."""

from collections import OrderedDict
import secrets
import sqlite3
import time
from .recovery import TRANSFER_LIMIT

from fastapi import HTTPException, Request
from fastapi.responses import JSONResponse, Response
from pydantic import BaseModel, Field, ValidationError

from .audit import audit
from .decisions import freeze
from .reports import store_snapshot, snapshot_view, saved, reassess, changes
from .catalog import Catalog, FIELDS, TABLES, Positive, canonical, current
from .lab import SCENARIOS, Selection, Search, alternatives, evaluate, gpu_groups
from .store import database
from .market import Market, current_market

MAX_BYTES = 2 * 1024 * 1024


async def read_package(request):
    body = bytearray()
    async for chunk in request.stream():
        if len(body) + len(chunk) > MAX_BYTES:
            raise HTTPException(413, "数据包不能超过 2 MB")
        body.extend(chunk)
    return body.decode("utf-8-sig")


class Backup(BaseModel):
    id: str = Field(pattern=r"^[0-9a-f]{32}$")


class Confirmation(BaseModel):
    preview: str
    base: str
    sha256: str


class Preview(BaseModel):
    original: Selection
    proposed: Selection


class SaveLab(Selection):
    name: str = Field(min_length=1, max_length=80)
    decision_refs: dict[str, Positive] = Field(default_factory=dict, max_length=8)


def diff(before, after):
    changes = []
    for name in TABLES:

        def by_key(pack):
            rows = getattr(pack, name)
            if name == "support":
                return {(v.board, v.product, v.condition): v for v in rows}
            if name == "results":
                return {(v.group, v.product): v for v in rows}
            return {v.id: v for v in rows}

        a, b = by_key(before), by_key(after)
        for key in sorted(a.keys() | b.keys()):
            if a.get(key) == b.get(key):
                continue
            label = key if isinstance(key, str) else " / ".join(key)
            if key not in a or key not in b:
                changes.append(f"{name} · {label} · " + ("新增" if key in b else "移除"))
                continue
            old, new = a[key].model_dump(), b[key].model_dump()
            for k in old:
                if old[k] == new[k]:
                    continue
                if name == "items" and k in ("category", "brand", "part", "revision"):
                    raise ValueError(f"{label} 身份冲突，请为不同版本分配新的 ID。")
                if k == "specs":
                    for f in sorted(old[k].keys() | new[k].keys()):
                        x, y = old[k].get(f), new[k].get(f)
                        if x != y:
                            changes.append(f"{label} · {f} · {x} → {y}")
                else:
                    changes.append(f"{name} · {label} · {k} · {old[k]} → {new[k]}")
    return changes


def register(app, api, recovery):
    path = recovery.path
    tickets = OrderedDict()

    def issue(action, data, package=None):
        token = secrets.token_hex(16)
        tickets[token] = (action, data, package, time.monotonic())
        if len(tickets) > 8:
            tickets.popitem(last=False)
        return dict(preview=token, **data)

    def consume(action, obj):
        ticket = tickets.pop(obj.preview, None)
        if ticket:
            op, data, package, created = ticket
            if (
                action == op
                and data["base"] == obj.base
                and data["sha256"] == obj.sha256
                and time.monotonic() - created < 600
            ):
                return data, package
        raise HTTPException(409, "预览已失效，请重新预览。")

    @app.exception_handler(ValueError)
    async def invalid(_, exc):
        if isinstance(exc, ValidationError):
            reason = "；".join(".".join(map(str, e["loc"])) + " 格式错误" for e in exc.errors()[:6])
        else:
            reason = str(exc)[:500]
        return JSONResponse({"detail": reason}, 422)

    async def unavailable(_, exc):
        return JSONResponse({"detail": "无法读取或保存数据，请检查备份文件、可用空间及目录权限。"}, 503)

    for error in [OSError, sqlite3.Error, KeyError, RecursionError]:
        app.add_exception_handler(error, unavailable)

    @api.get("/lab")
    def lab():
        with database(path) as db:
            cat = current(db)
            saved = [
                snapshot_view(r)
                for r in db.execute("SELECT * FROM lab_builds ORDER BY rowid DESC")
            ]
        return dict(
            version=cat.pack.version,
            fields=FIELDS,
            sources=cat.pack.sources,
            items=cat.pack.items,
            scenarios=SCENARIOS,
            saved=saved,
            date=cat.pack.as_of,
            gpu_groups=gpu_groups(cat),
        )

    def inspect(db, selection):
        cat = current(db)
        if selection.version != cat.pack.version:
            raise HTTPException(409, "示例数据已更新，请刷新后重新选配。")
        return cat, evaluate(cat, selection)

    @api.post("/lab/check")
    def evaluate_lab(selection: Selection):
        with database(path) as db:
            cat, report = inspect(db, selection)
        return report

    @api.post("/lab/search")
    def search_lab(selection: Search):
        with database(path) as db:
            cat, _ = inspect(db, selection)
        return alternatives(cat, selection)

    @api.post("/lab/save")
    def save_lab(obj: SaveLab):
        if not obj.name.strip():
            raise ValueError("请填写方案名")
        with database(path, write=True) as db:
            cat, report = inspect(db, obj)
            return store_snapshot(db, obj.name, obj, cat, report, decisions=freeze(db, obj))

    @api.post("/lab/preview")
    def preview_parts(obj: Preview):
        with database(path) as db:
            cat, before = inspect(db, obj.original)
            if obj.proposed.version != cat.pack.version:
                raise HTTPException(409, "资料变化，请重新预览。")
            if obj.original.layout.reused != obj.proposed.layout.reused:
                raise ValueError("请在原方案中明确修改复用条件。")
            if obj.original.layout.included == "confirmed" and any(
                obj.original.parts[k] != obj.proposed.parts[k] for k in ("cpu", "cooler")
            ):
                raise ValueError("请先解除随附条件，再更换处理器或散热器。")
            after = evaluate(cat, obj.proposed)
        return dict(report=after, changes=changes(before, after))

    @api.get("/lab/saved/{key}/compare/{other}")
    def compare_saved(key: str, other: str):
        if key == other:
            raise ValueError("请选择两个不同的方案版本。")
        with database(path) as db:
            a, b = saved(db, key), saved(db, other)
        return changes(a["report"], b["report"])

    @api.get("/lab/saved/{key}/export")
    def export_report(key: str):
        with database(path) as db:
            entry = saved(db, key)
        return Response(
            canonical(dict(site="装机配置助手", simulated=True, **entry)),
            media_type="application/json",
            headers={"Content-Disposition": f'attachment; filename="build-{entry["id"]}.json"'},
        )

    @api.post("/lab/saved/{key}/preview")
    def preview_report(key: str):
        with database(path) as db:
            cat = current(db)
            entry = saved(db, key)
            selection, report, diff = reassess(cat, entry)
        return issue(
            "recheck",
            dict(
                base=cat.digest,
                sha256=entry["report"]["digest"],
                id=key,
                version=selection.version,
                report=report,
                changes=diff,
            ),
        )

    @api.post("/lab/recheck")
    def recheck(obj: Confirmation):
        data, _ = consume("recheck", obj)
        with database(path, write=True) as db:
            cat = current(db)
            entry = saved(db, data["id"])
            if cat.digest != obj.base or entry["report"]["digest"] != obj.sha256:
                raise HTTPException(409, "资料变化，请重新预览。")
            selection, report, diff = reassess(cat, entry)
            return store_snapshot(
                db,
                entry["name"][:66] + " · 复评",
                selection,
                cat,
                report,
                entry["id"],
                diff,
                decisions=entry.get("decisions"),
            )

    @api.get("/lab/audit")
    def audit_report():
        with database(path) as db:
            cat = current(db)
        return dict(version=cat.pack.version, scenarios=audit(cat))

    @api.get("/lab/package")
    def package():
        with database(path) as db:
            cat = current(db)
        return Response(
            cat.text,
            media_type="application/json",
            headers={"Content-Disposition": f'attachment; filename="lab-v{cat.pack.version}.json"'},
        )

    @api.post("/imports/preview")
    async def preview(request: Request):
        candidate = Catalog(await read_package(request))
        with database(path) as db:
            old = current(db)
        if candidate.digest == old.digest:
            return dict(duplicate=True)
        if candidate.pack.version <= old.pack.version:
            raise HTTPException(409, "版本冲突，请先导出当前示例包，再提高版本号。")
        changes = diff(old.pack, candidate.pack)
        if candidate.pack.as_of != old.pack.as_of:
            changes.insert(0, f"核价日 · {old.pack.as_of} → {candidate.pack.as_of}")
        scenarios = audit(candidate)
        previous = {r["name"]: r for r in audit(old)}
        for row in scenarios:
            before = previous.get(row["name"], {})
            row.update(previous=before.get("actual"), previous_fen=before.get("fen"))
        data = dict(
            base=old.digest,
            sha256=candidate.digest,
            version=candidate.pack.version,
            changes=changes,
            scenarios=scenarios,
            count=len(candidate.items),
            blocked=any(not s["ok"] for s in scenarios),
        )
        if data["blocked"]:
            return data
        return issue("import", data, candidate)

    @api.post("/imports/apply")
    def apply(obj: Confirmation):
        _, candidate = consume("import", obj)
        with database(path) as db:
            if current(db).digest != obj.base:
                raise HTTPException(409, "示例包已变更，请重新预览。")
        backup = recovery.create("import")
        with database(path, write=True) as db:
            if current(db).digest != obj.base:
                raise HTTPException(409, "示例包已变更，请重新预览。")
            db.execute(
                "INSERT INTO lab_imports(version,digest,package) VALUES (?,?,?)",
                (candidate.pack.version, candidate.digest, candidate.text),
            )
        return dict(backup=backup["id"], version=candidate.pack.version)

    @api.get("/market")
    def market():
        with database(path) as db:
            return current_market(db).view()

    @api.get("/market/package")
    def market_package():
        with database(path) as db:
            bundle = current_market(db)
        return Response(bundle.text, media_type="application/json", headers={
            "Content-Disposition": f'attachment; filename="market-v{bundle.pack.version}.json"'
        })

    @api.post("/market/preview")
    async def market_preview(request: Request):
        candidate = Market(await read_package(request))
        if len(candidate.text.encode()) > MAX_BYTES:
            raise HTTPException(413, "规范化后的实物资料包不能超过 2 MB")
        with database(path) as db:
            old = current_market(db)
        if old.digest == candidate.digest:
            return dict(duplicate=True)
        from .parts import BASE
        if candidate.items.keys() & BASE.keys():
            raise ValueError("产品 ID 与实物装机目录重复")
        changes = candidate.changes(old)
        return issue("market", dict(
            base=old.digest, sha256=candidate.digest, version=candidate.pack.version,
            changes=changes, count=len(candidate.items), quotes=len(candidate.quotes),
            impact=candidate.fit_changes(old),
        ), candidate)

    @api.post("/market/apply")
    def apply_market(obj: Confirmation):
        _, candidate = consume("market", obj)

        def check_base(db):
            if current_market(db).digest != obj.base:
                raise HTTPException(409, "实物资料已变化，请重新预览。")

        with database(path) as db:
            check_base(db)
        backup = recovery.create("import")
        with database(path, write=True) as db:
            check_base(db)
            db.execute(
                "INSERT INTO market_imports(version,digest,package) VALUES (?,?,?)",
                (candidate.pack.version, candidate.digest, candidate.text),
            )
        return dict(backup=backup["id"], version=candidate.pack.version)

    @api.get("/backups")
    def backups():
        return recovery.list()

    @api.post("/backups")
    def backup():
        return recovery.create("manual")

    @api.post("/restores/preview")
    def preflight(obj: Backup):
        return issue("restore", recovery.preview(obj.id))

    @api.post("/restores/apply")
    def restore(obj: Confirmation):
        data, _ = consume("restore", obj)
        generation, backup_id = recovery.restore(data)
        app.state.generation = generation
        tickets.clear()
        return dict(backup=backup_id)

    @api.get("/backups/{key}/transfer")
    def download(key: str):
        return Response(
            recovery.download(key),
            media_type="application/zip",
            headers={
                "Content-Disposition": f'attachment; filename="pc-build-{key}.zip"'
            },
        )

    @api.post("/transfers/preview")
    async def transfer_preview(request: Request):
        body = bytearray()
        async for chunk in request.stream():
            if len(body) + len(chunk) > TRANSFER_LIMIT:
                raise HTTPException(413, "迁移文件不能超过 64 MB")
            body.extend(chunk)
        with recovery.unpack(body) as (key, folder):
            data = recovery.preview(key, folder)
        for token in list(tickets):
            if tickets[token][0] == "transfer":
                del tickets[token]
        return issue("transfer", data, body)

    @api.post("/transfers/apply")
    def transfer_apply(obj: Confirmation):
        data, body = consume("transfer", obj)
        with recovery.unpack(body) as (_, folder):
            generation, backup_id = recovery.restore(data, folder)
        app.state.generation = generation
        tickets.clear()
        return dict(backup=backup_id)
