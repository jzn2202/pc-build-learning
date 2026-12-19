"""Supplementary constraints of the fictional R1 exercise, never market specifications."""

from typing import Literal
from pydantic import BaseModel, ConfigDict, Field, model_validator

from .catalog import Id
from .domain import StudyPlan


class Layout(BaseModel):
    model_config = ConfigDict(extra="forbid", strict=True)
    study_plan: StudyPlan | None = None
    bios: Literal["V1", "V2", "V3", "unknown"] = "V3"
    included: Literal["separate", "unknown", "confirmed"] = "separate"
    ram_sets: int = Field(default=1, ge=1, le=4)
    target_speed: int = Field(default=0, ge=0, le=10000)
    second: Id | None = None
    sata: Literal["none", "SATA1", "SATA2", "both"] = "none"
    sharing: Literal["known", "unknown"] = "known"
    expansion: Literal["none", "slot2", "slot4"] = "none"
    rack: bool = True
    front: Literal["none", "usb", "required"] = "none"
    fans: int = Field(default=1, ge=0, le=8)
    radiator: Literal["none", "unknown", "measured"] = "none"
    net_mm: int = Field(default=0, ge=0, le=1000)
    monitor: Literal["1080p60", "1440p144", "unknown"] = "1080p60"
    workload: Literal["general", "office", "gaming", "render", "inference", "vm"] = "general"
    sessions: int = Field(default=1, ge=1, le=8)
    software: Literal["verified", "unknown", "disputed"] = "verified"
    quiet: bool = False
    reused: dict[str, Id] = Field(default_factory=dict, max_length=8)
    peripherals: int = Field(default=0, ge=0, le=999999)
    shipping: int = Field(default=0, ge=0, le=999999)
    paid: int = Field(default=0, ge=0, le=999999)
    sold: int = Field(default=0, ge=0, le=999999)

    @model_validator(mode="after")
    def clearance(self):
        if self.radiator == "measured" and not self.net_mm:
            raise ValueError("请填写实际布局下的显卡净空")
        return self


MANUAL = "教学手册 R1"
ANCHORS = dict(
    D01="board/1",
    D02="cooler/1",
    D03="gpu/0",
    D04="ram/1",
    D05="disk/2",
    D06="board/2",
    D07="case/1",
    D08="cooler/2",
    D09="psu/2",
    D10="case/2",
    D11="board/3",
    D12="gpu/2",
    D13="ram/0",
    D14="case/3",
)


def exercises(cat, selection, record, compare):
    p, layout = selection.parts, selection.layout
    board, case, gpu = p["board"], p["case"], p["gpu"]
    board_known = board in ("m4", "m5") and cat.items[board].revision == "R1"
    case_known = case in ("small", "large") and cat.items[case].revision == "R1"

    def check(code, label, result, reason, evidence=MANUAL):
        status = "unknown" if result is None else ("pass" if result else "fail")
        record(code, label, status, reason, [evidence])

    def value(kind, field):
        spec = cat.items[p[kind]].specs.get(field)
        return spec.value if spec and spec.status == "given" and spec.condition == "标准风冷布局" else None

    if layout.included == "unknown":
        check("D02.included", "随附散热器", None, "请核实处理器包装清单，散热器未确认随附前仍按单买核价。")
    elif layout.included == "confirmed":
        check(
            "D02.included", "随附散热器", True, "题面确认当前处理器随附已选散热器，单独检查扣具和安装高度。"
        )
    display = layout.monitor
    if display == "unknown":
        check("D03.link", "显示链路", None, "显示器或线材资料缺失，请确认目标模式与整条连接路径。")
    else:
        check(
            "D03.link",
            "显示链路",
            display == "1080p60",
            f"目标 {display}，题面单屏 HDMI 线材只支持 1080p60。更高目标需要更换并复查链路。",
        )

    compare(
        "D04.form",
        "内存模组",
        "ram.form",
        lambda f: (f == "UDIMM", f"当前 {f}，题设台式槽为 UDIMM"),
        "查主板内存章节。",
    )
    if layout.target_speed:
        compare(
            "D04.speed",
            "目标速率",
            "ram.speed",
            lambda s: (s >= layout.target_speed, f"目标 {layout.target_speed} MT/s，套装标称 {s:g} MT/s"),
            "降低目标或换套装。",
        )
        check("D04.profile", "速率验证", None, "标称值不代表已验证的实际插法，请核对控制器和内存支持表。")

    disks = [("A", p["disk"])] + ([("B", layout.second)] if layout.second else [])
    for slot, item_id in disks:
        item = cat.items.get(item_id)
        if not item or item.category != "disk":
            raise ValueError("第二块盘的型号不存在或品类错误")
        facts = [item.specs.get(k) for k in ("bus", "protocol", "length")]
        if not board_known or any(
            not v or v.status != "given" or v.condition != "标准风冷布局" for v in facts
        ):
            check(
                "D05." + slot, "M.2 " + slot + " 槽", None, "缺少槽位或硬盘的明确资料，请核对手册安装章节。"
            )
        else:
            bus, protocol, length = (f.value for f in facts)
            check(
                "D05." + slot,
                "M.2 " + slot + " 槽",
                bus == "M.2" and protocol == "NVMe" and length == 80,
                f"{item.model} · {bus} {protocol} {length:g} mm，题面固定位置支持 80 mm M.2 NVMe。",
            )
    if layout.second:
        if not board_known or layout.sharing == "unknown":
            check(
                "D05.shared",
                "存储共享",
                None,
                "B 槽使用中，互斥表缺失。查主板存储章节，确认哪一个 SATA 口停用。",
            )
        elif layout.sata in ("SATA2", "both"):
            suggestion = (
                "SATA 1 已被占用，请另找位置或移除 B 槽设备。"
                if layout.sata == "both"
                else "SATA 1 空闲且适配，可把旧盘改接 SATA 1。"
            )
            check("D05.shared", "存储共享", False, "B 槽装盘后 SATA 2 停用，旧盘失去连接。" + suggestion)
        else:
            check("D05.shared", "存储共享", True, "B 槽占用使 SATA 2 停用，未影响现有设备。")
    if gpu:
        compare(
            "D06.physical",
            "显卡占槽",
            "gpu.slots gpu.height",
            lambda n, h: (n <= 4 and h <= 80, f"显卡占 {n} 槽、厚 {h:g} mm，题设上限 4 槽、80 mm"),
            "换较薄的板卡，复查相邻插槽。",
        )
        compare(
            "D07.side",
            "侧板与走线",
            "gpu.width",
            lambda w: (w + 20 <= 155, f"卡宽 {w:g} mm + 题面接头预留 20 mm，可用 155 mm"),
            "查侧板方向净空与线材弯折要求。",
        )
    if layout.expansion != "none":
        slot = 2 if layout.expansion == "slot2" else 4
        n = value("gpu", "slots") if gpu else 0
        if n is None or not board_known:
            check("D06.card", "扩展卡位置", None, "缺少显卡占槽或主板布局，请查板卡尺寸图和扩展槽编号。")
        else:
            check(
                "D06.card",
                "扩展卡位置",
                slot > n,
                f"扩展卡在第 {slot} 位，显卡占用前 {n} 位。"
                + (
                    "卡位可用。"
                    if slot > n
                    else "第 4 位空闲，可移至该处。"
                    if n < 4
                    else "没有空位，请换较薄的板卡。"
                ),
            )
    compare(
        "D09.main",
        "主板供电",
        "board.power psu.power",
        lambda a, b: (a == b, f"主板需要 {a}，原配线材为 {b}"),
        "核对原配接口类型与数量。",
    )
    compare(
        "D10.form",
        "电源外形",
        "case.psu psu.form",
        lambda a, b: (a == b, f"机箱支持 {a}，电源为 {b}"),
        "查电源仓规格。",
    )
    if layout.sata != "none":
        count = 2 if layout.sata == "both" else 1
        capacity = value("case", "drives") if layout.rack else 0
        check(
            "D10.bays",
            "旧盘安装位",
            None if capacity is None else count <= capacity,
            f"旧盘 {count} 块，保留盘位 {capacity if capacity is not None else '待查'}。检查盘架安装位置。",
        )
    if layout.front != "none":
        if not board_known:
            check("D11.header", "前置接针", None, "请查前置 USB-C 接针位置。")
        elif board == "m4":
            check("D11.header", "前置接针", True, "题面 M4 R1 提供一个 USB-C 接针。")
        else:
            record(
                "D11.header",
                "前置接针",
                "fail" if layout.front == "required" else "warning",
                "题面 M5 R1 无 USB-C 前置接针，此功能不可用。换板时注意内存代际。",
                [MANUAL],
            )
    if not case_known or not board_known:
        check("D11.fans", "风扇与接针", None, "缺少机箱布局或主板接针图。")
    else:
        available = min(3 if case == "small" else 4, 3 if board == "m5" else 2)
        check(
            "D11.fans",
            "风扇与接针",
            layout.fans <= available,
            f"需 {layout.fans} 个风扇位，位置与直接接针合计最多支持 {available} 个。超出时另查控制器。",
        )
    if layout.radiator != "none":
        compare(
            "D08.front",
            "前置冷排位",
            "case.radiator",
            lambda r: (r in ("前置 240", "前置 360"), f"题面附加组件占前置 240 位，机箱标注 {r}"),
            "请核对安装孔位。",
        )
    application(cat, selection, check, record, value)


def application(cat, selection, check, record, value):
    layout, p = selection.layout, selection.parts
    w = layout.workload
    if w == "general":
        record("D12.task", "用途表现", "not_applicable", "仅检查安装与费用，尚未设定应用目标。")
    elif w == "office":
        record(
            "D12.task", "办公显示目标", "not_applicable", "本题只要求单屏输出，见 D03。未指定应用速度目标。"
        )
    elif w == "gaming":
        check(
            "D12.task", "游戏帧率", None, "缺少同游戏版本、画质、场景及分辨率的可比实测，请查平均帧率和低帧。"
        )
    elif w == "render":
        group = next((g for g in cat.pack.groups if g.id == "render" and g.direction == "higher"), None)
        result = next((r for r in cat.pack.results if r.group == "render" and r.product == p["cpu"]), None)
        if (
            not group
            or (group.platform, group.software, group.driver, group.settings, group.load, group.unit)
            != ("M5 · 32 GB", "模拟器 1.0", "1.0", "默认", "渲染", "分")
            or not result
            or p["board"] != "m5"
            or p["ram"] != "d5"
            or layout.ram_sets != 1
        ):
            check("D12.task", "渲染练习", None, "缺少相同平台的教学对照，不能跨组估分。")
        else:
            check(
                "D12.task",
                "渲染练习",
                result.value >= 150,
                f"{group.platform} · {group.software} · {result.value:g} 分，目标 150 分。仅为模拟分数。",
                group.source,
            )
    else:
        check("D12.task", "工作负载", True, "仅按下列模拟资源需求筛选，未提供运行速度或吞吐量保证。")
    if layout.study_plan or w in ("vm", "inference"):
        capacity, count = value("ram", "capacity"), value("ram", "count")
        have = capacity * count * layout.ram_sets if capacity and count else None
    if layout.study_plan:
        need = layout.study_plan.peak_gb()
        if need is None:
            check("D13.plan", "需求单内存峰值", None, "请回到需求单确认虚拟机数量和运行方式。")
        elif have is None:
            check("D13.plan", "需求单内存峰值", None, "请核实每条内存的容量和套装条数。")
        else:
            method = "同时" if layout.study_plan.timing == "together" else "轮流"
            check(
                "D13.plan",
                "需求单内存峰值",
                have >= need,
                f"游戏与 {layout.study_plan.machines} 台虚拟机{method}运行，估算需 {need} GB，已选 {have:g} GB。"
                + ("未计额外余量。" if have >= need else "可增加容量或调整并发需求。"),
            )
    if w in ("vm", "inference"):
        need = 8 + layout.sessions * (6 if w == "vm" else 4)
        check(
            "D13.memory",
            "并发内存",
            None if have is None else have >= need,
            f"系统 8 GB 加 {layout.sessions} 个任务，合计需 {need} GB，已选 {have or '待查'} GB。可降低并发。",
        )
        if w == "inference":
            vram = value("gpu", "vram") if p["gpu"] else 0
            needed = 4 + layout.sessions * 2
            check(
                "D13.vram",
                "推理显存",
                None if vram is None else vram >= needed,
                f"练习要求独显，权重 4 GB + 每路 2 GB，需 {needed} GB，当前 {vram if vram is not None else '待查'} GB。",
            )
        env = {
            "verified": "题设已确认系统、驱动和应用版本支持。",
            "unknown": "缺少当前版本的支持清单。",
            "disputed": "两份同版本支持资料相互矛盾，请向软件发布方复核。",
        }
        check(
            "D13.software",
            "软件与虚拟化条件",
            True if layout.software == "verified" else None,
            env[layout.software] + "仅对本练习环境有效。",
        )
    if layout.quiet:
        check("D14.noise", "静音目标", None, "缺少同室温、负载及测距下的温度和噪声实测，不能确认静音达标。")
