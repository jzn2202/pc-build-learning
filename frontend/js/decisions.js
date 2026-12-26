import {
  $,
  api,
  art,
  course,
  esc,
  heading,
  icon,
  lessonPath,
  link,
  state,
  write,
} from './shared.js'
import { peak } from './foundations.js'

const prompts = {
  cpu: [
    '优先给游戏还是虚拟机留计算余量？',
    '比较核心、线程与核显。说明要用哪种同条件测试验证你的选择。',
    ['cores', 'threads', 'igpu'],
    2,
  ],
  gpu: [
    '显示器要从哪里获得画面？',
    '选择核显或具体板卡。说明显示目标、供电和机箱空间中，哪项最先限制了你。',
    ['length', 'vram', 'plugs'],
    0,
  ],
  board: [
    '这块主板能接住已有的配件吗？',
    '核对处理器插槽、固件版本、内存代际和后续扩展位置。',
    ['socket', 'memory', 'slots'],
    1,
  ],
  ram: [
    '峰值出现时，容量还剩多少？',
    '根据需求单计算峰值，再检查每条容量、套装条数、插槽和代际。',
    ['capacity', 'count', 'memory'],
    0,
  ],
  disk: [
    '游戏和虚拟机镜像能留出多少空间？',
    '分列系统、游戏和镜像容量，再查下一块盘会占用哪些接口。',
    ['capacity', 'protocol', 'length'],
    2,
  ],
  psu: [
    '功率和接头都够吗？',
    '对照负载和独显供电头，说明为什么只看额定功率还不够。',
    ['watts', 'plugs', 'length'],
    2,
  ],
  cooler: [
    '风扇抬高后还能关上侧板吗？',
    '结合扣具、内存高度和机箱限高，说明散热器是否需要调整。',
    ['socket', 'height', 'clearance'],
    2,
  ],
  case: [
    '哪些部件要争用同一段空间？',
    '核对板型、显卡净空、塔高与硬盘架，记录最紧张的尺寸。',
    ['form', 'limit', 'height'],
    1,
  ],
}
const kinds = Object.keys(prompts)
const drafts = new Map()
const record = (k) => course(k).records.decision
const label = (k) => prompts[k] && course(k).name
const current = (k, version) => {
  const d = record(k)?.value
  return d && d.version === version && d.plan_revision === state.plan?.revision
}
export function decisionRefs(version, parts) {
  return Object.fromEntries(
    kinds
      .filter(
        (k) =>
          current(k, version) && (!parts || parts[k] === record(k).value.item),
      )
      .map((k) => [k, record(k).revision]),
  )
}
export function planSelection(data, plan) {
  const parts = { ...data.scenarios.graphics[3] }
  for (const k of kinds)
    if (current(k, data.version)) parts[k] = record(k).value.item
  return {
    parts,
    budget: plan.budget,
    version: data.version,
    kits: true,
    layout: {
      study_plan: plan,
      reused: {},
      fans: 1,
      monitor: plan.monitor,
      peripherals: plan.peripherals,
      workload: 'gaming',
    },
  }
}
const fields = [
  ['reason', '选择理由'],
  ['alternative', '备选与放弃原因'],
  ['evidence', '核对过的资料'],
  ['pending', '仍需确认'],
]
export function decisionHistory(entry) {
  const rows = Object.entries(entry.decisions || {})
  return rows.length
    ? `<details class="choice-history"><summary>选件记录 · ${rows.length} 项</summary>${rows
        .map(
          ([k, d]) =>
            `<h3>${esc(label(k))}　${esc(d.model)}</h3><small>需求单第 ${d.plan_revision} 版 · 教学包 v${d.version}</small>${fields
              .filter(([key]) => d[key])
              .map(([key, text]) => `<p><b>${text}　</b>${esc(d[key])}</p>`)
              .join('')}`,
        )
        .join('')}</details>`
    : ''
}
export function decisions() {
  return (
    heading(
      '我的选件单',
      '游戏与虚拟机 · 逐件比较，记录选择依据。',
      link('foundations', '查看需求单'),
    ) +
    (state.plan
      ? '<div id="decisions" class="stack">正在读取教学型号…</div>'
      : `<section class="panel box"><h2>先确定这台电脑要做什么</h2><p>保存整机基础里的需求单后，就可以把八门课的判断汇总到这里。</p>${link('foundations', '填写需求单', 'btn primary')}</section>`)
  )
}

function specs(item, kind, data) {
  if (!item) return '显示信号由处理器核显和主板输出提供。'
  return prompts[kind][2]
    .map((key) => {
      const s = item.specs[key]
      const value =
        !s || s.status !== 'given'
          ? '待查'
          : typeof s.value === 'boolean'
            ? s.value
              ? '有'
              : '无'
            : s.value + ' ' + s.unit
      return esc(data.fields[kind].fields[key].label + ' ' + value)
    })
    .join('　')
}
const money = (p) =>
  (p.missing.length ? '已知小计 ' : '整机 ') +
  '¥' +
  (p.fen / 100).toLocaleString('zh-CN')
function overview(kind, data) {
  const p = state.plan.value
  const n = Object.keys(decisionRefs(data.version)).length
  return `<section class="panel box"><div class="section"><h2>已记录 ${n} / 8</h2>${link('lab/plan', '带入整机选配' + icon('arrow-right', 16), 'btn soft')}</div>
 <p>预算 ¥${p.budget.toLocaleString('zh-CN')}，含外设 ¥${p.peripherals} · 内存峰值${peak(p) === null ? '待确认' : peak(p) + ' GB'} · 教学包 v${data.version}</p>
 <div class="parts-path">${kinds.map((k) => `<a href="#decisions/${k}" ${kind === k ? 'aria-current="step"' : ''}>${art(course(k).art)}${esc(data.fields[k].name)}<small>${current(k, data.version) ? '已记录' : record(k) ? '待复核' : '未记录'}</small></a>`).join('')}</div>
 <small>未记录或待复核的配件沿用独显示例。金额按整套方案计算，含套餐和外设。选件记录不计入分课成绩。</small></section>`
}
export async function bindDecisions() {
  const root = $('#decisions')
  if (!root) return
  const kind = state.current
  try {
    const data = await api('lab')
    if (!root.isConnected) return
    const plan = state.plan,
      base = planSelection(data, plan.value)
    const [question, hint, , section] = prompts[kind]
    const old = record(kind)?.value
    const stale = old && !current(kind, data.version)
    const draftKey = [kind, plan.revision, data.version].join('/')
    const draft = drafts.get(draftKey)
    const source = draft?.active || old
    const byItem = draft?.byItem || new Map()
    if (old && !byItem.has(old.item)) byItem.set(old.item, old)
    const items = data.items.filter((i) => i.category === kind)
    if (kind === 'gpu') items.push(null)
    const id = (item) => item?.id ?? null
    const initial =
      source && items.some((i) => id(i) === source.item)
        ? source.item
        : base.parts[kind]
    const next = kinds.find((k) => k !== kind && !current(k, data.version))
    const values = byItem.get(initial)
    root.innerHTML =
      overview(kind, data) +
      `<div class="split">
 <form class="panel box" id="choiceForm">
 <h2>${question}</h2><p>${hint}</p>
 <div class="actions">${link(lessonPath(section, kind), '回看相关章节' + icon('chevron-right', 16), 'more')}${link('courses/' + kind, '本课目录', 'more')}</div>
 ${stale ? `<p class="lab-warn">需求单或教学包已更新。上次选择为 ${esc(old.model)}，请重新核查后保存。${!items.some((i) => id(i) === old.item) ? '原型号已移除，下面暂选示例型号。' : ''}</p>` : ''}
 <div class="choice-grid">${items.map((item, i) => `<label><input type="radio" name="candidate" value="${i}" ${initial === id(item) ? 'checked' : ''}><b>${esc(item?.model || '不装独显')}</b><small>${specs(item, kind, data)}</small><strong data-total="${i}">正在核价…</strong></label>`).join('')}</div>
 ${fields.map(([key, text], i) => `<label>${text}${i === 0 ? '（必填）' : ''}<textarea rows="${i === 0 ? 3 : 2}" maxlength="${i === 0 ? 800 : 400}" name="${key}" ${i === 0 ? 'required' : ''}>${esc(values?.[key])}</textarea></label>`).join('')}
 <div class="actions"><button class="btn primary" id="saveDecision">${icon('save', 16)}保存本项</button><small role="status" id="choiceStatus"></small></div></form>
 <div class="stack"><section class="panel box"><h2>整机复查</h2><div id="choiceReport" aria-live="polite">正在检查…</div></section>
 <section class="panel box"><h2>已保存的选择</h2><div id="chosenList"></div></section></div></div>`
    const form = $('#choiceForm'),
      status = $('#choiceStatus'),
      panel = $('#choiceReport')
    const selected = () => Number(form.elements.candidate.value)
    function savedList() {
      $('#chosenList').innerHTML =
        kinds
          .filter((k) => current(k, data.version))
          .map(
            (k) =>
              `<a class="row" href="#decisions/${k}">${art(course(k).art)}<span class="grow">${esc(record(k).value.model)}<small>${esc(record(k).value.reason)}</small></span></a>`,
          )
          .join('') || '<p>保存第一项后，可以继续其他配件。</p>'
    }
    savedList()
    status.textContent = draft
      ? '页内暂存，刷新前请保存'
      : stale
        ? '待复核'
        : old
          ? '已保存到本机'
          : '尚未保存'
    const read = () => ({
      item: id(items[selected()]),
      plan_revision: plan.revision,
      version: data.version,
      ...Object.fromEntries(
        fields.map(([key]) => [key, form.elements[key].value.trim()]),
      ),
    })
    const results = []
    function report() {
      const r = results[selected()]
      if (!r) {
        panel.textContent = '正在检查…'
        return
      }
      if (r.error) {
        panel.textContent = r.error
        return
      }
      const issues = r.checks.filter(
        (c) => !['pass', 'not_applicable'].includes(c.status),
      )
      const price = r.price
      panel.innerHTML = `<div class="cost">${money(price)}</div><small>${esc(r.checks.find((c) => c.rule === 'D14.budget').reason)}</small>
 <p>${issues.length ? '有 ' + issues.length + ' 项需要处理' : '已检查项未发现冲突'}</p>
 ${issues
   .filter((c) => c.rule !== 'D14.budget')
   .map(
     (c) =>
       `<div class="verdict ${c.status}"><b>${esc(c.title)} · ${c.status === 'fail' ? '冲突' : c.status === 'warning' ? '有条件' : '待核实'}</b><p>${esc(c.reason)}</p></div>`,
   )
   .join('')}
 <small>虚构教学型号。可保留冲突，下一步再调整其他配件。</small>`
    }
    form.oninput = (event) => {
      if (event.target.name === 'candidate') {
        const previous = byItem.get(id(items[selected()]))
        for (const [key] of fields)
          form.elements[key].value = previous?.[key] ?? ''
        report()
      }
      const active = read()
      byItem.set(active.item, active)
      drafts.set(draftKey, { active, byItem })
      status.textContent = '页内暂存，刷新前请保存'
    }
    form.onsubmit = async (e) => {
      e.preventDefault()
      const d = read()
      if (!d.reason) {
        status.textContent = '请写下选择理由。'
        return
      }
      for (const el of form.elements) el.disabled = true
      status.textContent = '正在保存…'
      try {
        await write('decision', 'decisions/' + kind, { decision: d }, kind)
        byItem.set(d.item, d)
        drafts.delete(draftKey)
        if (!root.isConnected) return
        root.firstElementChild.outerHTML = overview(kind, data)
        form.querySelector('.lab-warn')?.remove()
        savedList()
        status.innerHTML =
          '已保存到本机　' +
          (next
            ? link(
                'decisions/' + next,
                '继续选' + esc(data.fields[next].name),
                'more',
              )
            : link('lab/plan', '核对整机', 'more'))
      } catch (e) {
        status.textContent = e.message
      } finally {
        for (const el of form.elements) el.disabled = false
      }
    }
    await Promise.all(
      items.map(async (item, i) => {
        const total = root.querySelector('[data-total="' + i + '"]')
        try {
          const r = await api('lab/check', 'POST', {
            ...base,
            parts: { ...base.parts, [kind]: id(item) },
          })
          results[i] = r
          total.textContent = money(r.price)
        } catch (e) {
          results[i] = { error: e.message }
          total.textContent = '核价失败'
        }
        if (root.isConnected && selected() === i) report()
      }),
    )
  } catch (e) {
    root.textContent = e.message
  }
}
