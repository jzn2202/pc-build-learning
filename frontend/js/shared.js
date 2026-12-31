export const $ = (s) => document.querySelector(s)
export const esc = (s) =>
  String(s ?? '')
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;')
// Only for system-generated descriptions in older snapshots. Never rewrite user input.
export const reportText = (value) =>
  esc(value)
    .replaceAll('课程容量目标', '原容量目标')
    .replaceAll('课程要求', '原配置要求')
    .replaceAll('教学', '示例')
    .replaceAll('练习中的', '')
    .replaceAll('本练习', '当前配置')
    .replaceAll('练习', '模拟')
    .replaceAll('题面', '预设')
    .replaceAll('题设', '预设')
    .replaceAll('本题', '原配置')
export const icon = (name, size = 19) =>
  `<i aria-hidden="true" class="icon" style="--i:url(/icons/${name}.svg);width:${size}px;height:${size}px"></i>`
export const art = (i) => `<img class="part" src="/art/${i}.svg" alt="">`
export const routes = {
  home: ['装机首页', 'layout-dashboard'],
  foundations: ['装机需求单', 'clipboard-check'],
  decisions: ['我的选件单', 'boxes'],
  lab: ['装机工作台', 'wrench'],
  wiki: ['硬件库', 'layers'],
  tools: ['实用工具', 'calculator'],
  builds: ['我的方案', 'folder-open'],
  settings: ['系统管理', 'settings'],
}
export const kinds = [
  'cpu',
  'gpu',
  'board',
  'ram',
  'disk',
  'psu',
  'cooler',
  'case',
]
export const hardware = [
  '处理器',
  '显卡',
  '主板',
  '内存',
  '硬盘',
  '电源',
  '散热器',
  '机箱',
]
export const tools = [
  ['内存需求计算器', 'memory-stick'],
  ['预算分配器', 'chart-pie'],
  ['功耗计算器', 'zap'],
  ['AI 显存估算', 'brain'],
]
export const state = {}
export const builds = () => state.events.filter((e) => e.kind === 'build')
export const link = (url, label, kind = 'btn') =>
  `<a class="${kind}" href="#${url}">${label}</a>`
export const heading = (title, desc, action = '') =>
  `<div class="heading"><div><h1>${title}</h1><p>${desc}</p></div>${action}</div>`
export const empty = (msg) => `<div class="empty">${msg}</div>`
export const row = (url, name, ico, desc = '') =>
  link(
    url,
    `<span class="tile">${icon(ico, 20)}</span><span class="grow">${esc(name)}${desc ? `<small>${esc(desc)}</small>` : ''}</span>${icon('chevron-right', 16)}`,
    'row',
  )
export function popup(title, html) {
  const m = $('#modal')
  m.innerHTML = `<div class="section"><h2>${title}</h2><button class="ib" data-close aria-label="关闭">${icon('x')}</button></div>${html}`
  if (!m.open) m.showModal()
}
let timer
export function toast(msg, sticky = false) {
  const box = $('#toast')
  box.textContent = msg
  box.hidden = false
  clearTimeout(timer)
  if (!sticky) timer = setTimeout(() => (box.hidden = true), 2700)
}
export async function api(path, method = 'GET', body) {
  let res
  try {
    res = await fetch('/api/v1/' + path, {
      method,
      headers: {
        'Content-Type':
          body instanceof Blob ? 'application/zip' : 'application/json',
        'X-Generation': state.generation || '',
      },
      body:
        typeof body === 'string' || body instanceof Blob
          ? body
          : body
            ? JSON.stringify(body)
            : undefined,
      keepalive: method === 'PUT',
    })
  } catch {
    throw Error('本地服务连接失败，请重新启动装机助手后再试。')
  }
  const result = await res.json()
  if (!res.ok)
    throw Error(
      typeof result.detail === 'string'
        ? result.detail
        : '保存失败，请检查输入内容。',
    )
  return result
}
const queues = {}
export function write(kind, path, value, id = 'cpu') {
  const key = id + '/' + kind
  const records = kind === 'decision' ? state.decisions : state.records
  const slot = kind === 'decision' ? id : kind
  const save = async () => {
    const prev = records[slot]
    const result = await api(path, 'PUT', {
      base_revision: prev?.revision || 0,
      ...value,
    })
    records[slot] = result
    return result
  }
  queues[key] = (queues[key] || Promise.resolve()).then(save, save)
  return queues[key]
}
export const when = (t) =>
  new Date(t.replace(' ', 'T') + 'Z').toLocaleString('zh-CN', {
    month: 'numeric',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  })
