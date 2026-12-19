"""Offline course registry and the fixed conditions of each hardware exercise."""
import json
from pathlib import Path

from markdown_it import MarkdownIt
from .lab import SCENARIOS, LAYOUT, Selection, evaluate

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


def assess(course, selection, report, catalog):
    if course not in COURSES or course == "cpu":
        raise ValueError("未知的整机课程实践")
    task = COURSES[course]["practice"]
    for kind, item in task["parts"].items():
        if kind != course and selection.parts[kind] != item:
            raise ValueError("请保留题目要求的其他配件。")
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
        report["checks"].append(dict(rule="D13.capacity", title="课程容量目标", status=status,
                                     reason=reason, sources=[specs["capacity"].source]))
    return all(c["status"] in ("not_applicable", "pass") for c in report["checks"])


def review_exercises(catalog):
    results = []
    for key, course in COURSES.items():
        if key == "cpu":
            continue
        task = course["practice"]
        actual = []
        for item in (task["parts"][key], task["required"]):
            selection = Selection(parts={**task["parts"], key:item}, budget=task["budget"],
                                  version=catalog.pack.version)
            actual.append(assess(key, selection, evaluate(catalog, selection), catalog))
        results.append(dict(name=course["name"] + " · 实践", actual=actual, ok=actual == [False, True]))
    return results
