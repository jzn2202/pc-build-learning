"""Offline D01 teaching model. The fictional support table stays outside the market catalog."""
from typing import Literal
from pydantic import BaseModel, ConfigDict, Field, model_validator


class StudyPlan(BaseModel):
    """One independent needs sheet for the mixed-use introductory exercise."""

    model_config = ConfigDict(extra="forbid", strict=True)
    budget: int = Field(ge=1, le=9999999)
    peripherals: int = Field(ge=0, le=999999)
    monitor: Literal["1080p60", "1440p144", "unknown"]
    game: str = Field(max_length=80)
    machines: int | None = Field(ge=1, le=8)
    timing: Literal["together", "alternate", "unknown"]

    @model_validator(mode="after")
    def check_budget(self):
        if self.peripherals >= self.budget:
            raise ValueError("请为主机留出预算")
        return self

    def peak_gb(self):
        if self.machines is None or self.timing == "unknown":
            return None
        vm = 6 * self.machines
        return 8 + (10 + vm if self.timing == "together" else max(10, vm))


class Draft(BaseModel):
    cpu: Literal["", "A", "B"] = ""
    bios: Literal["", "V1", "V2", "V3"] = ""
    goal: str = Field(default="保留旧主板，兼顾日常办公和编译", max_length=160)
    budget: int = Field(default=2000, ge=0, le=9999999)
    reason: str = Field(default="", max_length=1500)


CPUS = {"A": {"socket": "S2", "price": 1280}, "B": {"socket": "S1", "price": 1580}}
SUPPORT = {"B": "V2"}
FIRMWARE = ["V1", "V2", "V3"]
REUSED = [
    "独显 G · 教学版", "主板 M · R1 / S1", "教学套装 · 16 GB × 2",
    "教学 SSD · 1 TB", "教学电源 · 650 W", "教学塔式风冷", "教学中塔机箱",
]


def diagnose(draft: Draft):
    cpu = CPUS.get(draft.cpu)
    socket_status, bios_status = "unknown", "unknown"
    socket_reason = "选择处理器后，比较处理器和主板的插槽。"
    bios_reason = "先核对处理器型号，再查主板支持表。"
    if cpu:
        if cpu["socket"] != "S1":
            socket_status = "fail"
            socket_reason = "处理器 A 使用 S2，主板 M R1 仅接受 S1。请选择 S1 处理器，升级 BIOS 无法改变插槽。"
            bios_status = "not_applicable"
            bios_reason = "插槽已经不匹配，此组合无需继续核对固件。"
        else:
            socket_status = "pass"
            socket_reason = "处理器 B 和主板 M R1 都使用 S1，插槽匹配。"
            minimum = SUPPORT[draft.cpu]
            if not draft.bios:
                bios_reason = f"支持表要求至少 {minimum}。请查看练习中的旧机记录，再填写当前 BIOS 版本。"
            elif FIRMWARE.index(draft.bios) < FIRMWARE.index(minimum):
                bios_status = "warning"
                bios_reason = f"当前 {draft.bios} 低于最低版本 {minimum}。更新前不满足要求，请先核实该版本的升级途径。"
            else:
                bios_status = "pass"
                bios_reason = f"当前 {draft.bios} 满足最低版本 {minimum}。本练习只验证插槽与固件。"
    return {
        "items": [f"处理器 {draft.cpu} · {cpu['socket']}" if cpu else "尚未选择", *REUSED],
        "checks": [
            {"rule": "D01.socket", "status": socket_status, "reason": socket_reason},
            {"rule": "D01.bios", "status": bios_status, "reason": bios_reason},
        ],
        "price": cpu["price"] if cpu else None,
        "passed": socket_status == bios_status == "pass",
    }
