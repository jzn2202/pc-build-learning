"""Source-labelled reference catalog. No network calls at runtime."""

import json
from .catalog import DATA
from .market import current_market

DB = json.loads((DATA / "open-parts.json").read_text("utf8"))
KINDS = dict(
    cpu="处理器",
    gpu="显卡",
    board="主板",
    ram="内存",
    disk="硬盘",
    psu="电源",
    cooler="散热器",
    case="机箱",
)
BOARD = "90MB1BZ0-M0AAY0"
SUPPORT = (
    "https://www.asus.com/us/supportonly/tuf%20gaming%20b650-plus%20wifi/helpdesk_cpu/"
)
BIOS = {
    "7600": "all",
    "9600X": "all",
    "9700X": "all",
    "7800X3D": "1409",
    "9950X": "all",
    "7500F": "all",
}
PRICE = {
    "9700X": [
        139900,
        "2026-12-31",
        "京东第三方 · 包装待核",
        "https://compare.fenxianglife.com/p/amd-ryzen-7-9700x-teyiuvwasz.html",
    ],
    "9600X": [
        105427,
        "2026-12-30",
        "天猫自营 · 包装待核",
        "https://compare.fenxianglife.com/p/amd-ryzen-5-9600x-i2nqho4agh.html",
    ],
    "MZ-V9P2T0B/AM": [
        196900,
        "2026-12-30",
        "京东第三方 · 地区及散热片待核",
        "https://compare.fenxianglife.com/p/samsung-990-pro-euljopopc2.html",
    ],
}
BENCH = [
    dict(
        label="Blender Benchmark 4.1.0 · CPU 分数",
        note="ComputerBase 同期 AMD 平台，默认功耗。9600X 与 9700X 为 DDR5-5600 CL32，其余为 DDR5-5200 CL30。仅在相同条件内比较。",
        url="https://www.computerbase.de/artikel/prozessoren/amd-ryzen-5-9600x-ryzen-7-9700x-test.89029/seite-3",
        groups=[
            ["65/88 W · 5600 CL32", {"9700X": 276.46, "9600X": 227.92}],
            ["65/88 W · 5200 CL30", {"7600": 200.24, "7500F": 196.70}],
        ],
    ),
    dict(
        label="2560 × 1440 · 光栅游戏平均帧率综合值",
        note="ComputerBase RTX 5060 Ti 16 GB 首测，按各游戏的原生或超分设置汇总。仅作核心与容量分组参考，不代表指定板卡或单款游戏实测。",
        url="https://www.computerbase.de/artikel/grafikkarten/nvidia-geforce-rtx-5060-ti-16-gb-test.92119/seite-2",
        groups=[
            [
                "同一评测平台 · AVG FPS",
                {
                    "RTX 5080 16GB": 105.4,
                    "RTX 5070 Ti 16GB": 94.1,
                    "RTX 5070 12GB": 74.8,
                    "RTX 5060 Ti 16GB": 55.0,
                },
            ]
        ],
    ),
]
PROOFS = {
    BOARD: (
        "https://www.asus.com.cn/motherboards-components/motherboards/tuf-gaming/tuf-gaming-b650-plus-wifi/techspec/",
        "AM5、ATX、DDR5 四槽、M.2_1～3、HDMI、DP",
    ),
    "306-7ZP8A11-CE0": (
        "https://www.msi.com/Power-Supply/MAG-A850GL-PCIE5/Specification",
        "850 W、140 mm、EPS ×2、16 针 ×1、6+2 针 ×4",
    ),
    "NH-U12S redux": (
        "https://www.noctua.at/en/products/nh-u12s-redux/specifications",
        "AM5 扣具、含风扇高 158 mm",
    ),
    "MZ-V9P2T0B/AM": (
        "https://www.samsung.com/ca/memory-storage/nvme-ssd/990-pro-2tb-nvme-pcie-gen-4-mz-v9p2t0b-am/",
        "北美料号 · 2 TB PCIe 4.0 NVMe",
    ),
}


def base():
    rows = {}
    for original in DB["items"]:
        r = original.copy()
        r["source"] = DB["source"] + r.pop("ref")
        r["note"] = "OpenDB 单源 · 需复核批次、地区和安装条件"
        if r["name"] == "AMD Ryzen 5 7600":
            r.update(
                part="100-100001015BOX",
                proof=[
                    "https://www.amd.com/en/products/processors/desktops/ryzen/7000-series/amd-ryzen-5-7600.html",
                    "盒装料号按 AMD 修正，原目录为 100-00001015BOX",
                ],
            )
        if r["part"] in PROOFS:
            r["proof"] = PROOFS[r["part"]]
        if r["kind"] == "cpu" and r["name"].split()[-1] in BIOS:
            r["tag"] = r["name"].split()[-1]
        if r.get("tag", r["part"]) in PRICE:
            r["reference"] = PRICE[r.get("tag", r["part"])]
        rows[r["id"]] = r
    for gb in (32, 64):
        key = f"kingston-{gb}"
        part = f"KF560C30BBEK2-{gb}"
        rows[key] = dict(
            id=key,
            part=part,
            brand="Kingston",
            kind="ram",
            name=f"Kingston FURY Beast {gb}GB DDR5-6000 CL30",
            spec=dict(ddr="DDR5", gb=gb, modules=2, speed=6000, cl=30, default=4800),
            source=f"https://www.kingston.com/datasheets/{part}.pdf",
            note="厂商表第 1 页 · 默认 4800，6000 为超频档",
        )
    return rows


BASE = base()


def inventory(db):
    m = current_market(db)
    rows = BASE.copy()
    for item in m.items.values():
        if item.id in rows:
            raise ValueError("实物包 ID 与目录冲突")
        gpu = hasattr(item, "chip")
        s = item.model_dump(
            include={
                "limits",
                "length",
                "width",
                "thickness",
                "slots",
                "chip",
                "gb",
                "watts",
                "pins",
            }
        )
        if gpu:
            s["slot"] = s.pop("slots")
            s["recommend"] = s.pop("watts")
        proof = None
        if item.id == "north":
            s.update(boards=["ATX", "Micro ATX", "Mini-ITX"], slots=7, maxair=170)
            proof = [
                "https://support.fractal-design.com/a/solutions/articles/4000189451?portalId=4000000494",
                "North · 单盘架电源限长 255 mm，双盘架 155 mm。塔高按无侧风扇架核对",
            ]
        if item.id in ("meshify-c", "meshify-2"):
            s.update(
                boards=["ATX", "Micro ATX", "Mini-ITX"],
                slots=7,
                maxair=170 if item.id == "meshify-c" else 169,
            )
        rows[item.id] = dict(
            id=item.id,
            kind="gpu" if gpu else "case",
            name=item.brand + " " + item.model,
            part=item.part,
            brand=item.brand,
            spec=s,
            source=str(item.source.url),
            proof=proof,
            note=f"实物 v{m.pack.version} · {item.source.checked} · {item.source.location} · {item.revision}",
        )
    return rows, m


def templates(rows):
    ids = {i.get("tag", i["part"]): i["id"] for i in rows.values()}
    common = dict(
        board=ids[BOARD],
        psu=ids["306-7ZP8A11-CE0"],
        disk=ids["MZ-V9P2T0B/AM"],
        cooler=ids["NH-U12S redux"],
        case="north",
    )
    return [
        dict(
            name=title,
            budget=money,
            need=mem,
            vram=vram,
            goal=goal,
            parts=dict(common, cpu=ids[cpu], gpu=gpu, ram=f"kingston-{mem}"),
        )
        for title, money, cpu, gpu, mem, vram, goal in [
            ("办公影音", 5000, "7600", None, 32, 0, "核实显示器接口、解码格式与屏数"),
            (
                "竞技网游",
                9000,
                "7800X3D",
                "dual-5060",
                32,
                8,
                "核对游戏版本、目标刷新率与低帧",
            ),
            (
                "3A 游戏",
                12000,
                "9700X",
                "prime-5070",
                32,
                12,
                "核对 1440p 画质、光追与超分设置",
            ),
            (
                "编程与虚拟机",
                8000,
                "9700X",
                None,
                64,
                0,
                "核对虚拟化支持、并发分配与镜像空间",
            ),
            (
                "本地 AI",
                13000,
                "9700X",
                "dual-5060ti",
                64,
                16,
                "核对模型精度、上下文、框架和驱动",
            ),
            (
                "剪辑与渲染",
                18000,
                "9950X",
                "tuf-5080",
                64,
                16,
                "核对渲染引擎、编码和持续散热能力",
            ),
            (
                "游戏与开发",
                11000,
                "9600X",
                "prime-5060ti",
                64,
                16,
                "核对游戏与开发环境同时运行的峰值",
            ),
        ]
    ]
