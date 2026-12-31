"""Real assembly snapshots. Estimates and missing evidence never become a pass."""

import json
import math
import secrets
from pydantic import Field
from fastapi import HTTPException
from .catalog import Row, Id, Text, canonical
from .parts import KINDS, BOARD, BIOS, SUPPORT, DB, BENCH, templates, inventory
from .store import database
from .market import LAYOUTS, today


class Plan(Row):
    name: Text
    budget: int = Field(ge=1, le=10000000)
    parts: dict[str, Id | None]
    need: int = Field(ge=0, le=4096)
    vram: int = Field(ge=0, le=512)
    goal: Text
    bios: str = Field(default="", max_length=40)
    layout: str = "fan"
    trays: int = Field(default=1, ge=1, le=2)
    extras: int = Field(default=0, ge=0, le=1000000)
    reused: list[str] = Field(default_factory=list)
    locked: list[str] = Field(default_factory=list)
    reason: str = Field(default="", max_length=2000)
    parent: Id | None = None
    original: str = Field(default="", max_length=4000)


def validate(plan, rows):
    if (
        set(plan.parts) != set(KINDS)
        or set(plan.reused + plan.locked) - set(KINDS)
        or plan.layout not in (*LAYOUTS, "other")
    ):
        raise ValueError("类别或布局无效")
    for k, key in plan.parts.items():
        if k == "gpu" and key is None:
            continue
        if key not in rows or rows[key]["kind"] != k:
            raise ValueError(KINDS[k] + "型号无效")


def evaluate(p, rows, offers):
    validate(p, rows)
    items = {k: rows[v] for k, v in p.parts.items() if v}
    cpu, g, b, r, d, w, h, c = [items.get(k, {}).get("spec", {}) for k in KINDS]
    checks = []

    def add(rule, ok, desc):
        checks.append(
            dict(
                rule=rule,
                status="待核实" if ok is None else "冲突" if not ok else "满足",
                reason=desc,
            )
        )

    def limit(label, value, cap, unit):
        if not value or not cap:
            add(label, None, "缺少对应条件或规格")
        else:
            add(
                label,
                value <= cap,
                f"{value} / {cap} {unit} · "
                + ("余量 " if value <= cap else "超出 ")
                + f"{abs(round(cap - value, 2))} {unit}",
            )

    add("插槽", cpu["socket"] == b["socket"], cpu["socket"] + " / " + b["socket"])
    known = items["board"]["part"] == BOARD
    minimum = BIOS.get(items["cpu"].get("tag")) if known else None
    ok = None
    if minimum and minimum != "all" and p.bios.isascii() and p.bios.isdigit():
        ok = int(p.bios) >= int(minimum)
    add(
        "固件",
        ok,
        (
            "支持表已列出，版本列为 all，仍须核实现有 BIOS"
            if minimum == "all"
            else "最低 " + minimum + "，当前 " + (p.bios or "未知")
        )
        if minimum
        else "查对应修订的 CPU 支持表",
    )
    add("扣具", cpu["socket"] in h["mount"], cpu["socket"] + " · 复核包装内扣具")
    add(
        "主板板型", b["form"] in c["boards"], b["form"] + " / " + ", ".join(c["boards"])
    )
    add(
        "内存代际",
        b["ddr"] == r["ddr"] and (not cpu.get("types") or r["ddr"] in cpu["types"]),
        r["ddr"] + " / " + b["ddr"],
    )
    limit("内存插槽", r["modules"], b["slots"], "槽")
    limit("主板容量", r["gb"], b["maxgb"], "GB")
    limit("任务内存", p.need, r["gb"], "GB")
    add("内存档位", None, f"{r['speed']} MT/s 标称值，核对控制器和套装验证表")
    add(
        "存储",
        True if known and b["nvme"] else None,
        f"{d['form']} · "
        + (
            "优先 M.2_1，使用 M.2_3 会停用 PCIEX16_2"
            if known
            else "核对协议、槽位与共享通道"
        ),
    )
    limit("散热限高", h["height"], c.get("maxair"), "mm")
    if g:
        limit("显卡长度", g["length"], c.get("limits", {}).get(p.layout), "mm")
        limit("机箱槽位", math.ceil(g.get("slot") or 0), c.get("slots"), "槽")
        if p.vram:
            limit("任务显存", p.vram, g["gb"], "GB")
        connectors = g.get("power", {})
        pins = g.get("pins")
        wide = (1 if pins == 16 else 0) or (
            connectors.get("pcie_12VHPWR") or connectors.get("pcie_12V_2x6") or 0
        )
        small = (1 if pins in (6, 8) else 0) or (
            connectors.get("pcie_8_pin", 0) or 0
        ) + (connectors.get("pcie_6_pin", 0) or 0)
        if not wide and not small:
            add("显卡供电", None, "检查显卡原装线材")
        if wide:
            limit("16 针供电", wide, w.get("pin16"), "组")
        if small:
            limit("6+2 针供电", small, w.get("pin8"), "组")
        limit("厂商建议电源", g.get("recommend"), w["watts"], "W")
        add("走线与占用", None, "核实侧板净空、线材弯曲和相邻扩展位")
    else:
        ig = cpu.get("igpu")
        add(
            "核显输出",
            False
            if str(ig).lower() in ("0", "none", "no", "n/a") and ig is not None
            else True
            if known and ig and "radeon" in ig.lower()
            else None,
            f"{ig or '查处理器规格'} · 检查主板输出和显示器",
        )
        if p.vram:
            add("任务显存", False, "当前无独显")
    limit("CPU 供电", b.get("eps"), w.get("eps"), "组")
    limit(
        "电源仓",
        w["length"],
        (155 if p.trays == 2 else 255) if p.parts["case"] == "north" else None,
        "mm",
    )
    add(
        "整机复核",
        None,
        "核对实物批次、散热余量、峰值功耗、显示和具体软件实测。目录匹配只作初筛。",
    )
    cost = p.extras * 100
    lines = {}
    missing = []
    for k, i in items.items():
        if k in p.reused:
            continue
        offer = offers.get(i["id"])
        if offer is None:
            missing.append(k)
        else:
            cost += offer["fen"]
            lines[k] = offer
    add(
        "预算",
        None if missing else cost <= p.budget * 100,
        "缺价不算总额" if missing else f"采购 {cost / 100:g} 元 / 预算 {p.budget} 元",
    )
    return dict(
        items=items,
        checks=checks,
        subtotal=cost,
        total=None if missing else cost,
        lines=lines,
        missing=missing,
        day=str(today()),
        support=SUPPORT if known else None,
    )


def prices(m):
    return {
        q["product"]: q
        for q in sorted(m.view()["quotes"], key=lambda q: -q["fen"])
        if q["active"]
    }


def entries(db, kind):
    return [
        dict(id=i, revision=r, updated=t, value=json.loads(v))
        for i, r, t, v in db.execute(
            "SELECT id,revision,updated,payload FROM workspace WHERE kind=? ORDER BY rowid DESC",
            (kind,),
        )
    ]


def register_real(api, path):
    @api.get("/real")
    def catalog():
        with database(path) as db:
            rows, m = inventory(db)
            return dict(
                items=rows,
                kinds=KINDS,
                layouts=LAYOUTS,
                presets=templates(rows),
                bench=BENCH,
                history=entries(db, "rig"),
                license=DB["license"],
                credit=DB["credit"],
                digest=m.digest,
            )

    @api.post("/real/check")
    def check(p: Plan):
        with database(path) as db:
            rows, m = inventory(db)
            return evaluate(p, rows, prices(m))

    @api.post("/real/save")
    def save(p: Plan, digest: str):
        with database(path, write=True) as db:
            rows, m = inventory(db)
            if digest != m.digest:
                raise HTTPException(409, "资料版本已变，请刷新并复核。")
            if (
                p.parent
                and not db.execute(
                    "SELECT 1 FROM workspace WHERE kind='rig' AND id=?", (p.parent,)
                ).fetchone()
            ):
                raise ValueError("原方案已不存在")
            key = "rig-" + secrets.token_hex(10)
            snapshot = dict(
                plan=p.model_dump(),
                report=evaluate(p, rows, prices(m)),
                version=m.digest,
            )
            db.execute(
                "INSERT INTO workspace(kind,id,revision,payload) VALUES ('rig',?,1,?)",
                (key, canonical(snapshot)),
            )
        return dict(id=key, value=snapshot)
