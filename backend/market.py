"""Real products only. Dimensions apply to the documented case layout."""

from datetime import date, datetime
from hashlib import sha256
import json
from typing import Annotated, Literal

from pydantic import Field, HttpUrl, field_validator

from .catalog import CHINA, DATA, Id, Positive, Row, Text, canonical, unique

Distance = Annotated[float, Field(gt=0, le=1500, multiple_of=0.1)]
Layout = Literal["fan", "bare", "radiator360"]
LAYOUTS = {"fan": "前置风扇", "bare": "无前置风扇", "radiator360": "前置 360 mm 冷排"}


def today():
    return datetime.now(CHINA).date()


class Evidence(Row):
    url: HttpUrl
    location: Text
    checked: date

    @field_validator("url")
    @classmethod
    def check_url(cls, url):
        if url.scheme != "https" or url.username or url.password:
            raise ValueError("请提供不含登录信息的 HTTPS 来源")
        return url


class Product(Row):
    id: Id
    brand: Text
    model: Text
    part: Text
    revision: Text
    source: Evidence

    def identity(self):
        return (
            type(self),
            self.brand.casefold(),
            self.part.casefold(),
            self.revision.casefold(),
        )


class GPU(Product):
    chip: Text
    gb: Annotated[int, Field(gt=0, le=512)]
    length: Distance
    width: Distance
    thickness: Distance
    slots: Annotated[float, Field(gt=0, le=10)]
    watts: Annotated[int, Field(gt=0, le=5000)]
    pins: Literal[6, 8, 16]


class Case(Product):
    limits: dict[Layout, Distance] = Field(min_length=1)


class Quote(Row):
    product: Id
    shop: Text
    fen: Positive
    day: date
    expires: date | None
    source: Evidence

    def key(self):
        return self.product, self.shop.casefold(), self.day


class Package(Row):
    format: Literal[1]
    scope: Literal["market"]
    version: Positive
    gpus: list[GPU] = Field(min_length=1, max_length=500)
    cases: list[Case] = Field(min_length=1, max_length=500)
    quotes: list[Quote] = Field(max_length=3000)


class Market:
    def __init__(self, text):
        raw = json.loads(text, object_pairs_hook=unique)
        if (
            not isinstance(raw, dict)
            or raw.get("scope") != "market"
            or type(raw.get("format")) is not int
        ):
            raise ValueError("请使用独立的实物资料包，不能使用示例包或方案。")
        p = self.pack = Package.model_validate_json(canonical(raw))
        products = p.gpus + p.cases
        self.items = {i.id: i for i in products}
        if len(products) > 500 or len(self.items) != len(products):
            raise ValueError("产品 ID 重复或超过 500 个型号")
        if len({i.identity() for i in products}) != len(products):
            raise ValueError("同品牌、料号与修订的产品不能重复入库")
        if any(i.source.checked > today() for i in products + p.quotes):
            raise ValueError("来源核对日不能晚于今天")
        self.quotes = {q.key(): q for q in p.quotes}
        if len(self.quotes) != len(p.quotes):
            raise ValueError("同一型号和店铺每天只能记录一次报价")
        from .parts import BASE

        self.skus = {k: v["part"] for k, v in BASE.items()} | {
            k: v.part for k, v in self.items.items()
        }
        for q in p.quotes:
            if (
                q.product not in self.skus
                or q.day > q.source.checked
                or (q.expires and q.expires < q.day)
            ):
                raise ValueError("报价引用的产品或日期无效")
        self.text = canonical(p.model_dump(mode="json"))
        self.digest = sha256(self.text.encode()).hexdigest()

    def pricing(self, day):
        # Select the newest record per seller before applying expiry.
        latest = {}
        for q in sorted(self.pack.quotes, key=lambda q: q.day):
            if q.day <= day:
                latest[q.key()[:2]] = q
        return [
            q.key()
            for q in latest.values()
            if (day - q.day).days <= 30 and (not q.expires or day <= q.expires)
        ]

    def view(self):
        day = today()
        valid = set(self.pricing(day))
        return dict(
            version=self.pack.version,
            date=day,
            layouts=LAYOUTS,
            gpus=self.pack.gpus,
            cases=self.pack.cases,
            quotes=[
                dict(**q.model_dump(mode="json"), active=q.key() in valid)
                for q in self.pack.quotes
            ],
            digest=self.digest,
            bundled=self.digest == bundled().digest,
        )

    def fit_changes(self, old):
        """Count status changes for existing pairs. Bound the preview size."""
        count = 0
        examples = []
        status = {True: "长度满足", False: "超长", None: "待核实"}
        for case in old.pack.cases:
            limits = self.items[case.id].limits
            for gpu in old.pack.gpus:
                length = self.items[gpu.id].length
                if length == gpu.length and limits == case.limits:
                    continue
                for key, label in LAYOUTS.items():
                    before = (
                        None
                        if key not in case.limits
                        else case.limits[key] >= gpu.length
                    )
                    after = None if key not in limits else limits[key] >= length
                    if before == after:
                        continue
                    count += 1
                    if len(examples) < 40:
                        examples.append(
                            f"{case.part} · {label} · {gpu.part} · {status[before]} → {status[after]}"
                        )
        return dict(count=count, examples=examples)

    def changes(self, old):
        if self.pack.version <= old.pack.version:
            raise ValueError("实物资料版本必须高于当前版本，请先导出最新资料。")
        if old.items.keys() - self.items.keys():
            raise ValueError("完整包必须保留已有产品")
        if any(self.quotes.get(k) != q for k, q in old.quotes.items()):
            raise ValueError("历史报价不可移除或改写，请追加其他日期的记录。")
        changes = []
        for key, item in self.items.items():
            prev = old.items.get(key)
            if not prev:
                changes.append(
                    f"新增 · {item.brand} {item.part} · {item.source.url} · {item.source.checked}"
                )
                continue
            if prev.identity() != item.identity():
                raise ValueError(f"{key} 的产品身份变化，请使用新的 ID")
            if item.source.checked < prev.source.checked:
                raise ValueError(f"{key} 的来源核对日倒退")
            before = prev.model_dump(mode="json")
            for field, value in item.model_dump(mode="json").items():
                if before[field] != value:
                    changes.append(f"{item.part} · {field} · {before[field]} → {value}")
        for k, q in self.quotes.items():
            if k not in old.quotes:
                changes.append(
                    f"{self.skus[q.product]} · {q.shop} · {q.day} · ¥{q.fen / 100:.2f} · {q.source.url} · {q.source.location} · 截止 {q.expires or '未指定'}"
                )
        if not changes:
            raise ValueError("只有版本或顺序变化，无需导入。")
        return changes


def bundled():
    return Market((DATA / "market-v1.json").read_text("utf8"))


def current_market(db):
    row = db.execute(
        "SELECT package FROM market_imports ORDER BY version DESC LIMIT 1"
    ).fetchone()
    return Market(row[0]) if row else bundled()


def check_history(db):
    prev = bundled()
    for version, digest, text in db.execute(
        "SELECT version,digest,package FROM market_imports ORDER BY version"
    ):
        candidate = Market(text)
        if version != candidate.pack.version or digest != candidate.digest:
            raise ValueError("实物资料校验失败")
        candidate.changes(prev)
        prev = candidate
