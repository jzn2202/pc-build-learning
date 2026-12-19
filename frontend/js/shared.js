export const $ = (s) => document.querySelector(s)
export const esc = (s) =>
  String(s ?? '')
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;')
export const icon = (name, size = 19) =>
  `<i aria-hidden="true" class="icon" style="--i:url(/icons/${name}.svg);width:${size}px;height:${size}px"></i>`
export const art = (i) => `<img class="part" src="/art/${i}.svg" alt="">`
export const routes = {
  home: ['学习首页', 'layout-dashboard'],
  courses: ['系统课程', 'book-open'],
  scenes: ['场景专题', 'layers'],
  wiki: ['硬件百科', 'boxes'],
  bench: ['装机工作台', 'wrench'],
  tools: ['实用工具', 'calculator'],
  practice: ['装机实战', 'hammer'],
  quiz: ['测验中心', 'clipboard-check'],
  mine: ['我的学习', 'notebook-pen'],
  settings: ['系统管理', 'settings'],
}
export const hardware = [
  [
    'CPU',
    '中央处理器',
    '执行指令与调度计算',
    '核心、线程、频率、缓存',
    '先核对主板插槽、具体修订版和最低 BIOS，再选择与实际工作负载相符的性能测试。',
    '处理器 B · S1',
  ],
  [
    '显卡',
    '图形处理器',
    '处理图形与并行计算',
    '显存、长度、占槽厚度、输出接口',
    '先定显示目标和需要运行的软件。相同芯片的不同板卡，尺寸及供电接口可能不同。',
    '独显 G · 教学版',
  ],
  [
    '主板',
    '连接与扩展',
    '连接整机各部件',
    '插槽、芯片组、板型、BIOS',
    '找到准确的修订版，再对照 CPU 支持表。阅读存储章节，特别留意插入第二块盘时哪些接口会停用。',
    '主板 M · R1 / S1',
  ],
  [
    '内存',
    '运行时存储',
    '暂存正在处理的数据',
    '容量、代际、速率、套装条数',
    '把需要同时运行的系统和应用分开估算。购买一套两条时，需要为它们预留两个可用插槽。',
    '教学套装 · 16 GB × 2',
  ],
  [
    '硬盘',
    '持久化存储',
    '保存系统、程序与文件',
    '容量、协议、尺寸、持续写入',
    '先算系统、应用和个人文件的空间，再核对插槽的长度、协议和通道共享条件。',
    '教学 SSD · 1 TB',
  ],
  [
    '电源',
    '整机供电',
    '为配件转换和分配电能',
    '额定输出、供电接口、线材',
    '逐一核实主板和显卡需要的接口。额定功率满足要求，仍要检查原配线材及连接条件。',
    '教学电源 · 650 W',
  ],
  [
    '散热器',
    '散热与温控',
    '将热量传给周围空气',
    '扣具、塔高、冷排、噪声',
    '核查是否随附所需扣具。高内存可能需要抬升风扇，再按最终高度复核机箱净空。',
    '教学塔式风冷',
  ],
  [
    '机箱',
    '安装与风道',
    '容纳并固定各个配件',
    '支持板型、限长、限高、安装位',
    '查清厂商标注的显卡限长是否已包含前置风扇或冷排。按实际布局复核，避免重复扣减。',
    '教学中塔机箱',
  ],
]
export const tools = [
  ['内存需求计算器', 'memory-stick'],
  ['预算分配器', 'chart-pie'],
  ['功耗计算器', 'zap'],
  ['AI 显存估算', 'brain'],
]
export const state = {}
export const course = (id = state.current) => state.library[id]
export const coursePath = (tab = '', id = state.current) =>
  'courses/' + id + (tab ? '/' + tab : '')
export const lessonPath = (i, id = state.current) =>
  'lesson/' + (id === 'cpu' ? '' : id + '/') + i
export const quizPath = (i, id = state.current) =>
  'quiz/' + (id === 'cpu' ? '' : id + '/') + i
export const minePath = (id = state.current) =>
  id === 'cpu' ? 'mine' : 'mine/' + id
export const practicePath = (id = state.current) =>
  id === 'cpu' ? 'bench' : 'lab/' + id
export const lastCourse = () =>
  Object.values(state.library).sort(
    (a, b) =>
      (b.records.progress?.value.visited || 0) -
      (a.records.progress?.value.visited || 0),
  )[0]
export const attempts = (id = state.current) =>
  state.events.filter((e) => e.kind === 'quiz' && (e.course || 'cpu') === id)
export const builds = () => state.events.filter((e) => e.kind === 'build')
export const progress = (id = state.current) =>
  course(id).records.progress?.value || {
    section: 0,
    offset: 0,
    completed: false,
  }
export const mistakes = (id = state.current) =>
  course(id)
    .questions.map((_, i) => i)
    .filter(
      (i) => attempts(id).find((a) => a.question === i)?.correct === false,
    )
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
        'Content-Type': 'application/json',
        'X-Generation': state.generation || '',
      },
      body:
        typeof body === 'string'
          ? body
          : body
            ? JSON.stringify(body)
            : undefined,
      keepalive: method === 'PUT',
    })
  } catch {
    throw Error('本地服务连接失败，请重新启动学习网站后再试。')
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
  const records = course(id).records
  const save = async () => {
    const prev = records[kind]
    const result = await api(path, 'PUT', {
      base_revision: prev?.revision || 0,
      ...value,
    })
    records[kind] = result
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
