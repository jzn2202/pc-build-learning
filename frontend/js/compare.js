import {
  reportText,
  $,
  api,
  esc,
  heading,
  link,
  when,
  empty,
} from './shared.js'
import { comparison } from './layout.js'
import { decisionHistory } from './decisions.js'
import { peak } from './foundations.js'

const yuan = (n) =>
  '¥' + n.toLocaleString('zh-CN', { maximumFractionDigits: 2 })
const total = (e) =>
  (e.report.price.missing.length ? '已知小计 ' : '') +
  yuan(e.report.price.fen / 100)
function goal(e) {
  const p = e.selection.layout?.study_plan
  if (!p) return '未附需求单'
  const mode = {
    together: '同时运行',
    alternate: '轮流运行',
    unknown: '运行方式待查',
  }[p.timing]
  const gb = peak(p)
  return [
    p.game || '游戏待查',
    p.machines === null ? '台数待查' : p.machines + ' 台虚拟机',
    mode,
    gb === null ? '内存待查' : '峰值 ' + gb + ' GB',
  ].join(' · ')
}
function side(entry) {
  const { report, selection } = entry
  const issues = report.checks.filter(
    (c) => !['not_applicable', 'pass'].includes(c.status),
  )
  return `<section class="panel box"><h2>${esc(entry.name)}</h2>
 <small>${when(entry.created)} · 示例包 v${selection.version} · 核价日 ${esc(report.date)}</small>
 <div class="cost">${total(entry)}</div>
 <p>预算 ${yuan(selection.budget)} · 外设 ${yuan(selection.layout?.peripherals || 0)} · 运费与服务费 ${yuan(selection.layout?.shipping || 0)}</p>
 <p>${esc(goal(entry))}</p>
 <details><summary>冲突与待查 · ${issues.length} 项</summary>
 ${issues.map((c) => `<p><b>${reportText(c.title)}</b>　${reportText(c.reason)}</p>`).join('') || '<p>已检查项未发现冲突。</p>'}</details>
 ${decisionHistory(entry) || '<small>未附选件记录</small>'}</section>`
}
function parts(a, b, fields) {
  const rows = Object.entries(fields).map(([k, f]) => {
    const text = (e) =>
      e.report.models[k] +
      (k === 'ram' ? ' × ' + (e.selection.layout?.ram_sets || 1) + ' 套' : '') +
      (e.selection.layout?.reused?.[k] ? '（复用）' : '')
    return [
      f.name,
      text(a),
      text(b),
      a.selection.parts[k] !== b.selection.parts[k],
    ]
  })
  rows.push([
    '第二块盘',
    a.report.additional || '无',
    b.report.additional || '无',
    (a.selection.layout?.second ?? null) !==
      (b.selection.layout?.second ?? null),
  ])
  return `<section class="panel box"><h2>配件对照</h2><div class="compare-row"><b>类别</b><b>原方案</b><b>对照方案</b></div>${rows.map(([name, left, right, changed]) => `<div class="compare-row ${changed || left !== right ? 'changed' : ''}"><span>${esc(name)}${changed || left !== right ? '<small>有变化</small>' : ''}</span><span>${esc(left)}</span><span>${esc(right)}</span></div>`).join('')}</section>`
}

export function compareBuilds() {
  return (
    heading(
      '方案对比',
      '按保存时的示例报价和诊断比较。费用变化按对照方案减去原方案计算。',
      link('lab', '返回整机选配'),
    ) + '<div class="stack" id="compareBuilds">读取历史方案…</div>'
  )
}
export async function bindCompare(first, second) {
  const root = $('#compareBuilds')
  try {
    const { saved, fields } = await api('lab')
    if (!root.isConnected) return
    if (saved.length < 2) {
      root.innerHTML = empty('至少保存两份整机方案后才能比较。')
      return
    }
    const find = (id) => saved.find((e) => e.id === id)
    const a = first ? find(first) : saved[0]
    const b = second ? find(second) : saved.find((e) => e.id !== a?.id)
    if (!a || !b || a.id === b.id) {
      root.innerHTML =
        empty('原方案已不存在或重复，请重新选择。') +
        link('compare', '重新选择')
      return
    }
    const picker = (name, left, right) =>
      `<label>${name}<select>${saved.map((e, i) => `<option value="${e.id}" ${e.id === left.id ? 'selected' : ''} ${e.id === right.id ? 'disabled' : ''}>${i + 1}. ${esc(e.name)} · ${when(e.created)}</option>`).join('')}</select></label>`
    const url = (l, r) => 'compare/' + l + '/' + r
    const diff = await api('lab/saved/' + a.id + '/compare/' + b.id)
    if (!root.isConnected) return
    const warning =
      a.report.digest !== b.report.digest || a.report.rules !== b.report.rules
        ? '两份报告采用的资料或规则不同。可先在历史记录中复评，再按同一版本比较。'
        : ''
    root.innerHTML = `<div class="compare-picks panel box">${picker('原方案', a, b)}${link(url(b.id, a.id), '交换顺序', 'btn soft')}${picker('对照方案', b, a)}</div>
  <div class="compare-pair">${side(a)}${side(b)}</div>
  <section class="panel box">${warning ? `<p class="lab-warn">${warning}</p>` : ''}${comparison(diff, true)}</section>
  ${parts(a, b, fields)}`
    const [left, right] = root.querySelectorAll('select')
    left.onchange = right.onchange = () =>
      (location.hash = url(left.value, right.value))
  } catch (e) {
    root.textContent = e.message
  }
}
