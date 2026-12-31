"""Local, revision-checked user documents. Frozen rigs use a separate append-only endpoint."""

import json
from typing import Literal
from fastapi import HTTPException
from pydantic import Field
from .catalog import Id, Row, Text, canonical
from .market import today
from datetime import date
from pydantic import TypeAdapter
from .store import database
from .parts import inventory
from .rig import Plan, entries, validate, evaluate, prices


class Research(Row):
    original: str = Field(min_length=1, max_length=4000)
    memo: str = Field(max_length=2000)
    match: Id | None = None


class Picks(Row):
    ids: list[Id] = Field(max_length=500)


class Replacement(Row):
    kind: Id
    old: Id | None
    new: Id | None
    reason: Text
    day: str


class Device(Row):
    name: Text
    plan: Plan
    owned: list[Id] = Field(max_length=8)
    favorites: list[Id] = Field(default_factory=list, max_length=500)
    done: list[
        Literal[
            "inventory",
            "mount",
            "wires",
            "clearance",
            "boot",
            "identify",
            "test",
            "receipt",
        ]
    ] = Field(max_length=8)
    review: str = Field(max_length=2000)
    changes: list[Replacement] = Field(default_factory=list, max_length=500)


class Override(Row):
    product: Id
    field: Id
    original: int | float | str | bool | None
    personal: Text
    reason: Text
    version: str = Field(pattern="^[0-9a-f]{64}$")
    day: str
    enabled: bool = True


def check_device(obj, rows):
    validate(obj.plan, rows)
    if (
        set(obj.owned) - {k for k, v in obj.plan.parts.items() if v}
        or set(obj.favorites) - rows.keys()
        or any(len(v) != len(set(v)) for v in [obj.owned, obj.done, obj.favorites])
    ):
        raise ValueError("请检查已有配件、收藏和清单")
    current = dict(obj.plan.parts)
    for change in reversed(obj.changes):
        date.fromisoformat(change.day)
        if (
            change.kind not in current
            or change.new != current[change.kind]
            or change.new == change.old
            or any(
                rows.get(key, {}).get("kind") != change.kind
                if key
                else change.kind != "gpu"
                for key in [change.old, change.new]
            )
        ):
            raise ValueError("换件记录与设备不一致")
        current[change.kind] = change.old


TYPES = {
    "device": Device,
    "favorites": Picks,
    "override": Override,
    "draft": Plan,
    "profile": Plan,
    "card": Research,
    "shortlist": Picks,
}


class Update(Row):
    revision: int = Field(ge=0)
    value: dict


def document(kind, data, rows):
    if kind not in TYPES:
        raise ValueError("无效的个人资料类型")
    obj = TYPES[kind].model_validate(data)
    if isinstance(obj, Device):
        check_device(obj, rows)
    if isinstance(obj, Override):
        date.fromisoformat(obj.day)
        if obj.product not in rows or obj.field not in rows[obj.product]["spec"]:
            raise ValueError("请核对个人修订字段")
    if isinstance(obj, Plan):
        validate(obj, rows)
    if isinstance(obj, Picks) and (
        len(obj.ids) != len(set(obj.ids)) or set(obj.ids) - rows.keys()
    ):
        raise ValueError("候选型号无效")
    if isinstance(obj, Research) and obj.match and obj.match not in rows:
        raise ValueError("请核对关联型号")
    return obj.model_dump()


def references(db, kind, key, value):
    TypeAdapter(Id).validate_python(key)
    if kind in ("draft", "shortlist", "favorites") and key != "current":
        raise ValueError("记录编号无效")
    if kind == "override" and key != value["product"]:
        raise ValueError("修订型号不一致")
    if kind in ("device", "rig", "profile", "draft"):
        parent = value.get("plan", value).get("parent")
        if (
            parent
            and not db.execute(
                "SELECT 1 FROM workspace WHERE kind='rig' AND id=?", (parent,)
            ).fetchone()
        ):
            raise ValueError("关联实物方案不存在")


def check_workspace(db):
    rows, _ = inventory(db)
    for kind, key, raw in db.execute("SELECT kind,id,payload FROM workspace"):
        value = json.loads(raw)
        if kind != "rig":
            references(db, kind, key, document(kind, value, rows))
            continue
        if not isinstance(value, dict):
            raise ValueError("实物快照无效")
        plan = Plan.model_validate(value["plan"])
        validate(plan, rows)
        references(db, kind, key, value)
        report = value.get("report")
        if (
            not isinstance(report, dict)
            or not isinstance(report.get("items"), dict)
            or not isinstance(report.get("checks"), list)
            or {k: i["id"] for k, i in report["items"].items()}
            != {k: v for k, v in plan.parts.items() if v}
        ):
            raise ValueError("实物快照缺失")


def alternatives(plan, rows, offers, mode):
    validate(plan, rows)
    candidates = []
    totals = dict(checked=0, conflict=0, missing=0, outside=0, within=0)
    low = None
    priced = None
    fixed = set(plan.locked + plan.reused)
    # Compare one change at a time. Never relax the output path or assume missing prices are zero.
    for key, item in rows.items():
        k = item["kind"]
        if k in fixed or not plan.parts[k] or plan.parts[k] == key:
            continue
        replacement = plan.model_copy(update={"parts": {**plan.parts, k: key}})
        r = evaluate(replacement, rows, offers)
        counts = {
            status: [
                c["rule"]
                for c in r["checks"]
                if c["status"] == status and c["rule"] != "预算"
            ]
            for status in ["冲突", "待核实"]
        }
        totals["checked"] += 1
        if counts["冲突"]:
            totals["conflict"] += 1
            continue
        cost = r["total"]
        if cost is None:
            totals["missing"] += 1
        else:
            priced = cost if priced is None else min(priced, cost)
            if not counts["待核实"]:
                low = cost if low is None else min(low, cost)
            if cost > plan.budget * 100:
                totals["outside"] += 1
                continue
            totals["within"] += 1
        candidates.append(
            dict(
                id=key,
                kind=k,
                cost=cost,
                unknown=len(counts["待核实"]),
                capacity=item["spec"].get("gb", 0),
            )
        )

    def order(c):
        return (
            c["cost"] is None,
            -c["capacity"] if mode == c["kind"] else 0,
            c["cost"] or 0,
            c["unknown"],
            c["id"],
        )

    if mode != "cost":
        candidates = [v for v in candidates if v["kind"] == mode]
    return dict(
        **totals,
        reference=priced,
        minimum=low,
        gap=max(0, low - plan.budget * 100) if low is not None else None,
        options=sorted(candidates, key=order)[:10],
    )


def register_desk(api, path):
    @api.get("/desk")
    def desk():
        with database(path) as db:
            return {kind: entries(db, kind) for kind in TYPES}

    @api.put("/desk/{kind}/{key}")
    def put(kind: str, key: Id, update: Update):
        with database(path, write=True) as db:
            rows, market = inventory(db)
            value = document(kind, update.value, rows)
            references(db, kind, key, value)
            if kind == "override" and value["enabled"]:
                field = value["field"]
                if (
                    market.digest != value["version"]
                    or rows[key]["spec"][field] != value["original"]
                ):
                    raise HTTPException(409, "基础资料已更新，请刷新核对后保存修订。")
                value["day"] = str(today())
            row = db.execute(
                "SELECT revision,payload FROM workspace WHERE kind=? AND id=?",
                (kind, key),
            ).fetchone()
            if (row[0] if row else 0) != update.revision:
                raise HTTPException(409, "另一页面已更新，请另存或刷新核对。")
            if kind == "device" and row:
                old = json.loads(row[1])
                history = value["changes"]
                n = len(old["changes"])
                changed = {
                    k
                    for k, v in old["plan"]["parts"].items()
                    if v != value["plan"]["parts"][k]
                }
                if (
                    history[:n] != old["changes"]
                    or len(history) != n + len(changed)
                    or {c["kind"] for c in history[n:]} != changed
                    or any(
                        c["old"] != old["plan"]["parts"][c["kind"]] for c in history[n:]
                    )
                ):
                    raise ValueError("请为每次换件保留原记录并填写理由")
            db.execute(
                """INSERT INTO workspace(kind,id,revision,payload) VALUES(?,?,?,?)
    ON CONFLICT(kind,id) DO UPDATE SET payload=excluded.payload,revision=excluded.revision,updated=CURRENT_TIMESTAMP""",
                (kind, key, update.revision + 1, canonical(value)),
            )
        return dict(id=key, revision=update.revision + 1, value=value)

    @api.post("/real/search")
    def search(plan: Plan, mode: Literal["cost", "ram", "gpu", "disk"] = "cost"):
        with database(path) as db:
            rows, m = inventory(db)
            return alternatives(plan, rows, prices(m), mode)
