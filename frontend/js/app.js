import { devices, bindDevices } from './devices.js'
import { rig, bindRig } from './rig.js'
import { lab, bindLab } from './lab.js'
import { foundations, bindFoundations } from './foundations.js'
import { decisions, bindDecisions } from './decisions.js'
import { compareBuilds, bindCompare } from './compare.js'
import { maintenance, bindMaintenance } from './maintenance.js'
import {
  $,
  api,
  state,
  kinds,
  builds,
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
import { market, bindMarket } from './market.js'
import { dashboard, bindDashboard, catalog, bindCatalog } from './home.js'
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
  $('#sidebar').innerHTML =
    `<a class="brand" href="#home"><span>${icon('cpu', 25)}</span>装机配置助手</a>
    <nav>${Object.entries(routes)
      .map(
        ([id, [title, ic]], i) =>
          `${{ 0: '<small>配置规划</small>', 3: '<small>选配与工具</small>', 6: '<small>本机记录</small>' }[i] || ''}<a href="#${id}" ${active === id ? 'aria-current="page"' : ''}>${icon(ic, 20)}${title}</a>`,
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
    <button id="search" aria-label="全站搜索">${icon('search', 17)}<span>搜索型号、方案、工具…</span><kbd>Ctrl K</kbd></button>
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
    ...Object.entries(routes).map(([k, [title, ic]]) => [
      k,
      title,
      ic,
      '导航',
      {
        decisions: '选择理由 备选 核对资料',
        foundations: '预算 外设 游戏 峰值 内存 虚拟机 显示目标',
        lab: '整机选配 兼容性 价格 套餐',
      }[k],
    ]),
    [
      'wiki/market',
      '实物型号 · 显卡限长',
      'boxes',
      '硬件库',
      '显卡 机箱 净空 报价',
    ],
    ['devices', '我的设备', 'pc-case', '我的方案', '验机 配件 收藏 换件 修订'],
    ['rig', '实物装机', 'pc-case', '装机工作台', '真实 选配 预算 硬件 价格'],
    ['bench', '旧机升级', 'cpu', '装机工作台', 'CPU BIOS 插槽 固件'],
    ...kinds.map((k, i) => [
      'wiki/' + k,
      hardware[i],
      'boxes',
      '硬件库',
      k +
        ' ' +
        ['CPU', 'GPU', 'MB BIOS', 'RAM', 'SSD HDD', 'PSU', 'cooler', 'case'][i],
    ]),
    ...tools.map(([title, ic], i) => ['tool/' + i, title, ic, '实用工具']),
    ...builds().map((b) => ['saved/' + b.id, b.name, 'history', '旧机升级']),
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
  api('lab')
    .then(({ items, saved }) => {
      if (!q.isConnected) return
      targets.push(
        ...items.map((i) => [
          'wiki/' + i.category,
          i.model,
          'boxes',
          '硬件库',
          i.part + ' ' + i.aliases.join(' '),
        ]),
        ...saved.map((b) => [
          'lab/saved/' + b.id,
          b.name,
          'history',
          '整机方案',
        ]),
      )
      q.oninput()
    })
    .catch((e) => toast(e.message))
  api('market')
    .then(({ gpus, cases }) => {
      if (!q.isConnected) return
      targets.push(
        ...[...gpus, ...cases].map((i) => [
          'wiki/market/' + i.id,
          i.model,
          'boxes',
          '实物型号 · ' + i.brand,
          i.part + ' ' + i.brand + ' ' + (i.chip || ''),
        ]),
      )
      q.oninput()
    })
    .catch((e) => toast(e.message))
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
function settings() {
  return (
    heading('系统管理', '管理本机外观、备份、实物资料与示例包。') +
    maintenance(themeGroup(true))
  )
}
let renderId = 0
async function render() {
  const id = ++renderId
  const pending = cleanup?.()
  if (pending === false) {
    history.replaceState(null, '', '#devices')
    return
  }
  if (pending) await pending
  if (id !== renderId) return
  cleanup = null
  $('#modal').close()
  let [key, val, sub] = location.hash.slice(1).split('/')
  const pages = {
    home: () => dashboard(false),
    builds: () => dashboard(true),
    wiki: !val || val === 'market' ? market : catalog,
    foundations,
    decisions,
    lab,
    devices,
    rig,
    bench,
    saved: snapshot,
    compare: compareBuilds,
    tools: () => calc(),
    tool: calc,
    settings,
  }
  const i =
    key === 'saved' ? builds().findIndex((b) => b.id === val) : Number(val)
  if (
    !Object.hasOwn(pages, key) ||
    (key === 'tool' && !tools[i]) ||
    (key === 'saved' && i < 0) ||
    (key === 'lab' && val && !['plan', 'saved'].includes(val))
  ) {
    key = 'home'
    history.replaceState(null, '', '#home')
  }
  state.current = kinds.includes(val) ? val : 'cpu'
  active =
    {
      devices: 'builds',
      rig: 'lab',
      bench: 'lab',
      compare: 'builds',
      saved: 'builds',
      tool: 'tools',
    }[key] || key
  nav()
  topbar()
  menu(false)
  document.title =
    active === 'home' ? '装机配置助手' : routes[active][0] + ' · 装机配置助手'
  $('#main').innerHTML = pages[key](i)
  $('#main').focus({ preventScroll: true })
  window.scrollTo(0, 0)
  theme(state.theme)
  if (key === 'home' || key === 'builds') bindDashboard(key === 'builds')
  if (key === 'wiki') {
    if (!val || val === 'market') bindMarket(sub)
    else bindCatalog(state.current)
  }
  if (key === 'foundations') bindFoundations()
  if (key === 'decisions') bindDecisions()
  if (key === 'compare') bindCompare(val, sub)
  if (key === 'devices') cleanup = bindDevices()
  if (key === 'rig') cleanup = bindRig()
  if (key === 'lab')
    bindLab(val === 'plan' ? state.plan : null, val === 'saved' ? sub : null)
  if (key === 'settings') bindMaintenance()
  if (key === 'bench') cleanup = bindBench()
  if (key === 'tool') bindCalc(i)
}
async function init() {
  try {
    Object.assign(state, await api('state'))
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
