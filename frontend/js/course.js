import { topicLink } from './topics.js'
import {
  $,
  course,
  coursePath,
  lessonPath,
  practicePath,
  minePath,
  quizPath,
  art,
  lastCourse,
  state,
  icon,
  esc,
  link,
  row,
  when,
  attempts,
  builds,
  progress,
  empty,
} from './shared.js'

export function reading(i, id = state.current) {
  const p = progress(id)
  const entry = p.readings?.[course(id).sections[i].id]
  if (entry) return entry
  if (
    !p.readings &&
    course(id).records.progress &&
    (p.completed || p.section === i)
  )
    return { completed: p.completed, offset: p.section === i ? p.offset : 0 }
}
export const questionFor = (i, id = state.current) =>
  course(id).questions.findIndex((q) => q.section === i)
export const latest = (q, id = state.current) =>
  attempts(id).find((a) => a.question === q)
export const sectionKey = (i) => 'note-' + course().sections[i].id

export function tasks(id = state.current) {
  const result = [],
    c = course(id)
  c.sections.forEach((s, i) => {
    const q = questionFor(i, id),
      done = !!reading(i, id)?.completed
    result.push({
      label: s.title,
      url: lessonPath(i, id),
      done,
      icon: 'book-open',
      status: done ? '已完成' : reading(i, id) ? '学习中' : '未开始',
    })
    const a = latest(q, id)
    result.push({
      label: '随堂测验 · ' + s.title,
      url: lessonPath(i, id) + '/check',
      done: !!a,
      review: a?.correct === false,
      icon: 'clipboard-check',
      status: !a ? '未作答' : a.correct ? '已答对' : '已答 · 待复习',
    })
  })
  const done = id === 'cpu' ? builds().some((b) => b.report.passed) : c.passed
  result.push({
    label: c.practice.label,
    url: practicePath(id),
    icon: 'wrench',
    done,
    status: done ? '已完成' : '待实践',
  })
  return result
}
const count = (list) => list.filter((t) => t.done).length
export function summary(id = state.current) {
  const list = tasks(id),
    completed = count(list)
  return {
    done: completed,
    total: list.length,
    percent: Math.round((completed / list.length) * 100),
    right: course(id).questions.filter((_, i) => latest(i, id)?.correct).length,
    next: list.find((t) => !t.done),
  }
}

function card(c) {
  const { done, total, percent } = summary(c.id)
  const mode =
    done === total ? 'finished' : done || c.records.progress ? 'started' : 'new'
  const tag = { finished: '已完成', started: '学习中', new: '未开始' }[mode]
  return `<a class="panel subject" data-mode="${mode}" href="#${coursePath('', c.id)}">
 <div class="subject-art tint-${c.art}"><span>${tag}</span>${art(c.art)}</div>
 <div class="subject-copy"><h2>${esc(c.name)} ${icon('chevron-right', 17)}</h2>
 <p>${esc(c.title)}</p><small>${c.sections.length} 节图文　·　${c.questions.length} 道题　·　1 次实践</small>
 <div class="meter"><progress max="${total}" value="${done}" aria-label="${esc(c.name)}进度"></progress>${percent}%</div></div></a>`
}

export function library() {
  const list = Object.values(state.library)
  const last = lastCourse()
  const resume = last.records.progress
  return `<div class="heading"><div><h1>硬件课程</h1><p>共 ${list.length} 门课，每门课独立记录进度与笔记。</p></div>
 ${resume ? link(lessonPath(progress(last.id).section, last.id), '继续学习 · ' + esc(last.name) + icon('arrow-right', 16), 'btn primary') : ''}</div>
 <div class="panel guide-entry">${row('foundations', '整机基础 · 游戏与虚拟机', 'boxes', state.plan ? '查看已保存的需求单，继续整机选配' : '从一份需求单开始，算预算、估内存，再看八类配件如何搭配')}${state.plan ? row('decisions/cpu', '我的选件单', 'clipboard-check', '对比整机费用，记录各门课的选择依据') : ''}</div>
 <div class="subject-filters" aria-label="课程筛选">${[
   ['all', '全部课程'],
   ['started', '学习中'],
   ['new', '未开始'],
   ['finished', '已完成'],
 ]
   .map(
     ([k, name]) =>
       `<button data-mode-filter="${k}" aria-pressed="${k === 'all'}">${name}</button>`,
   )
   .join('')}</div>
 <div class="subject-list">${list.map(card).join('')}</div><div id="noCourses" hidden>${empty('这个分类下暂时没有课程。')}</div>
 <div class="panel spaced">${topicLink()}</div>`
}

const tabs = [
  ['', '章节'],
  ['tasks', '任务点'],
  ['resources', '资料'],
  ['notes', '笔记'],
  ['records', '学习记录'],
]
function item(t, desc) {
  return link(
    t.url,
    `<span class="tile">${icon(t.icon)}</span><span class="grow">${esc(t.label)}<small>${esc(desc)}</small></span>
     <span class="status ${t.review ? 'answer-wrong' : t.done ? 'done' : ''}">${icon(t.review ? 'circle-x' : t.done ? 'circle-check' : 'circle-dashed', 16)}${t.status}</span>${icon('chevron-right', 16)}`,
    'row',
  )
}
function outline() {
  const list = tasks()
  return state.sections
    .map((s, i) => {
      const pair = list.slice(i * 2, i * 2 + 2)
      return link(
        lessonPath(i),
        `<b class="lesson-no">1.${i + 1}</b>
    <span class="grow">${esc(s.title)}<small>${esc(s.goal)}</small></span>
    <span class="status ${count(pair) === 2 ? 'done' : ''}">${icon(count(pair) === 2 ? 'circle-check' : 'circle-dashed', 16)}${count(pair)}/2 任务点</span>${icon('chevron-right', 16)}`,
        'row',
      )
    })
    .join('')
}
function chapterList() {
  return `<details class="module" open><summary>${icon('chevron-right', 16)}<b>第一章　${esc(course().name.split(' ')[0])}基础与选型</b><small>${state.sections.length} 节</small></summary>${outline()}</details>
    <details class="module" open><summary>${icon('chevron-right', 16)}<b>课后实践</b><small>1 项</small></summary>${item(tasks().at(-1), esc(course().practice.description))}</details>`
}
function taskRow(t) {
  const desc = {
    'book-open': '读完并标记本节',
    'clipboard-check': '提交一道随堂题',
    wrench: '保存符合教学条件的方案',
  }
  return item(t, desc[t.icon])
}
function taskList() {
  const list = tasks()
  return `<p>每节读完后手动标记，提交测验即可记录该题任务。答错可以复练，答对题数按每题最近一次作答统计。</p>
 <div class="filters"><button class="btn soft" data-filter="all">全部 ${list.length}</button><button class="btn" data-filter="todo">未完成 ${list.length - count(list)}</button></div>
 <div id="taskrows">${list.map(taskRow).join('')}</div>`
}
function resources() {
  if (state.current !== 'cpu')
    return `<h3>本地学习资料</h3>
 ${row('part/' + course().art, course().name + ' · 规格速查', 'boxes', '查看硬件百科中的参数与选购提示')}
 ${state.sections.map((s, i) => row(lessonPath(i), s.title, 'book-open', s.goal)).join('')}
 <h3>教学题面</h3>${row(practicePath(), course().practice.label, 'wrench', course().practice.description)}
 <small>使用本地虚构型号和教学数字。真实产品实测与厂商资料待补。</small>`
  return `<h3>本地学习资料</h3>${row('lesson/0', '串行与并行示意图', 'layers', '切换任务方式，观察工作轮次')}
 ${row('lesson/2', 'Ryzen 5 7600 与 Ryzen 7 7700', 'chart-pie', '规格对照与 Cinebench R23 多核成绩')}
 ${row('lesson/3', '教学手册 · 主板 M R1 支持表', 'file-text', '练习专用 · 虚构型号')}
 <h3>原始资料 · 需联网</h3>
 <a class="row" target="_blank" rel="noopener" href="https://www.amd.com/en/products/processors/desktops/ryzen/7000-series/amd-ryzen-5-7600.html">AMD · Ryzen 5 7600 官方规格 ${icon('arrow-right', 16)}</a>
 <a class="row" target="_blank" rel="noopener" href="https://www.techspot.com/review/2602-amd-ryzen-7600-7700-7900/">TechSpot · Ryzen 7000 系列同组实测 ${icon('arrow-right', 16)}</a>`
}
function noteList() {
  return `<h3>分节笔记</h3>${state.sections.map((s, i) => row(lessonPath(i) + '/note', s.title, 'sticky-note', course().records[sectionKey(i)]?.value || '进入本节记笔记')).join('')}
 <h3>整课笔记</h3>${row(minePath(), '在我的学习中编辑', 'notebook-pen', course().records.note?.value || '可记录跨章节的选购心得')}`
}
function records() {
  const a = attempts()
  return `<h3>阅读与练习</h3>
 ${state.sections
   .map((s, i) => {
     const answers = a.filter((v) => v.question === questionFor(i))
     return row(
       lessonPath(i),
       s.title,
       'book-open',
       `${reading(i)?.completed ? '已标记完成' : reading(i) ? '学习中' : '未开始'} · ${answers.length ? '已答 ' + answers.length + ' 次，最近' + (answers[0].correct ? '正确' : '答错') : '未作答'}`,
     )
   })
   .join('')}
 <h3>装机实践</h3>${item(tasks().at(-1), esc(course().practice.description))}
 <h3>作答历史</h3>${a.map((e) => row(lessonPath(state.questions[e.question].section) + '/check', e.title, e.correct ? 'circle-check' : 'circle-x', when(e.created) + ' · ' + e.selected)).join('') || empty('完成随堂测验后可回看每次作答。')}`
}
export function courses(tab = '') {
  const { done, total, percent, right, next } = summary()
  const content =
    { tasks: taskList, resources, notes: noteList, records }[tab] || chapterList
  const resume = course().records.progress
  const c = course()
  return `<div class="library-back">${link('courses', icon('chevron-left', 16) + '全部课程', 'more')}${link(quizPath(0), icon('clipboard-check', 16) + '本课测验', 'more')}</div><section class="panel course-head">
   ${c.id === 'cpu' ? '<div class="cover"><img src="/art/processor.svg" alt=""></div>' : `<div class="cover subject-art tint-${c.art}">${art(c.art)}</div>`}
   <div class="grow"><small>硬件基础　/　${esc(c.name)}</small><h1>${esc(c.title)}</h1>
    <p>${c.sections.length} 节图文　·　${c.questions.length} 道随堂题　·　1 次装机实践</p>
    <div class="meter"><progress max="${total}" value="${done}" aria-label="任务完成度"></progress> ${percent}%</div>
   </div>
   ${link(lessonPath(progress().section), (resume ? '继续学习' : '开始学习') + icon('arrow-right', 16), 'btn primary')}
  </section>
  <div class="split course-body">
  <section class="panel catalog"><div class="course-tabs">${tabs.map(([id, label]) => link(coursePath(id), label, tab === id ? 'chosen' : '')).join('')}</div>
   <div class="catalog-content">${content()}</div>
  </section>
  <div class="stack">
    <section class="panel box"><h2>学习进度</h2>
    <div class="metrics"><div><strong>${done} <small>/ ${total}</small></strong><small>完成任务点</small></div><div><strong>${right} <small>/ ${c.questions.length}</small></strong><small>最近答对题数</small></div></div>
    ${next ? `<small>下一个未完成任务</small><p class="task-title">${esc(next.label)}</p>${link(next.url, '前往任务' + icon('arrow-right', 16), 'btn soft full')}` : link(coursePath('records'), '查看学习记录', 'btn soft full')}
    </section>
    <section class="panel box"><h2>课程目标</h2><p>${esc(c.goal)}</p>${link(practicePath(), '前往装机实践' + icon('arrow-right', 16), 'more')}</section>
    ${state.plan ? `<section class="panel box"><h2>我的选件单</h2><p>${esc(c.records.decision?.value.model || '比较本课候选，看看整机费用和兼容条件会怎样变化。')}</p>${link('decisions/' + c.id, '记录选件理由' + icon('arrow-right', 16), 'more')}</section>` : ''}
   </div></div>`
}

export function bindCourse() {
  const buttons = document.querySelectorAll('[data-mode-filter]')
  buttons.forEach(
    (btn) =>
      (btn.onclick = () => {
        buttons.forEach((el) => el.setAttribute('aria-pressed', el === btn))
        const mode = btn.dataset.modeFilter
        document
          .querySelectorAll('.subject')
          .forEach(
            (el) => (el.hidden = mode !== 'all' && el.dataset.mode !== mode),
          )
        $('#noCourses').hidden = !!document.querySelector(
          '.subject:not([hidden])',
        )
      }),
  )
  const filters = document.querySelectorAll('[data-filter]')
  filters.forEach(
    (btn) =>
      (btn.onclick = () => {
        filters.forEach((el) => el.classList.toggle('soft', el === btn))
        const list = tasks().filter(
          (t) => btn.dataset.filter === 'all' || !t.done,
        )
        $('#taskrows').innerHTML =
          list.map(taskRow).join('') || empty('本课任务均已完成。')
      }),
  )
}

export function questionBox(i, retry = false) {
  const q = questionFor(i),
    question = state.questions[q],
    history = latest(q)
  const result = history && !retry
  const body = result
    ? `<h3 class="${history.correct ? 'answer-ok' : 'answer-wrong'}">${history.correct ? '回答正确' : '待复习'}</h3><p>正确选项 ${String.fromCharCode(65 + question.answer)}　${esc(question.options[question.answer])}</p><p>上次选择　${esc(history.selected)}</p><p>${esc(history.explanation)}</p><button class="btn" id="retry">重新作答</button>`
    : question.options
        .map(
          (opt, j) =>
            `<button class="option" data-answer="${j}"><b>${String.fromCharCode(65 + j)}</b> ${esc(opt)}</button>`,
        )
        .join('')
  return `<div class="section"><h3>随堂测验</h3><small>${history ? '已提交' : '未作答'} · 1 题</small></div><p>${esc(question.title)}</p>${body}`
}
export function noteEditor(i) {
  const key = sectionKey(i)
  return `<section class="panel box"><h2>${icon('sticky-note')}本节笔记</h2><textarea id="notes" aria-label="本节笔记" maxlength="6000" rows="4" placeholder="写下本节的理解与疑问…">${esc(course().records[key]?.value)}</textarea><div class="section"><small id="saved">${course().records[key] ? '已保存' : '输入后自动保存'}</small><button id="saveNote" class="more">立即保存</button></div>
    ${link(coursePath('notes'), '全部笔记' + icon('chevron-right', 14), 'more chapter')}</section>`
}
export function readerNav(i) {
  return `<div class="section"><h2>课程目录</h2>${link(coursePath(), '回到课程', 'more')}</div>
  ${state.sections.map((s, j) => link(lessonPath(j), `${icon(reading(j)?.completed ? 'circle-check' : 'circle-dashed', 16)}<span>1.${j + 1}　${esc(s.title)}</span>`, 'chapter reader-item ' + (i === j ? 'current' : ''))).join('')}
  ${link(coursePath('tasks'), `任务点　${summary().done} / ${summary().total} ${icon('chevron-right', 14)}`, 'more chapter')}`
}
