"""Independent exercises for the eight-category teaching catalog."""

from collections import Counter
from functools import lru_cache
from itertools import islice, product
from math import prod

from pydantic import BaseModel, ConfigDict, Field

from .catalog import FIELDS, Id
from .layout import Layout, exercises, ANCHORS

BASE = dict(cpu="c8", gpu="mini", board="m5", ram="d5", disk="s1", psu="p6", cooler="air", case="large")
SCENARIOS = {
    "office": (
        "核显办公",
        "不装独显，确认显示信号从哪里来。",
        3300,
        dict(BASE, cpu="c4", gpu=None, psu="p4", case="small"),
    ),
    "graphics": ("独显装机", "比较套餐价和单买价，核对供电与机箱。", 6000, BASE),
    "fit": (
        "小机箱挑战",
        "保留机箱，解决长度、供电和散热冲突。",
        6000,
        dict(BASE, gpu="max", case="small", psu="p4", cooler="tower"),
    ),
    "research": ("资料待查", "工程样卡缺少长度与报价，换成有资料的版本。", 6000, dict(BASE, gpu="sample")),
}
LAYOUT = "标准风冷布局"


class Selection(BaseModel):
    model_config = ConfigDict(extra="forbid", strict=True)
    parts: dict[str, Id | None]
    budget: int = Field(ge=0, le=9999999)
    version: int
    kits: bool = True
    layout: Layout = Field(default_factory=Layout)


def pricing(catalog, parts, kits, layout):
    """Minimum unpaid-for-parts quote cover; reused instances never enter an offer."""
    p = catalog.pack
    wanted = Counter(v for k, v in parts.items() if v and k not in layout.reused)
    if layout.included == "confirmed":
        if {"cooler", "cpu"} & layout.reused.keys():
            raise ValueError("随附散热按本次购买处理器计价，请取消处理器和散热器的复用。")
        wanted[parts["cooler"]] -= 1
    wanted[parts["ram"]] += layout.ram_sets - 1
    if layout.second:
        wanted[layout.second] += 1
    latest = {}
    for q in p.quotes:
        if not (q.day <= p.as_of and Counter(q.items) <= wanted):
            continue
        key = (tuple(sorted(q.items.items())), q.channel, q.condition)
        if key not in latest or q.day > latest[key].day:
            latest[key] = q
    offers = [q for q in latest.values() if q.valid(p.as_of) and (kits or q.unit == "single")]
    by_id = {q.id: q for q in offers}
    by_item = {}
    for q in offers:
        for item in q.items:
            by_item.setdefault(item, []).append((q, Counter(q.items)))

    @lru_cache(None)
    def cost(remaining):
        if not remaining:
            return 0, 0, (), ()
        item = remaining[0]
        n, total, ids, absent = cost(remaining[1:])
        best = (n + 1, total, ids, absent + (item,))
        left = Counter(remaining)
        for q, units in by_item.get(item, ()):
            if units <= left:
                n, total, ids, absent = cost(tuple(sorted((left - units).elements())))
                best = min(best, (n, total + q.fen, ids + (q.id,), absent))
        return best

    _, fen, ids, missing = cost(tuple(sorted(wanted.elements())))
    lines = [
        dict(
            id=q.id,
            models=[catalog.items[i].model + (f" × {n}" if n > 1 else "") for i, n in q.items.items()],
            fen=q.fen,
            day=q.day.isoformat(),
            source=q.source,
            unit=q.unit,
        )
        for q in (by_id[k] for k in ids)
    ]
    for item, name, amount in [
        ("monitor", "外设", layout.peripherals),
        ("fees", "运费与服务费", layout.shipping),
    ]:
        if amount:
            fen += amount * 100
            lines.append(
                dict(id=item, models=[name], fen=amount * 100, day=p.as_of.isoformat(), source="题面输入")
            )
    return dict(
        fen=fen,
        missing=[catalog.items[x].model for x in missing],
        lines=lines,
        reused=[catalog.items[x].model for x in layout.reused.values()],
        pending=None if missing else max(0, fen - layout.paid * 100),
        net=None if missing else fen - layout.sold * 100,
    )


def evaluate(cat, selection):
    parts = selection.parts
    if set(parts) != set(FIELDS):
        raise ValueError("请提供八类选件，核显方案的独显用 null")
    for kind, item in parts.items():
        if kind == "gpu" and item is None:
            continue
        if item not in cat.items or cat.items[item].category != kind:
            raise ValueError(f"{kind} 型号不存在或类别不符")
    layout = selection.layout
    if any(parts.get(k) != v for k, v in layout.reused.items()):
        raise ValueError("复用件不能被替换，请先取消复用。")
    checks = []

    def record(rule, title, status, reason, sources=()):
        checks.append(
            dict(
                rule=rule,
                title=title,
                status=status,
                reason=reason,
                sources=sorted(set(sources)),
                lesson=ANCHORS[rule[:3]],
            )
        )

    def compare(rule, title, keys, fn, fix):
        values, refs, missing = [], [], []
        for token in keys.split():
            kind, key = token.split(".")
            product = cat.items[parts[kind]]
            fact = product.specs.get(key)
            if fact:
                refs.append(fact.source)
            if not fact or fact.status != "given" or fact.condition != LAYOUT:
                missing.append(product.model + "的" + FIELDS[kind]["fields"][key]["label"])
            else:
                values.append(fact.value)
        if missing:
            record(rule, title, "unknown", "请查标准布局规格表，核实" + "、".join(missing) + "。", refs)
            return
        ok, why = fn(*values)
        record(rule, title, "pass" if ok else "fail", why if ok else why + "。" + fix, refs)

    def limit(a, b):
        return a <= b, f"{a:g} / {b:g} mm" + (f"，超出 {a - b:g} mm" if a > b else "，未超限")

    def match(a, b):
        return a == b, f"{a} 与 {b}" + (" 一致" if a == b else " 不匹配")

    compare("D01.socket", "处理器插槽", "cpu.socket board.socket", match, "换同插槽的主板。")
    support = next(
        (
            r
            for r in cat.pack.support
            if r.board == parts["board"] and r.product == parts["cpu"] and r.condition == LAYOUT
        ),
        None,
    )
    if support is None:
        record("D01.bios", "固件支持", "unknown", "请查该修订版的 CPU 支持表。")
    elif not support.supported:
        record("D01.bios", "固件支持", "fail", "支持表明确排除该组合，请换主板。", [support.source])
    elif layout.bios == "unknown":
        record(
            "D01.bios", "固件支持", "unknown", f"最低 {support.minimum}，请查当前 BIOS。", [support.source]
        )
    else:
        order = ("V1", "V2", "V3")
        ready = order.index(layout.bios) >= order.index(support.minimum)
        record(
            "D01.bios",
            "固件支持",
            "pass" if ready else "warning",
            f"当前 {layout.bios}，最低 {support.minimum}。"
            + ("" if ready else "更新前不满足要求，请查更新途径。"),
            [support.source],
        )
    compare(
        "D02.mount",
        "风冷扣具",
        "cpu.socket cooler.socket cooler.mount",
        lambda a, b, c: (a == b and c, f"{a} / {b}，" + ("随附扣具" if c else "不含扣具")),
        "选用随附对应扣具的散热器。",
    )
    gpu = parts["gpu"]
    if gpu:
        compare(
            "D03.output",
            "显示路径",
            "gpu.outputs",
            lambda out: (out == "HDMI", "显卡输出 " + out),
            "显示器与线材要求 HDMI。",
        )
        compare("D06.bus", "扩展接口", "gpu.bus board.bus", match, "查主板扩展槽。")
        if layout.radiator == "unknown":
            record("D07.length", "显卡长度", "unknown", "前置冷排条件未知，请查安装后的显卡净空。")
        elif layout.radiator == "measured":
            compare(
                "D07.length",
                "显卡长度",
                "gpu.length",
                lambda a: limit(a, layout.net_mm),
                "按当前布局净空换短卡。",
            )
        else:
            compare("D07.length", "显卡长度", "gpu.length case.limit", limit, "换短卡或更大机箱。")
        compare(
            "D09.plugs",
            "显卡供电头",
            "gpu.plugs psu.plugs",
            lambda a, b: (a <= b, f"需要 {a} 个，原配 {b} 个"),
            "换原配接口足够的电源。",
        )
    else:
        compare(
            "D03.output",
            "显示路径",
            "cpu.igpu board.outputs",
            lambda a, b: (a and b == "HDMI", ("带核显" if a else "没有核显") + "，主板输出 " + b),
            "请换带核显的处理器或加装独显。",
        )
        record("D07.length", "显卡长度", "not_applicable", "本次未安装独显。")
    compare(
        "D04.type",
        "内存代际",
        "cpu.memory board.memory ram.memory",
        lambda a, b, c: (a == b == c, f"处理器 {a}，主板 {b}，内存 {c}"),
        "三者须支持同一代内存。",
    )
    compare(
        "D04.slots",
        "内存容量与条数",
        "ram.count ram.capacity board.slots board.capacity",
        lambda n, v, t, m: (
            n * layout.ram_sets <= t and n * v * layout.ram_sets <= m,
            f"{layout.ram_sets} 套共 {n * layout.ram_sets} / {t} 槽，{n * v * layout.ram_sets:g} / {m:g} GB",
        ),
        "减少条数或容量。",
    )
    compare("D05.bus", "硬盘接口", "disk.bus board.disk", match, "查主板存储接口。")
    compare(
        "D08.height",
        "风冷安装高度",
        "cooler.height ram.height cooler.clearance case.height",
        lambda a, b, c, d: limit(a + max(0, b - c), d),
        "高度已计入内存导致的风扇抬升，换矮塔或大机箱。",
    )
    compare(
        "D09.load",
        "负载估算",
        "cpu.watts psu.watts" + (" gpu.watts" if gpu else ""),
        lambda a, b, c=0: (a + c + 70 <= b, f"处理器与显卡加其他 70 W，估计 {a + c + 70:g} / {b:g} W"),
        "估计已超额定输出，核对实际同时负载。",
    )
    compare("D10.length", "电源长度", "psu.length case.depth", limit, "更换短电源或大机箱。")
    compare("D11.form", "主板板型", "board.form case.form", match, "换支持此板型的机箱。")
    exercises(cat, selection, record, compare)
    price = pricing(cat, parts, selection.kits, layout)
    if not price["missing"] and layout.paid * 100 > price["fen"]:
        record("D14.paid", "已付款", "fail", "已付款超过本次采购总额，请核对采购范围。")
    diff = selection.budget * 100 - price["fen"]
    if price["missing"]:
        record("D14.budget", "预算", "unknown", "缺少有效报价：" + "、".join(price["missing"]))
    else:
        record(
            "D14.budget",
            "预算",
            "pass" if diff >= 0 else "fail",
            ("预算剩余" if diff >= 0 else "超出预算") + f" ¥{abs(diff) / 100:,.2f}",
        )
    return dict(
        checks=checks,
        price=price,
        date=cat.pack.as_of.isoformat(),
        digest=cat.digest,
        rules="teaching-3.2",
        quantities={k: (layout.ram_sets if k == "ram" else int(bool(v))) for k, v in parts.items()},
        additional=cat.items[layout.second].model if layout.second else None,
        models={k: cat.items[v].model if v else "使用核显" for k, v in parts.items()},
    )


def gpu_groups(cat):
    groups = {}
    for item in cat.items.values():
        if item.category != "gpu":
            continue
        chip = item.specs["chip"]
        key = chip.value if chip.status == "given" else "待查 · " + item.id
        group = groups.setdefault(key, dict(chip=key, status="unknown", items=[]))
        length = item.specs["length"]
        group["items"].append(
            dict(
                id=item.id,
                name=item.model,
                length=length.value if length.status == "given" and length.condition == LAYOUT else None,
            )
        )
    return list(groups.values())


def review(cat):
    expected = {
        "fit": {"D07.length": "fail", "D09.plugs": "fail", "D08.height": "fail"},
        "research": {"D07.length": "unknown", "D14.budget": "unknown"},
    }
    results = []
    for key, (name, _, budget, parts) in SCENARIOS.items():
        report = evaluate(cat, Selection(parts=parts, budget=budget, version=cat.pack.version))
        issues = {
            c["rule"]: c["status"] for c in report["checks"] if c["status"] not in ("pass", "not_applicable")
        }
        results.append(
            dict(
                name=name,
                expected=expected.get(key, {}),
                actual=issues,
                ok=issues == expected.get(key, {}),
                fen=report["price"]["fen"],
            )
        )
    return results


class Search(Selection):
    locked: list[str] = Field(default_factory=list, max_length=8)


def alternatives(cat, selection, limit=2048):
    """Small teaching exercises only. Keep the chosen display path and explicit locks."""
    original = evaluate(cat, selection)
    if set(selection.locked) - FIELDS.keys():
        raise ValueError("锁定项不在八类配件中")
    choices = {}
    for kind in FIELDS:
        selected = selection.parts[kind]
        if (
            kind in selection.locked
            or kind in selection.layout.reused
            or (selection.layout.included == "confirmed" and kind in ("cpu", "cooler"))
            or selected is None
        ):
            choices[kind] = [selected]
        else:
            choices[kind] = sorted(i.id for i in cat.items.values() if i.category == kind)
    total = prod(map(len, choices.values()))
    conflicts, unknown = Counter(), Counter()
    candidates = []
    for ids in islice(product(*choices.values()), limit):
        parts = dict(zip(choices, ids))
        result = evaluate(cat, selection.model_copy(update={"parts": parts}))
        checks = [c for c in result["checks"] if c["rule"] != "D14.budget"]
        failed = {c["title"] for c in checks if c["status"] == "fail"}
        if failed:
            conflicts.update(sorted(failed))
            continue
        pending = {c["title"] for c in checks if c["status"] in ("unknown", "warning")}
        if result["price"]["missing"]:
            pending.add("缺价")
        if pending:
            unknown.update(sorted(pending))
            continue
        changed = [k for k in parts if parts[k] != selection.parts[k]]
        candidates.append((result["price"]["fen"], len(changed), ids, changed))
    candidates.sort()
    minimum = candidates[0][0] if candidates else None
    budget = selection.budget * 100
    within = sum(c[0] <= budget for c in candidates)
    options = []
    for fen, _, ids, changed in candidates:
        if not changed or (within and fen > budget):
            continue
        parts = dict(zip(choices, ids))
        options.append(
            dict(
                parts=parts,
                fen=fen,
                changed=changed,
                delta=None if original["price"]["missing"] else fen - original["price"]["fen"],
            )
        )
        if len(options) == 3:
            break
    return dict(
        total=total,
        checked=min(total, limit),
        within=within,
        minimum=minimum,
        gap=None if minimum is None else max(0, minimum - budget),
        conflicts=conflicts,
        unknown=unknown,
        options=options,
        truncated=total > limit,
        limit=limit,
    )
