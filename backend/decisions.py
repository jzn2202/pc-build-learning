"""Course decisions for the local mixed-use case, separate from course scores."""

import json
from typing import Annotated

from fastapi import HTTPException
from pydantic import Field, StringConstraints

from .catalog import FIELDS, Id, Positive, Row, Text, current

Reason = Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=800)]


class Decision(Row):
    plan_revision: Positive
    version: Positive
    item: Id | None
    reason: Reason
    alternative: str = Field(default="", max_length=400)
    evidence: str = Field(default="", max_length=400)
    pending: str = Field(default="", max_length=400)


class DecisionEdit(Row):
    base_revision: int = Field(ge=0)
    decision: Decision


class SavedDecision(Decision):
    model: Text

    def validate_kind(self, kind):
        if kind not in FIELDS or (self.item is None and kind != "gpu"):
            raise ValueError("选件与课程不符")


def prepare(db, kind, data):
    plan = db.execute("SELECT revision FROM records WHERE kind='plan' AND key='foundations'").fetchone()
    cat = current(db)
    if not plan or plan[0] != data.plan_revision or cat.pack.version != data.version:
        raise HTTPException(409, "请先保存需求单。若需求或教学包已更新，请复制输入并刷新后核对。")
    product = cat.items.get(data.item)
    if data.item is not None and (not product or product.category != kind):
        raise ValueError("请选用本课的教学型号。")
    choice = SavedDecision(**data.model_dump(), model=product.model if product else "不装独显")
    choice.validate_kind(kind)
    return choice.model_dump()


def freeze(db, selection):
    refs = selection.decision_refs
    if not refs:
        return {}
    if not selection.layout.study_plan or selection.course or not refs.keys() <= FIELDS.keys():
        raise ValueError("只有需求单练习可附带选件理由。")
    plan = db.execute("SELECT value,revision FROM records WHERE kind='plan' AND key='foundations'").fetchone()
    if not plan or json.loads(plan[0]) != selection.layout.study_plan.model_dump():
        raise HTTPException(409, "需求单已变更，请刷新后核对。")
    result = {}
    for kind, revision in refs.items():
        row = db.execute(
            "SELECT value,revision FROM records WHERE kind='decision' AND key=?", (kind,)
        ).fetchone()
        if not row or row[1] != revision:
            raise HTTPException(409, "选件理由已更新，请刷新后核对。")
        choice = SavedDecision.model_validate_json(row[0])
        if choice.plan_revision != plan[1] or choice.version != selection.version:
            raise HTTPException(409, "需求或资料版本已变化，请重新确认选件。")
        if choice.item != selection.parts[kind]:
            raise ValueError("选择理由与当前配件不符。")
        result[kind] = dict(revision=revision, **choice.model_dump())
    return result
