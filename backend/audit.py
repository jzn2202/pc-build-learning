"""Check baseline configurations before activating a new example catalog."""

from .catalog import FIELDS
from .lab import SCENARIOS, LAYOUT, Selection, evaluate, review
from .domain import Draft, diagnose

# Baseline, initial overrides, replacement, budget.
REPLACEMENTS = {
    "gpu": ("graphics", {"case": "small", "gpu": "max"}, "mini", 6000),
    "board": ("office", {"board": "m4"}, "m5", 3300),
    "ram": ("office", {"ram": "d4"}, "d5", 3300),
    "disk": ("office", {"disk": "s1"}, "s2", 3800),
    "psu": ("graphics", {"psu": "p4"}, "p6", 6000),
    "cooler": ("office", {"cooler": "tower"}, "air", 3300),
    "case": ("graphics", {"gpu": "max", "case": "small", "cooler": "tower"}, "large", 6500),
}


def check_capacity(category, selection, report, catalog):
    if category in ("disk", "ram"):
        specs = catalog.items[selection.parts[category]].specs
        keys = ["capacity", "count"] if category == "ram" else ["capacity"]
        target = 32 if category == "ram" else 1500
        if any(specs[k].status != "given" or specs[k].condition != LAYOUT for k in keys):
            status, reason = "unknown", "请核对容量规格。"
        else:
            size = specs["capacity"].value * (specs["count"].value if category == "ram" else 1)
            status = "pass" if size >= target else "fail"
            reason = f"已有 {size:g} GB，预设要求至少 {target} GB。"
        report["checks"].append(
            dict(
                rule="D13.capacity",
                title="容量目标",
                status=status,
                reason=reason,
                sources=[specs["capacity"].source],
            )
        )


def review_replacements(catalog):
    results = []
    expected = {
        "gpu": ["D07.length"],
        "board": ["D04.type"],
        "ram": ["D04.type", "D13.capacity"],
        "disk": ["D13.capacity"],
        "psu": ["D09.plugs"],
        "cooler": ["D08.height"],
        "case": ["D07.length", "D08.height"],
    }
    for key, (base, overrides, replacement, budget) in REPLACEMENTS.items():
        parts = {**SCENARIOS[base][3], **overrides}
        actual = []
        for item in (parts[key], replacement):
            selection = Selection(parts={**parts, key: item}, budget=budget, version=catalog.pack.version)
            report = evaluate(catalog, selection)
            check_capacity(key, selection, report, catalog)
            actual.append(
                {
                    c["rule"]: c["status"]
                    for c in report["checks"]
                    if c["status"] not in ("pass", "not_applicable")
                }
            )
        target = [{k: "fail" for k in expected[key]}, {}]
        results.append(
            dict(
                name=FIELDS[key]["name"] + " · 替换",
                category=key,
                actual=actual,
                expected=target,
                ok=actual == target,
            )
        )
    return results


def audit(catalog):
    """Check fixed CPU fixtures separately from scenarios following catalog revisions."""
    expected = [["fail", "not_applicable"], ["pass", "unknown"], ["pass", "pass"]]
    actual = [
        [c["status"] for c in diagnose(Draft(cpu=a, bios=b))["checks"]]
        for a, b in [("A", ""), ("B", ""), ("B", "V3")]
    ]
    rows = [dict(name="处理器 · 旧机升级", actual=actual, expected=expected, ok=actual == expected)]
    for name, check in [("整机预设", review), ("配件替换", review_replacements)]:
        try:
            rows.extend(check(catalog))
        except (KeyError, ValueError) as exc:
            rows.append(dict(name=name, actual="引用或条件错误：" + str(exc), ok=False))
    return rows
