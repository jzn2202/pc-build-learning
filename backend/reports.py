"""Comparison of saved reports never changes the input snapshot."""

from collections import Counter
import json
import secrets

from fastapi import HTTPException

from .catalog import canonical
from .lab import Selection, evaluate


def changes(old, new):
    before = {c["rule"]: c for c in old["checks"]}
    after = {c["rule"]: c for c in new["checks"]}
    diffs = []
    for key in sorted(before.keys() | after.keys()):
        a, b = before.get(key, {}), after.get(key, {})
        if a.get("status") == b.get("status") and a.get("reason") == b.get("reason"):
            continue
        diffs.append(
            dict(
                rule=key,
                title=(b or a)["title"],
                before=a.get("status"),
                after=b.get("status"),
                previous=a.get("reason"),
                reason=b.get("reason"),
            )
        )
    p, q = old["price"], new["price"]
    removed = Counter(x["id"] for x in p["lines"]) - Counter(x["id"] for x in q["lines"])
    return dict(
        checks=diffs,
        delta=None if q["missing"] or p["missing"] else q["fen"] - p["fen"],
        removed=list(removed.elements()),
        missing=q["missing"],
        bundles=[x["id"] for x in p["lines"] if x["id"] in removed and len(x["models"]) > 1],
    )


def store_snapshot(db, name, selection, cat, report, parent=None, diff=None, decisions=None):
    ids = [v for v in selection.parts.values() if v]
    if selection.layout.second:
        ids.append(selection.layout.second)
    snapshot = dict(
        selection=selection.model_dump(exclude={"name", "decision_refs"}),
        decisions=decisions or {},
        report=report,
        parent=parent,
        changes=diff,
        products=[cat.items[i].model_dump(mode="json") for i in ids],
        sources=[s.model_dump(mode="json") for s in cat.pack.sources],
    )
    key = secrets.token_hex(16)
    db.execute(
        "INSERT INTO lab_builds(id,name,snapshot) VALUES(?,?,?)", (key, name.strip(), canonical(snapshot))
    )
    return dict(id=key)


def snapshot_view(row):
    """Leave the database unchanged and omit obsolete grading metadata."""
    snapshot = json.loads(row["snapshot"])
    snapshot.pop("course", None)
    snapshot.pop("passed", None)
    snapshot["report"].pop("passed", None)
    for check in snapshot["report"]["checks"]:
        check.pop("lesson", None)
    return dict(id=row["id"], name=row["name"], created=row["created"], **snapshot)


def saved(db, key):
    row = db.execute("SELECT * FROM lab_builds WHERE id=?", (key,)).fetchone()
    if not row:
        raise HTTPException(404, "未找到该版本，请刷新方案列表。")
    return snapshot_view(row)


def reassess(cat, entry):
    selection = Selection(**{**entry["selection"], "version": cat.pack.version})
    report = evaluate(cat, selection)
    return selection, report, changes(entry["report"], report)
