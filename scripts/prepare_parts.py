"""Create a non-commercial OpenDB selection from the pinned upstream tarball. No network."""

import json
import re
import sys
import tarfile
from collections import Counter, defaultdict
from pathlib import Path

REV = "fdfbb3a9800bd2f234043aba35fdd7e20d5e453c"
ROOT = Path(__file__).resolve().parents[1] / "data"
CATS = dict(
    CPU="cpu",
    GPU="gpu",
    Motherboard="board",
    RAM="ram",
    Storage="disk",
    PSU="psu",
    CPUCooler="cooler",
    PCCase="case",
)
LIMIT = dict(cpu=55, gpu=62, board=52, ram=45, disk=40, psu=40, cooler=32, case=32)
PRIORITY = {
    "AMD Ryzen 5 7600",
    "AMD Ryzen 5 9600X",
    "AMD Ryzen 7 9700X",
    "AMD Ryzen 7 7800X3D",
    "AMD Ryzen 9 9950X",
    "AMD Ryzen 5 7500F",
    "90MB1BZ0-M0AAY0",
    "MZ-V9P2T0B/AM",
    "306-7ZP8A11-CE0",
    "NH-U12S redux",
}
SKIP = {"KF560C30BBEK2-32", "KF560C30BBEK2-64"}


def clean(s):
    return re.sub("[^a-z0-9]", "", s.lower())


def parse(kind, x):
    m = x["metadata"]
    name = m["name"].strip()
    part = next(
        (
            i["value"].strip()
            for i in x.get("identifiers", {}).get("identifiers", [])
            if i["type"] == "mpn" and i["value"]
        ),
        "",
    )
    if (
        not part
        or len(part) > 80
        or not m.get("manufacturer")
        or part in SKIP
        or re.search(
            "laptop|mobile |server|workstation|threadripper|xeon|epyc|SODIMM",
            name,
            re.I,
        )
    ):
        return
    s = {}
    if kind == "cpu":
        a = x["specifications"]
        if x["socket"] not in (
            "AM5",
            "AM4",
            "LGA1700",
            "LGA1851",
            "LGA 1700",
            "LGA 1851",
        ) or not re.search(
            r"Ryzen [3579] [579]\d{3}|Core (i[3579]-1[234]\d{3}|Ultra [579] 2\d\d)",
            name,
        ):
            return
        ig = a.get("integratedGraphics") or {}
        s = dict(
            socket=x["socket"].replace(" ", ""),
            core=x["cores"]["total"],
            threads=x["cores"]["threads"],
            tdp=a.get("tdp"),
            ppt=a.get("ppt"),
            igpu=ig.get("model"),
            arch=x.get("microarchitecture"),
            types=a.get("memory", {}).get("types"),
        )
    elif kind == "board":
        if x["socket"].replace(" ", "") not in (
            "AM4",
            "AM5",
            "LGA1700",
            "LGA1851",
        ) or not x.get("m2_slots"):
            return
        a = x["memory"]
        s = dict(
            socket=x["socket"].replace(" ", ""),
            form=x["form_factor"],
            chip=x["chipset"],
            ddr=a["ram_type"],
            slots=a["slots"],
            maxgb=a["max"],
            m2=len(x["m2_slots"]),
            nvme=any(
                "2280" in str(i.get("size")) and "PCIe" in str(i.get("interface"))
                for i in x["m2_slots"]
            ),
            eps=len(x.get("power_connectors", {}).get("cpu_power") or []),
        )
    elif kind == "gpu":
        if (
            not re.search(
                "RTX [345]0[56789]0|RX [679][0789][057]0|Arc B[56]", x["chipset"]
            )
            or not 100 < x["length"] < 500
            or not x["tdp"]
        ):
            return
        c = x.get("power_connectors") or {}
        s = dict(
            chip=x["chipset"].replace("GeForce ", ""),
            gb=x["memory"],
            length=x["length"],
            tdp=x["tdp"],
            slot=x.get("total_slot_width"),
            power=c,
        )
    elif kind == "ram":
        if (
            x["ram_type"] not in ("DDR4", "DDR5")
            or x["capacity"] not in (16, 32, 48, 64, 96)
            or x["modules"]["quantity"] != 2
            or "288" not in x["form_factor"]
            or x.get("registered") == "Registered"
        ):
            return
        s = dict(
            ddr=x["ram_type"],
            gb=x["capacity"],
            speed=x["speed"],
            modules=2,
            height=x.get("height"),
            cl=x.get("cas_latency"),
        )
    elif kind == "disk":
        if (
            not x.get("nvme")
            or "2280" not in x["form_factor"]
            or x["capacity"] < 900
            or not re.search(
                "Samsung|Western Digital|Kingston|Crucial|ADATA|Lexar|Kioxia|Seagate|Corsair|Teamgroup",
                name,
                re.I,
            )
        ):
            return
        s = dict(gb=x["capacity"], interface=x["interface"], form=x["form_factor"])
    elif kind == "psu":
        if (
            x["form_factor"] != "ATX"
            or not 550 <= x["wattage"] <= 1200
            or not 80 < x["length"] < 250
        ):
            return
        c = x["connectors"]
        s = dict(
            watts=x["wattage"],
            form="ATX",
            length=x["length"],
            eff=x.get("efficiency_rating"),
            eps=c.get("eps_8_pin"),
            pin8=c.get("pcie_6_plus_2_pin"),
            pin16=c.get("pcie_12vhpwr"),
        )
    elif kind == "cooler":
        if (
            x.get("water_cooled")
            or not 50 < x["height"] <= 180
            or "AM5" not in x["cpu_sockets"]
        ):
            return
        s = dict(
            height=x["height"], mount=[v.replace(" ", "") for v in x["cpu_sockets"]]
        )
    else:
        if (
            not 200 < x["max_video_card_length"] <= 520
            or not 90 < x["max_cpu_cooler_height"] < 220
            or not x["supported_motherboard_form_factors"]
        ):
            return
        s = dict(
            maxgpu=x["max_video_card_length"],
            maxair=x["max_cpu_cooler_height"],
            boards=x["supported_motherboard_form_factors"],
            slots=x.get("expansion_slots"),
        )
    vendor = (x.get("general_product_information") or {}).get("manufacturer_url") or ""
    row = dict(
        id="db-" + x["opendb_id"],
        kind=kind,
        name=name,
        part=part,
        brand=m["manufacturer"],
        spec={k: v for k, v in s.items() if v is not None},
    )
    if vendor.startswith("https://") and len(vendor) < 450:
        row["vendor"] = vendor
    return row


def build(groups):
    base = json.loads((ROOT / "market-v1.json").read_text("utf8"))
    used = {clean(x["part"]) for x in base["gpus"] + base["cases"]}
    names = set()
    out = []
    for src, kind in CATS.items():
        rows = []
        for path, x in groups[src]:
            try:
                r = parse(kind, x)
            except (KeyError, TypeError, AttributeError):
                continue
            if not r:
                continue
            assert path == f"open-db/{src}/{r['id'][3:]}.json"
            r["ref"] = path
            rows.append(r)
        buckets = defaultdict(list)
        for r in sorted(
            rows,
            key=lambda i: (
                i["part"] not in PRIORITY and i["name"] not in PRIORITY,
                not i.get("vendor"),
                i["id"],
            ),
        ):
            part = clean(r["part"])
            k = clean(r["name"])
            if not part or part in used or (kind not in ("ram", "disk") and k in names):
                continue
            used.add(part)
            names.add(k)
            key = (
                r["brand"],
                str(
                    r["spec"].get(
                        "chip", r["spec"].get("socket", r["spec"].get("ddr", ""))
                    )
                ),
            )
            if r["part"] in PRIORITY or r["name"] in PRIORITY:
                key = (r["part"], "priority")
            buckets[key].append(r)
        choices = sorted(
            [(idx, r) for v in buckets.values() for idx, r in enumerate(v)],
            key=lambda a: (
                a[1]["part"] not in PRIORITY and a[1]["name"] not in PRIORITY,
                a[0],
                not a[1].get("vendor"),
                a[1]["id"],
            ),
        )
        out.extend(r for _, r in choices[: LIMIT[kind]])
    print(Counter(i["kind"] for i in out))
    print(
        [
            (i["name"], i["part"])
            for i in out
            if i["name"] in PRIORITY or i["part"] in PRIORITY
        ]
    )
    assert Counter(i["kind"] for i in out) == Counter(LIMIT)
    data = dict(
        credit="BuildCores OpenDB and contributors",
        license="https://creativecommons.org/licenses/by-nc-sa/4.0/",
        source=f"https://github.com/buildcores/buildcores-open-db/blob/{REV}/",
        changes="Selected and normalized technical fields; excluded media, shop listings and prices.",
        items=out,
    )
    (ROOT / "open-parts.json").write_text(
        json.dumps(data, ensure_ascii=False, separators=(",", ":")).replace(
            '},{"id":"db-', '},\n{"id":"db-'
        )
        + "\n",
        encoding="utf8",
        newline="\n",
    )


if __name__ == "__main__":
    groups = defaultdict(list)
    with tarfile.open(sys.argv[1], "r|gz") as t:
        for f in t:
            parts = f.name.split("/")
            if (
                len(parts) == 4
                and parts[1] == "open-db"
                and parts[2] in CATS
                and f.name.endswith(".json")
            ):
                if not parts[0].endswith(REV):
                    raise ValueError("请使用指定提交的源文件")
                groups[parts[2]].append(
                    ("/".join(parts[1:]), json.load(t.extractfile(f)))
                )
    build(groups)
