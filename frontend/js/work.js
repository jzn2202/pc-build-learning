import { benchTabs } from './lab.js'
import {
  $,
  api,
  write,
  art,
  icon,
  esc,
  toast,
  popup,
  state,
  heading,
  row,
  hardware,
  link,
  tools,
  when,
  builds,
} from './shared.js'

const statuses = {
  fail: '明确冲突',
  pass: '已核实通过',
  unknown: '待核实',
  not_applicable: '不适用',
  warning: '有条件',
}
function analysis(report, draft) {
  const cost = report.price
  return `<div class="panel box"><h2>本次升级费用</h2>
  <div class="cost">${cost ? '¥ ' + cost.toLocaleString() : '待选件'}</div>
  <small>${cost ? (draft.budget >= cost ? '剩余预算' : '超出预算') + ' ¥ ' + Math.abs(draft.budget - cost) : '尚未选择 CPU'} · 教学价格</small></div>
  <div class="panel box"><h2>兼容性检查</h2>${report.checks.map((x, i) => `<div class="verdict ${x.status}"><b>${i ? 'BIOS 版本' : 'CPU 插槽'}<span>${statuses[x.status]}</span></b><p>${x.reason}</p></div>`).join('')}
  <small>依据 · 教学手册 M R1 支持表。仅检查 D01 的插槽和固件两项，其余整机条件未检查。</small>
  ${link('lesson/3', '回到课程 · 查支持表' + icon('arrow-right', 16), 'more chapter')}
  ${report.passed ? link('quiz', '开始章节测验', 'btn primary full') : ''}</div>`
}
function items(report) {
  return hardware
    .map(
      ([name], i) =>
        `<div class="row">${art(i)}<b class="partname">${name}</b><span class="grow">${esc(report.items[i])}</span><small>${i ? '复用' : report.price ? '¥ ' + report.price : '待选'}</small></div>`,
    )
    .join('')
}
export function bench() {
  const d = state.draft
  return (
    benchTabs() +
    heading(
      '旧机升级练习',
      '虚构教学配置，价格不代表市场行情',
      `<button id="snapshot" class="btn primary">${icon('save', 16)}保存方案</button>`,
    ) +
    `<div class="split workspace"><div class="stack">
    <section class="panel box"><div class="section"><h2>为旧主板选择处理器</h2><small id="sync">${state.records.draft ? '草稿已保存' : '自动保存'}</small></div>
    <div class="fields"><label>需求档案<input id="goal" maxlength="160" value="${esc(d.goal)}"></label><label>升级预算（元）<input id="budget" required type="number" min="0" max="9999999" value="${d.budget}"></label></div>
    <p>保留主板 M R1（S1 插槽）。先试选 A，再换成 B，观察兼容性检查结果。</p>
    <div class="choices">${Object.entries(state.cpus)
      .map(
        ([key, c]) =>
          `<button class="pick ${d.cpu === key ? 'selected' : ''}" data-cpu="${key}">${art(0)}<span>处理器 ${key}<small>${c.socket} · ¥ ${c.price}</small></span>${icon(d.cpu === key ? 'circle-check' : 'circle-dashed')}</button>`,
      )
      .join('')}</div>
    <div class="fields"><label>当前 BIOS<select id="bios">${['', 'V1', 'V2', 'V3'].map((v) => `<option value="${v}" ${d.bios === v ? 'selected' : ''}>${v || '尚未核实'}</option>`).join('')}</select></label><button id="manual" class="btn">${icon('file-text', 17)}查看旧机记录</button></div>
    <label>选件理由<textarea id="reason" rows="2" maxlength="1500" placeholder="记下选择依据和待核实的疑问…">${esc(d.reason)}</textarea></label></section>
    <section class="panel box"><h2>整机清单</h2><div id="items">${items(state.report)}</div></section>
    <section class="panel box"><h2>选件复盘</h2><div id="steps">${history()}</div></section>
    </div><div class="side" id="report" aria-live="polite">${analysis(state.report, d)}</div></div>`
  )
}
function history() {
  const steps = state.events.filter((e) => e.kind === 'step')
  return (
    steps
      .map(
        (e, i) =>
          `<p>${i === steps.length - 1 ? '首次' : '第 ' + (steps.length - i) + ' 次'} · ${e.draft.cpu || '待选'} / ${e.draft.bios || '固件未知'}　${e.report.checks.map((x) => statuses[x.status]).join(' · ')}</p>`,
      )
      .join('') || '<p>选择处理器后可在此回顾每次判断。</p>'
  )
}
export function bindBench() {
  const d = state.draft,
    sync = $('#sync')
  let pending = Promise.resolve(),
    counter = 0
  const update = () => {
    const draft = { ...d },
      seq = ++counter
    sync.textContent = '保存中…'
    pending = pending
      .catch(() => {})
      .then(async () => {
        const prev = state.records.draft?.value || { cpu: '', bios: '' }
        const report = await api('builds/check', 'POST', draft)
        await write('draft', 'drafts/cpu', { draft })
        if (prev.cpu !== draft.cpu || prev.bios !== draft.bios)
          state.events.unshift({ kind: 'step', report, draft })
        state.report = report
        if (seq === counter && sync.isConnected) {
          sync.textContent = '草稿已保存'
          $('#report').innerHTML = analysis(report, draft)
          $('#items').innerHTML = items(report)
          $('#steps').innerHTML = history()
        }
      })
    pending.catch((e) => {
      sync.textContent = '保存失败'
      toast(e.message, true)
    })
    return pending
  }
  document.querySelectorAll('.pick').forEach(
    (btn) =>
      (btn.onclick = () => {
        d.cpu = btn.dataset.cpu
        document.querySelectorAll('.pick').forEach((el) => {
          el.classList.toggle('selected', btn === el)
          el.querySelector('i').outerHTML = icon(
            btn === el ? 'circle-check' : 'circle-dashed',
          )
        })
        update()
      }),
  )
  let timer
  for (const key of ['goal', 'budget', 'reason', 'bios']) {
    const field = $('#' + key)
    field.oninput = () => {
      if (!field.validity.valid) return
      d[key] = key === 'budget' ? Number(field.value) : field.value
      clearTimeout(timer)
      sync.textContent = '保存中…'
      if (key === 'bios') update()
      else timer = setTimeout(update, 400)
    }
  }
  $('#manual').onclick = () =>
    popup(
      '旧机记录 · 教学样本',
      `<p>主板型号 M，修订版 R1，插槽 S1。</p><div class="diagram">首次开机记录　<b>BIOS V3</b></div><p>教学固件顺序为 V1 → V2 → V3。请在工作台填写查到的版本，对照支持表复查。</p><button class="btn primary" data-close>返回填写</button>`,
    )
  $('#snapshot').onclick = () => {
    if (!d.cpu) return toast('请先选择处理器。')
    if (!$('#budget').checkValidity() || !$('#budget').value)
      return toast('请填写有效预算。')
    popup(
      '保存教学方案',
      `<label>方案名称<input id="buildname" value="旧机升级 · 方案 ${builds().length + 1}" maxlength="80"></label><p>保留当前选件和诊断结果。未解决的冲突也会一起保存。</p><button class="btn primary" id="commit">确认保存</button>`,
    )
    const key = crypto.randomUUID()
    $('#commit').onclick = async (event) => {
      const name = $('#buildname').value.trim()
      if (!name) {
        $('#buildname').placeholder = '请输入方案名称'
        $('#buildname').focus()
        return
      }
      event.currentTarget.disabled = true
      clearTimeout(timer)
      const draft = { ...d }
      try {
        await update()
        const data = await api('builds', 'POST', { name, draft, event_id: key })
        state.events.unshift({
          ...data,
          kind: 'build',
          created: new Date().toISOString().slice(0, 19),
        })
        $('#modal').close()
        toast('已保存，可在「我的学习」查看。')
      } catch (e) {
        $('#modal').close()
        toast(e.message, true)
      }
    }
  }
  return () => {
    clearTimeout(timer)
    if (
      JSON.stringify(state.records.draft?.value) !== JSON.stringify(d) &&
      (d.cpu || timer)
    )
      update()
  }
}
export function snapshot(i) {
  const b = builds()[i]
  return (
    heading(
      esc(b.name),
      '教学方案 · ' + when(b.created),
      link('mine', '返回我的学习'),
    ) +
    `<div class="split"><div class="panel box"><h2>${esc(b.draft.goal)}</h2><p>预算 ¥ ${b.draft.budget} · BIOS ${b.draft.bios || '待核实'}</p><p>${esc(b.draft.reason) || '未填写选件理由'}</p>${items(b.report)}</div><div class="side">${analysis(b.report, b.draft)}</div></div>`
  )
}
const models = [
  [
    ['系统和应用 (GB)', '每台虚拟机 (GB)', '并发虚拟机数量', '额外预留 (GB)'],
    [8, 4, 2, 4],
    ([os, vm, n, r]) => [
      os + vm * n + r,
      'GB',
      '系统和应用 + 每台用量 × 并发数量 + 预留。按同时运行估算，实际占用取决于工作负载。',
    ],
  ],
  [
    ['全部预算（元）', '已确定支出（元）', '希望分配的比例 (%)'],
    [8000, 1500, 40],
    ([b, c, p]) => [
      (Math.max(0, b - c) * p) / 100,
      '元',
      b < c
        ? '已超预算 ' + (c - b) + ' 元，请调整支出。'
        : '从剩余 ' +
          (b - c) +
          ' 元中分配 ' +
          p +
          '%，其他项目还可用 ' +
          (((b - c) * (100 - p)) / 100).toFixed(2) +
          ' 元。',
    ],
  ],
  [
    ['CPU 负载 (W)', '显卡负载 (W)', '其他部件合计 (W)', '预留比例 (%)'],
    [90, 200, 60, 25],
    ([c, g, o, h]) => [
      (c + g + o) * (1 + h / 100),
      'W',
      '负载合计 ' +
        (c + g + o) +
        ' W，再加预留。仅做持续负载算术估计，另查峰值、供电接口和厂家电源建议。',
    ],
  ],
  [
    ['参数量（十亿）', '每个参数位数 (bit)', '缓存及其他开销 (GiB)'],
    [7, 4, 2],
    ([n, b, r]) => [
      (n * 1e9 * b) / 8 / 2 ** 30 + r,
      'GiB',
      '权重按参数量 × 位数 ÷ 8 字节换算。自行填写缓存和运行开销，需按上下文和并发复核。不能保证可运行。',
    ],
  ],
]
export function calc(i) {
  if (i === undefined)
    return (
      heading('实用工具', '使用自己的数据替换教学输入，结果实时更新。') +
      `<div class="panel box">${tools.map(([n, ic], j) => row('tool/' + j, n, ic)).join('')}</div>`
    )
  const [names, def] = models[i]
  return (
    heading(
      tools[i][0],
      '下列初始值仅为教学输入。',
      link('tools', '全部工具'),
    ) +
    `<section class="panel box article"><div class="fields calc">${names.map((n, j) => `<label>${n}<input type="number" required min="0" max="${i === 1 && j === 2 ? 100 : 1000000}" step="${i === 0 && j === 2 ? 1 : 'any'}" value="${def[j]}"></label>`).join('')}</div><div class="diagram" id="output" aria-live="polite"></div></section>`
  )
}
export function bindCalc(i) {
  const fields = [...document.querySelectorAll('.calc input')]
  const render = () => {
    if (fields.some((el) => !el.checkValidity())) {
      $('#output').textContent = '请检查空值、范围和单位。'
      return
    }
    const [val, unit, detail] = models[i][2](
      fields.map((el) => Number(el.value)),
    )
    $('#output').innerHTML =
      `<b class="cost">${Number(val.toFixed(2))} ${unit}</b><p>${detail}</p>`
  }
  fields.forEach((el) => (el.oninput = render))
  render()
}
