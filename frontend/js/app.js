import { lab, bindLab } from './lab.js'
import { foundations, bindFoundations } from './foundations.js'
import { decisions, bindDecisions } from './decisions.js'
import { topic, bindTopic } from './topics.js'
import { compareBuilds, bindCompare } from './compare.js'
import { maintenance, bindMaintenance } from './maintenance.js'
import {
  $,
  api,
  state,
  course,
  coursePath,
  lessonPath,
  icon,
  routes,
  hardware,
  tools,
  row,
  heading,
  popup,
  toast,
  empty,
} from './shared.js'
import { home, grid, topics, wiki } from './home.js'
import { library, courses, bindCourse } from './course.js'
import { lesson, studyBindings, mine, quiz, bindQuiz } from './learning.js'
import { bench, bindBench, snapshot, calc, bindCalc } from './work.js'

const themes = [
  ['light', '浅色', 'sun'],
  ['dark', '深色', 'moon'],
  ['system', '跟随系统', 'monitor'],
]
let cleanup, active
function menu(show) {
  document.body.classList.toggle('open', show)
  $('#shade').hidden = !show
  $('#sidebar').inert = !show && matchMedia('(max-width:950px)').matches
}
function nav() {
  const destination = (id) =>
    state.current !== 'cpu' && ['mine', 'quiz'].includes(id)
      ? id + '/' + state.current
      : id
  $('#sidebar').innerHTML =
    `<a class="brand" href="#home"><span>${icon('cpu', 25)}</span>装机配置学习</a>
    <nav>${Object.entries(routes)
      .map(
        ([id, [title, ic]], i) =>
          `${{ 0: '<small>学习导航</small>', 4: '<small>装机与实践</small>', 8: '<small>个人中心</small>' }[i] || ''}<a href="#${destination(id)}" ${active === id ? 'aria-current="page"' : ''}>${icon(ic, 20)}${title}</a>`,
      )
      .join('')}</nav>
    <div class="local">${icon('monitor-check', 18)}本地运行<span>离线可用</span></div>`
}
function theme(v) {
  state.theme = v
  document.documentElement.dataset.theme = v
  document
    .querySelectorAll('[data-theme-choice]')
    .forEach((b) => b.setAttribute('aria-pressed', b.dataset.themeChoice === v))
}
function themeGroup(labels = false) {
  return `<div class="themes">${themes.map(([key, name, ic]) => `<button data-theme-choice="${key}" title="${name}" aria-label="${name}">${icon(ic, 17)}${labels ? name : ''}</button>`).join('')}</div>`
}
function topbar() {
  $('#header').innerHTML =
    `<button class="ib mobile" id="hamburger" aria-label="打开导航">${icon('menu', 22)}</button>
    <b>${routes[active][0]}</b><div class="grow"></div>
    <button id="search" aria-label="全站搜索">${icon('search', 17)}<span>搜索课程、硬件、工具…</span><kbd>Ctrl K</kbd></button>
    ${themeGroup()}`
  $('#hamburger').onclick = () => {
    menu(true)
    $('#sidebar nav a').focus()
  }
  $('#search').onclick = search
}
function search() {
  popup(
    '全站搜索',
    '<input id="query" placeholder="输入 CPU、BIOS、预算…" aria-label="搜索关键词" autocomplete="off"><div id="results"></div>',
  )
  const targets = [
    [
      'decisions/cpu',
      '我的选件单',
      'boxes',
      '系统课程',
      '选择理由 备选 核对资料',
    ],
    [
      'foundations',
      '整机基础 · 游戏与虚拟机',
      'boxes',
      '系统课程',
      '需求单 预算 外设 峰值 并发 内存 显示目标',
    ],
    ...Object.entries(routes).map(([k, [t, ic]]) => [k, t, ic, '导航']),
    ...Object.values(state.topics).map((t) => [
      'topic/' + t.key,
      t.name,
      'layers',
      '独立专题',
      '独立专题 ' + t.goal + t.steps.flat().join(' '),
    ]),
    ...Object.values(state.library).flatMap((c) => [
      [
        coursePath('', c.id),
        c.name + ' · ' + c.title,
        'book-open',
        '系统课程',
        c.goal,
      ],
      ...c.sections.map((s, i) => [
        lessonPath(i, c.id),
        s.title,
        'book-open',
        c.name + ' 课程',
        s.html.replace(/<[^>]*>/g, ''),
      ]),
    ]),
    ...hardware.map(([t, sub, use, params], i) => [
      'part/' + i,
      t + ' · ' + sub,
      'boxes',
      '硬件百科',
      use +
        params +
        ['CPU', 'GPU', 'MB', 'RAM', 'SSD HDD', 'PSU', 'cooler', 'case'][i],
    ]),
    ...tools.map(([t, ic], i) => ['tool/' + i, t, ic, '实用工具']),
    ...[
      ['IPC', 1],
      ['SMT', 0],
      ['BIOS', 3],
      ['AM5', 2],
      ['GHz', 1],
    ].map(([t, i]) => ['lesson/' + i, t, 'book-open', '课程术语']),
  ]
  const q = $('#query')
  let cursor = -1
  const norm = (s) => s.normalize('NFKC').toLowerCase().replaceAll(' ', '')
  q.oninput = () => {
    const query = norm(q.value)
    cursor = -1
    const results = targets
      .filter(([k, t, ico, sub, tags]) =>
        norm(t + (tags || '')).includes(query),
      )
      .sort(
        (a, b) =>
          Number(norm(b[1]).includes(query)) -
          Number(norm(a[1]).includes(query)),
      )
    $('#results').innerHTML =
      results.map((v) => row(...v.slice(0, 4))).join('') ||
      empty('未找到结果，试试关键词或硬件缩写。')
  }
  q.oninput()
  q.focus()
  q.onkeydown = (e) => {
    const items = [...document.querySelectorAll('#results a')]
    if (!items.length) return
    if (e.key === 'Enter') items[Math.max(cursor, 0)].click()
    if (!['ArrowUp', 'ArrowDown'].includes(e.key)) return
    e.preventDefault()
    cursor =
      (cursor +
        (e.key === 'ArrowUp' ? (cursor < 0 ? 0 : -1) : 1) +
        items.length) %
      items.length
    items.forEach((a, i) => a.classList.toggle('current', i === cursor))
    items[cursor].scrollIntoView({ block: 'nearest' })
  }
}
function practice() {
  return (
    heading('装机实战', '从主板支持表开始，练习为旧机选择处理器。') +
    `<div class="panel box">
    ${row('lesson/3', '第一步　读主板型号与修订版', 'file-text', '找到 CPU 支持表和最低 BIOS 要求')}
    ${row('bench', '第二步　尝试替换 CPU', 'wrench', '比较插槽，补充固件信息，保存理由')}
    ${row('quiz/1', '第三步　检查判断依据', 'clipboard-check', '换一个条件，再做一次决定')}
    </div>`
  )
}
function settings() {
  return (
    heading('系统管理', '管理这台电脑上的外观和学习数据。') +
    maintenance(themeGroup(true))
  )
}
let renderId = 0
async function render() {
  const id = ++renderId
  const pending = cleanup?.()
  if (pending) await pending
  if (id !== renderId) return
  cleanup = null
  $('#modal').close()
  let [key, val, sub] = location.hash.slice(1).split('/')
  const scoped =
    ['courses', 'lesson', 'quiz', 'mine', 'lab', 'decisions'].includes(key) &&
    Object.hasOwn(state.library, val)
  state.current = scoped ? val : 'cpu'
  if (scoped) val = sub
  state.sections = course().sections
  state.questions = course().questions
  const showLibrary =
    key === 'courses' &&
    !scoped &&
    !['tasks', 'resources', 'notes', 'records'].includes(val)
  let i = val === undefined ? undefined : Number(val)
  if (key === 'saved')
    i = state.events
      .filter((e) => e.kind === 'build')
      .findIndex((e) => e.id === val)
  const pages = {
    compare: compareBuilds,
    topic,
    decisions,
    foundations,
    home,
    courses: showLibrary ? library : courses,
    lesson,
    scenes: topics,
    wiki: () => wiki(),
    part: wiki,
    bench,
    lab,
    tools: () => calc(),
    tool: calc,
    practice,
    quiz,
    mine,
    saved: snapshot,
    settings,
  }
  const limits = {
    lesson: state.sections.length,
    part: 8,
    tool: tools.length,
    quiz: state.questions.length,
    saved: state.events.filter((e) => e.kind === 'build').length,
  }
  if (!Object.hasOwn(pages, key)) key = 'home'
  if (key in limits) {
    i ??= 0
    if (!Number.isInteger(i) || i < 0 || i >= limits[key]) {
      key = 'home'
      i = undefined
    }
  }
  active =
    {
      lab: 'bench',
      compare: 'bench',
      lesson: 'courses',
      foundations: 'courses',
      decisions: 'courses',
      topic: 'courses',
      part: 'wiki',
      tool: 'tools',
      saved: 'mine',
    }[key] || key
  nav()
  topbar()
  menu(false)
  document.title =
    active === 'home' ? '装机配置学习' : routes[active][0] + ' · 装机配置学习'
  const tab = ['tasks', 'resources', 'notes', 'records'].includes(val)
    ? val
    : ''
  $('#main').innerHTML = pages[key](key === 'courses' ? tab : i)
  $('#main').focus({ preventScroll: true })
  window.scrollTo(0, 0)
  theme(state.theme)
  if (key === 'courses') bindCourse()
  if (key === 'foundations') bindFoundations()
  if (key === 'decisions') bindDecisions()
  if (key === 'topic') bindTopic()
  if (key === 'compare') bindCompare(val, sub)
  if (key === 'lesson' || key === 'mine') cleanup = studyBindings(key, i)
  if ($('#selectCourse'))
    $('#selectCourse').onchange = (e) => (location.hash = e.target.value)
  if (key === 'quiz') bindQuiz(i)
  if (key === 'lab') bindLab(val === 'plan' && !scoped ? state.plan : null)
  if (key === 'settings') bindMaintenance()
  if (key === 'bench') cleanup = bindBench()
  if (key === 'tool') bindCalc(i)
}
async function init() {
  try {
    Object.assign(state, await api('state'))
    state.records = state.library.cpu.records
    history.scrollRestoration = 'manual'
    await render()
  } catch (e) {
    $('#main').innerHTML =
      '<h2>暂时无法打开页面</h2><p></p><button class="btn">重新加载</button>'
    $('#main p').textContent = e.message
    $('#main button').onclick = () => location.reload()
    console.error(e)
    return
  }
  window.addEventListener('hashchange', render)
  window.addEventListener('refreshnav', nav)
  window.addEventListener('resize', () => menu(false))
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') menu(false)
    if (e.ctrlKey && e.key.toLowerCase() === 'k') {
      e.preventDefault()
      search()
    }
  })
  let prefSave = Promise.resolve()
  document.addEventListener('click', (e) => {
    const choice = e.target.closest('[data-theme-choice]')
    if (choice) {
      const v = choice.dataset.themeChoice
      theme(v)
      prefSave = prefSave
        .then(() => api('settings', 'PATCH', { theme: v }))
        .catch((e) => toast(e.message, true))
    }
    if (e.target.closest('#shade')) menu(false)
    if (e.target.closest('[data-close]')) $('#modal').close()
    const a = e.target.closest('a[href^="#"]')
    if (a) {
      $('#modal').close()
      menu(false)
      if (location.hash === a.hash) {
        e.preventDefault()
        render()
      }
    }
  })
}
window.addEventListener('unhandledrejection', (e) =>
  toast(e.reason.message || '操作失败，请重试', true),
)
init()
