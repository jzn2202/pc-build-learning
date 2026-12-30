"""Versioned, offline teaching data. Market data is deliberately out of scope."""
from datetime import date, datetime, timedelta, timezone
from hashlib import sha256
import csv
import json
from pathlib import Path
from typing import Annotated, Literal

from pydantic import BaseModel, ConfigDict, Field, StrictInt, StringConstraints, AwareDatetime

DATA = Path(__file__).resolve().parents[1] / "data"
FIELDS = json.loads((DATA / "fields.json").read_text("utf8"))
# Keep the versioned resource intact for existing backup manifests.
for category in FIELDS.values():
    for field in category["fields"].values():
        if field["label"] == "教学负载":
            field["label"] = "模拟负载"
Text = Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=160)]
Id = Annotated[str, StringConstraints(pattern=r"^[a-z][a-z0-9_-]{0,39}$")]
Positive = Annotated[StrictInt, Field(gt=0, le=100000000)]
CHINA = timezone(timedelta(hours=8))


class Row(BaseModel):
    model_config = ConfigDict(extra="forbid", allow_inf_nan=False, strict=True)


class Source(Row):
    id: Id
    url: Annotated[str, StringConstraints(pattern=r"^demo://[a-z0-9/-]+$", max_length=150)]
    location: Text
    upstream: Id
    revision: Text
    method: Text
    checked: date
    usage: Text
    changes: Text


class Spec(Row):
    raw: Text
    unit: str
    value: str | float | int | bool | None
    status: Literal["given", "missing", "estimate", "disputed"]
    source: Id
    checked: date
    condition: Text


class Item(Row):
    id: Id
    category: Id
    brand: Text
    model: Text
    part: Text
    revision: Text
    aliases: list[Text]
    specs: dict[Id, Spec]


class Support(Row):
    board: Id
    product: Id
    revision: Text
    product_revision: Text
    slot: Literal["CPU"]
    condition: Text
    supported: bool
    minimum: Literal["V1", "V2", "V3"] | None
    page: Text
    source: Id


class Quote(Row):
    id: Id
    items: dict[Id, Positive] = Field(min_length=1)
    unit: Literal["single", "bundle"]
    fen: Positive
    channel: Text
    condition: Text
    day: date
    expires: date | None
    eligible: bool
    exclusive: Literal["不叠加"]
    source: Id

    def valid(self, day):
        return (self.eligible and 0 <= (day - self.day).days <= 30
                and (self.expires is None or day <= self.expires))


class Group(Row):
    id: Id
    platform: Text
    software: Text
    driver: Text
    load: Text
    settings: Text
    metric: Text
    direction: Literal["higher", "lower"]
    unit: Text
    source: Id


class Result(Row):
    group: Id
    product: Id
    value: float = Field(gt=0)
    location: Text
    kind: Literal["simulated"]


class Package(Row):
    format: Literal[1]
    version: Positive
    scope: Literal["teaching"]
    generated: AwareDatetime
    as_of: date
    sources: list[Source]
    items: list[Item] = Field(min_length=1, max_length=500)
    support: list[Support]
    quotes: list[Quote]
    groups: list[Group]
    results: list[Result]


TABLES = ("sources", "items", "support", "quotes", "groups", "results")


def canonical(value):
    return json.dumps(value, sort_keys=True, ensure_ascii=False, separators=(",", ":"), allow_nan=False)


def seal(data):
    payload = {k: v for k, v in data.items() if k != "manifest"}
    return dict(payload, manifest=dict(counts={k: len(payload[k]) for k in TABLES},
                                       sha256=sha256(canonical(payload).encode()).hexdigest()))


def unique(pairs):
    result = {}
    for key, value in pairs:
        if key in result:
            raise ValueError(f"JSON 键重复：{key}")
        result[key] = value
    return result


class Catalog:
    def __init__(self, text):
        data = json.loads(text, object_pairs_hook=unique)
        if not isinstance(data, dict):
            raise ValueError("需要完整的 JSON 数据包")
        manifest = data.pop("manifest", None)
        p = self.pack = Package.model_validate_json(canonical(data))
        self.items = {r.id: r for r in p.items}
        self.validate()
        package = seal(data)
        if manifest != package["manifest"]:
            raise ValueError("清单数量或校验摘要不符，请重新生成数据包")
        self.digest = manifest["sha256"]
        self.text = canonical(package)

    def validate(self):
        p = self.pack
        errors = []

        def check(ok, msg):
            if not ok:
                errors.append(msg)

        check(p.as_of <= p.generated.astimezone(CHINA).date() <= datetime.now(CHINA).date(),
              "核价日或生成日期超前")
        for table in ("items", "sources", "quotes", "groups"):
            rows = getattr(p, table)
            check(len({r.id for r in rows}) == len(rows), table + " 有重复 ID")
        sources = {s.id: s for s in p.sources}
        for s in p.sources:
            check(s.checked <= p.as_of, s.id + " 核实日超过核价日")
        for r in [*p.support, *p.quotes, *p.groups]:
            check(r.source in sources, r.source + " 来源未登记")
        check(len({(s.upstream, s.revision, s.location) for s in p.sources}) == len(p.sources),
              "同源同版本同位置的资料重复登记")
        identities, names = set(), set()
        for item in p.items:
            key = item.id + " · "
            identity = (item.brand.casefold(), item.part.casefold(), item.revision.casefold())
            check(identity not in identities, key + "同品牌料号与版本重复")
            identities.add(identity)
            for name in [item.model, *item.aliases]:
                alias = (identity[0], item.category, name.casefold(), identity[2])
                check(alias not in names, key + "型号或别名重复")
                names.add(alias)
            fields = FIELDS.get(item.category, {}).get("fields", {})
            check(bool(fields), key + "未知品类")
            for name in fields.keys() - item.specs.keys():
                check(fields[name]["level"] != "core", key + name + " 缺核心字段，请写明缺失原因")
            for name, fact in item.specs.items():
                label = key + name
                if name not in fields:
                    errors.append(label + " 不在字段字典中")
                    continue
                field = fields[name]
                check(fact.source in sources and fact.checked <= sources[fact.source].checked,
                      label + " 来源或核实日期不符")
                check(fact.unit == field["unit"], label + " 单位应为 " + field["unit"])
                v = fact.value
                if fact.status == "missing":
                    check(v is None, label + " 缺失值应用 null")
                    continue
                valid = {"boolean": type(v) is bool, "text": isinstance(v, str) and bool(v.strip()),
                         "number": type(v) in (int, float) and 0 < v <= 10000000,
                         "positive": type(v) is int and 0 < v <= 10000,
                         "count": type(v) is int and 0 <= v <= 10000}
                check(valid[field["type"]], label + " 类型或取值范围不符")
                if isinstance(v, str):
                    check(len(v) <= 160, label + " 超出文本长度限制")
                if fact.status == "given" and isinstance(v, (int, float)) and type(v) is not bool:
                    try:
                        check(float(fact.raw) == v, label + " 预设原值和规范值不一致")
                    except ValueError:
                        errors.append(label + " 示例数值的原值应为纯数字，单位单列")
        seen = set()
        for r in p.support:
            board, cpu = self.items.get(r.board), self.items.get(r.product)
            check(board and cpu and board.category == "board" and cpu.category == "cpu"
                  and board.revision == r.revision and cpu.revision == r.product_revision
                  and (not r.supported or r.minimum), r.board + " 支持表引用、修订版或最低固件错误")
            key = (r.board, r.product, r.condition)
            check(key not in seen, r.board + " 支持条件冲突")
            seen.add(key)
        for q in p.quotes:
            check(q.items.keys() <= self.items.keys(), q.id + " 报价型号不存在")
            check((q.unit == "single") == (sum(q.items.values()) == 1), q.id + " 单品与套餐数量不符")
            check(q.day <= p.as_of and (q.expires is None or q.expires >= q.day)
                  and q.source in sources and q.day <= sources[q.source].checked, q.id + " 报价日期不符")
        groups = {g.id for g in p.groups}
        seen = set()
        for r in p.results:
            key = (r.group, r.product)
            check(r.product in self.items and r.group in groups and key not in seen,
                  r.product + " 测试组引用无效或结果重复")
            seen.add(key)
        if errors:
            raise ValueError("；".join(errors[:10]))


def current(db):
    row = db.execute("SELECT package FROM lab_imports ORDER BY version DESC LIMIT 1").fetchone()
    return Catalog(row[0] if row else (DATA / "teaching.json").read_text("utf8"))


def read_templates(folder):
    """Read normalized CSV files with foreign keys before sealing the full package."""
    def rows(table):
        with (folder / (table + ".csv")).open("r", encoding="utf-8-sig", newline="") as handle:
            reader = csv.DictReader(handle, strict=True)
            if not reader.fieldnames or len(set(reader.fieldnames)) != len(reader.fieldnames):
                raise ValueError(f"{table} 表头缺失或重复")
            for row in reader:
                if None in row or None in row.values():
                    raise ValueError(f"{table} 第 {reader.line_num} 行列数不符")
                for field in ("minimum", "expires"):
                    if row.get(field) == "":
                        row[field] = None
                for field in ("format", "version", "aliases", "supported", "items", "fen", "eligible", "value"):
                    if field in row:
                        try:
                            row[field] = json.loads(row[field], object_pairs_hook=unique)
                        except ValueError as error:
                            raise ValueError(f"{table} 第 {reader.line_num} 行 {field} 应为 JSON 值") from error
                yield row
    data, = rows("meta")
    for name in TABLES:
        data[name] = list(rows(name))
    index = {item["id"]: item for item in data["items"]}
    for item in data["items"]:
        item["specs"] = {}
    for row in rows("specs"):
        key, field = row.pop("item_id"), row.pop("field")
        if key not in index or field in index[key]["specs"]:
            raise ValueError(f"规格引用不存在或重复：{key}.{field}")
        index[key]["specs"][field] = row
    return data


if __name__ == "__main__":
    import argparse
    parser = argparse.ArgumentParser(description="校验并生成示例数据包")
    parser.add_argument("source", type=Path)
    parser.add_argument("output", type=Path)
    args = parser.parse_args()
    raw = (read_templates(args.source) if args.source.is_dir() else
           json.loads(args.source.read_text("utf-8-sig"), object_pairs_hook=unique))
    data = seal(raw)
    validated = Catalog(canonical(data))
    with args.output.open("x", encoding="utf8") as f:
        json.dump(data, f, ensure_ascii=False, indent=2)
    print(validated.digest)
