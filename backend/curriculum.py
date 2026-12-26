"""Offline course registry and the fixed conditions of each hardware exercise."""

import json
from pathlib import Path

from markdown_it import MarkdownIt
from .lab import SCENARIOS, LAYOUT, Selection, evaluate, review
from .layout import Layout
from .domain import Draft, diagnose

CONTENT = Path(__file__).resolve().parents[1] / "courses"


def load_courses():
    md = MarkdownIt("commonmark", {"html": False}).enable("table")
    courses = json.loads((CONTENT / "index.json").read_text("utf8"))
    for key, course in courses.items():
        parts = (CONTENT / f"{key}.md").read_text("utf8").split("\n## ")
        sections = course["sections"]
        if len({s["id"] for s in sections}) != len(sections):
            raise ValueError(f"{key} 章节 ID 重复")
        for section, part in zip(sections, parts, strict=True):
            title, _, body = part.removeprefix("## ").partition("\n")
            section.update(title=title.strip(), html=md.render(body))
        if key == "cpu":
            questions = json.loads((CONTENT / "quiz.json").read_text("utf8"))
        else:
            questions = [s.pop("quiz") for s in sections]
            task = course["practice"]
            task["parts"] = dict(SCENARIOS[task["base"]][3], **task.pop("change"))
        if sorted(q["section"] for q in questions) != list(range(len(sections))):
            raise ValueError(f"{key} 题目与章节映射不完整")
        for q in questions:
            if q["answer"] not in range(len(q["options"])):
                raise ValueError(f"{key} 题目选项无效")
            q["id"] = sections[q["section"]]["id"]
        course.update(id=key, questions=questions)
    return courses


COURSES = load_courses()


def load_topics():
    topics = {}
    for topic in json.loads((CONTENT / "topics.json").read_text("utf8")):
        key = topic["key"]
        course = COURSES.get(topic["course"])
        if key in topics or not course or topic["section"] not in range(len(course["sections"])):
            raise ValueError(f"{key} 专题重复或关联章节无效")
        if not topic["steps"] or len(topic["options"]) < 2 or topic["answer"] not in range(len(topic["options"])):
            raise ValueError(f"{key} 专题内容或答案无效")
        for title, text in topic["steps"] + topic["options"]:
            if not title.strip() or not text.strip():
                raise ValueError(f"{key} 缺少正文或选项解析")
        topics[key] = topic
    return topics


TOPICS = load_topics()


def assess(course, selection, report, catalog):
    if course not in COURSES or course == "cpu":
        raise ValueError("未知的整机课程实践")
    task = COURSES[course]["practice"]
    for kind, item in task["parts"].items():
        if kind != course and selection.parts[kind] != item:
            raise ValueError("请保留题目要求的其他配件。")
    if selection.layout != Layout() or not selection.kits:
        raise ValueError("课程练习不能改变题设布局和购买条件。")
    if selection.budget != task["budget"]:
        raise ValueError("课程题面的预算不可改变。")
    if course == "gpu" and not selection.parts["gpu"]:
        raise ValueError("显卡课需要保留独显方案。")
    if course in ("disk", "ram"):
        specs = catalog.items[selection.parts[course]].specs
        keys = ["capacity", "count"] if course == "ram" else ["capacity"]
        target = 32 if course == "ram" else 1500
        if any(specs[k].status != "given" or specs[k].condition != LAYOUT for k in keys):
            status, reason = "unknown", "请核对容量规格。"
        else:
            size = specs["capacity"].value * (specs["count"].value if course == "ram" else 1)
            status = "pass" if size >= target else "fail"
            reason = f"已有 {size:g} GB，课程要求至少 {target} GB。"
        report["checks"].append(
            dict(
                rule="D13.capacity",
                title="课程容量目标",
                status=status,
                reason=reason,
                sources=[specs["capacity"].source],
            )
        )
    return all(c["status"] in ("not_applicable", "pass") for c in report["checks"])


def review_exercises(catalog):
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
    for key, course in COURSES.items():
        if key == "cpu":
            continue
        task = course["practice"]
        actual = []
        for item in (task["parts"][key], task["required"]):
            selection = Selection(
                parts={**task["parts"], key: item}, budget=task["budget"], version=catalog.pack.version
            )
            report = evaluate(catalog, selection)
            assess(key, selection, report, catalog)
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
                name=course["name"] + " · 实践",
                course=key,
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
    for name, check in [("整机示范", review), ("分课实践", review_exercises)]:
        try:
            rows.extend(check(catalog))
        except (KeyError, ValueError) as exc:
            rows.append(dict(name=name, actual="引用或条件错误：" + str(exc), ok=False))
    return rows
