"""Local, revision-checked user documents. Frozen rigs use a separate append-only endpoint."""

import json
from typing import Literal
from fastapi import HTTPException
from pydantic import Field
from .catalog import Id, Row, canonical
from .store import database
from .parts import inventory
from .rig import Plan, entries, validate, evaluate, prices


class Research(Row):
    original: str = Field(min_length=1, max_length=4000)
    memo: str = Field(max_length=2000)
    match: Id | None = None


class Picks(Row):
    ids: list[Id] = Field(max_length=500)


TYPES = {"draft": Plan, "profile": Plan, "card": Research, "shortlist": Picks}


class Update(Row):
    revision: int = Field(ge=0)
    value: dict


def document(kind, data, rows):
    if kind not in TYPES:
        raise ValueError("无效的个人资料类型")
    obj = TYPES[kind].model_validate(data)
    if isinstance(obj, Plan):
        validate(obj, rows)
    if isinstance(obj, Picks) and (
        len(obj.ids) != len(set(obj.ids)) or set(obj.ids) - rows.keys()
    ):
        raise ValueError("候选型号无效")
    if isinstance(obj, Research) and obj.match and obj.match not in rows:
        raise ValueError("请核对关联型号")
    return obj.model_dump()


def check_workspace(db):
    rows, _ = inventory(db)
    for kind, raw in db.execute("SELECT kind,payload FROM workspace"):
        value = json.loads(raw)
        if kind != "rig":
            document(kind, value, rows)
            continue
        if not isinstance(value, dict):
            raise ValueError("实物快照无效")
        plan = Plan.model_validate(value["plan"])
        validate(plan, rows)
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
            rows, _ = inventory(db)
            value = document(kind, update.value, rows)
            if kind in ("draft", "shortlist") and key != "current":
                raise ValueError("记录编号无效")
            row = db.execute(
                "SELECT revision FROM workspace WHERE kind=? AND id=?", (kind, key)
            ).fetchone()
            if (row[0] if row else 0) != update.revision:
                raise HTTPException(409, "另一页面已更新，请另存或刷新核对。")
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
