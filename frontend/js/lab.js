import { $, api, art, esc, icon, link, popup, toast, when } from './shared.js'

const kinds = ['cpu', 'gpu', 'board', 'ram', 'disk', 'psu', 'cooler', 'case']
const titles = {
  pass: '通过',
  fail: '冲突',
  warning: '有条件',
  unknown: '待核实',
  not_applicable: '不适用',
}
const money = (fen) =>
  '¥ ' + (fen / 100).toLocaleString('zh-CN', { maximumFractionDigits: 2 })
const presets = ['monitor', 'pc-case', 'wrench', 'search']
const drafts = new Map()
let scenario = 'office',
  version
export function benchTabs(lab = false) {
  return `<div class="bench-tabs" aria-label="练习类型">${link('bench', icon('cpu', 17) + '旧机升级', lab ? '' : 'chosen')}${link('lab', icon('boxes', 17) + '整机选配', lab ? 'chosen' : '')}</div>`
}

function summary(report) {
  const { price, checks } = report
  const issues = checks.filter(
    (c) => !['pass', 'not_applicable'].includes(c.status),
  )
  const others = checks.filter((c) => !issues.includes(c))
  const row = (c) =>
    `<div class="verdict ${c.status}"><b>${esc(c.title)}<span>${titles[c.status]}</span></b><p>${esc(c.reason)}</p><small>${esc(c.rule)} · ${esc(c.sources.map((k) => (k === 'manual' ? '教学规格表' : k)).join(' / ') || '教学题面')}</small></div>`
  return `<section class="panel box">
 <h2>${price.missing.length ? '已知小计' : '整机费用'}</h2>
 <div class="cost">${money(price.fen)}</div>
 <small>${esc(report.date)} · 教学报价</small>
 ${price.missing.length ? `<p class="lab-warn">缺价：${esc(price.missing.join('、'))}</p>` : `<p>${esc(checks.at(-1).reason)}</p>`}
 <details><summary>费用明细 · ${price.lines.length} 笔</summary>
 ${price.lines.map((q) => `<div class="row"><span class="grow">${q.models.length > 1 ? '套餐 · ' : ''}${esc(q.models.join(' + '))}<small>${esc(q.day)} · ${esc(q.id)}</small></span>${money(q.fen)}</div>`).join('')}</details></section>
 <section class="panel box"><h2>选配检查</h2>
 <p>${issues.length ? '有 ' + issues.length + ' 项需要处理' : '已检查项未发现冲突'}</p>
 ${issues.map(row).join('')}
 <details><summary>通过或不适用 · ${others.length} 项</summary>${others.map(row).join('')}</details>
 <small class="limits">只检查列出的项目，未验证通道共享、实际性能、噪声及全部安装条件。结果仅供练习。</small>
 ${link('lesson/3', '回看插槽与固件 ' + icon('arrow-right', 15), 'more chapter')}</section>`
}

export function lab() {
  return (
    benchTabs(true) +
    `<div id="lab" class="stack"><p>正在读取本机教学数据…</p></div>`
  )
}

export async function bindLab() {
  const root = $('#lab')
  let data
  try {
    data = await api('lab')
  } catch (e) {
    root.textContent = e.message
    return
  }
  if (!root.isConnected) return
  if (version !== data.version) {
    drafts.clear()
    version = data.version
  }
  const { fields, items, scenarios } = data
  const model = (id) => items.find((i) => i.id === id)
  let revision = 0
  function draw() {
    const [name, goal, budget, parts] = scenarios[scenario]
    if (!drafts.has(scenario))
      drafts.set(scenario, { parts: { ...parts }, budget, kits: true, version })
    const draft = drafts.get(scenario)
    root.innerHTML = `<div class="section"><h1>整机选配</h1><button id="saveLab" class="btn primary" disabled>${icon('save', 17)}保存方案</button></div>
  <div class="scenario-list">${Object.entries(scenarios)
    .map(
      ([k, [title]], i) =>
        `<button data-scenario="${k}" aria-pressed="${scenario === k}"><span class="tile">${icon(presets[i], 20)}</span><span>${esc(title)}<small>${['检查显示输出', '比较组合报价', '排查安装冲突', '识别证据缺口'][i]}</small></span></button>`,
    )
    .join('')}</div>
  <div class="split"><div class="stack">
  <section class="panel box"><div class="section"><h2>${esc(name)}</h2><button id="resetLab" class="more">重置本题</button></div>
  <p>${esc(goal)}</p><small>虚构型号 · BIOS V3 · 标准风冷布局 · 单屏 HDMI 直连</small>
  <div class="lab-options"><label>整机预算（元）<input id="labBudget" type="number" required min="0" max="9999999" value="${draft.budget}"></label>
  <label><input type="checkbox" id="labKits" ${draft.kits ? 'checked' : ''}>优先采用更低的套餐价</label></div>
  ${kinds
    .map(
      (k, i) =>
        `<div class="row lab-item">${art(i)}<label for="pick-${k}">${esc(fields[k].name)}</label><select id="pick-${k}" data-kind="${k}">${k === 'gpu' ? '<option value="">不装独显</option>' : ''}${items
          .filter((v) => v.category === k)
          .map(
            (v) =>
              `<option value="${v.id}" ${draft.parts[k] === v.id ? 'selected' : ''}>${esc(v.model)}</option>`,
          )
          .join(
            '',
          )}</select><button data-info="${k}" class="more">规格</button></div>`,
    )
    .join('')}
  <div class="lab-search"><button class="btn soft" id="findParts" disabled>${icon('search', 16)}查找组合</button><small>可锁定配件，按总价比较方案。刷新前请保存需要回看的方案。</small></div></section>
  <section class="panel box"><h2>整机方案记录</h2><div id="labSaved"></div></section></div>
  <div class="side" id="labReport" aria-live="polite"></div></div>`
    const box = $('#labReport'),
      save = $('#saveLab'),
      find = $('#findParts')
    async function calculate() {
      const req = ++revision
      save.disabled = find.disabled = true
      if (!$('#labBudget').checkValidity()) {
        box.textContent = '请输入 0 到 9999999 之间的整数预算。'
        return
      }
      draft.budget = Number($('#labBudget').value)
      draft.kits = $('#labKits').checked
      for (const k of kinds) draft.parts[k] = $('#pick-' + k).value || null
      try {
        const result = await api('lab/check', 'POST', draft)
        if (req !== revision || !box.isConnected) return
        box.innerHTML = summary(result)
        save.disabled = find.disabled = false
        find.onclick = () => searchDialog(draft, fields, model, result, draw)
      } catch (e) {
        if (req === revision) box.textContent = e.message
      }
    }
    root
      .querySelectorAll('select,input')
      .forEach((el) => (el.oninput = calculate))
    root.querySelectorAll('[data-scenario]').forEach(
      (el) =>
        (el.onclick = () => {
          scenario = el.dataset.scenario
          draw()
        }),
    )
    $('#resetLab').onclick = () => {
      drafts.delete(scenario)
      draw()
    }
    root.querySelectorAll('[data-info]').forEach(
      (btn) =>
        (btn.onclick = () => {
          const k = btn.dataset.info,
            item = model(draft.parts[k])
          if (!item) {
            popup(
              '核显方案',
              '<p>不安装独显，显示器接到主板。请检查处理器核显和主板输出。</p>',
            )
            return
          }
          popup(
            esc(item.model),
            `<small>${esc(item.part)} · ${esc(item.revision)} · 教学数据 v${version}</small>
    ${Object.entries(item.specs)
      .map(
        ([key, v]) =>
          `<div class="row"><b class="grow">${esc(fields[k].fields[key].label)}</b><span>${v.status === 'given' ? esc(typeof v.value === 'boolean' ? (v.value ? '是' : '否') : v.value) + ' ' + esc(v.unit) : '待核实'}<small>${esc(v.source)} · ${esc(v.checked)}</small></span></div>`,
      )
      .join('')}
    <small>${esc(
      data.sources
        .filter((s) => Object.values(item.specs).some((v) => v.source === s.id))
        .map((v) => v.id + ' · ' + v.location)
        .join(' / '),
    )}</small>`,
          )
        }),
    )
    function list() {
      const dest = root.querySelector('#labSaved')
      dest.innerHTML =
        data.saved
          .map(
            (entry, i) =>
              `<button class="row full" data-entry="${i}"><span class="grow">${esc(entry.name)}<small>${when(entry.created)} · 教学包 v${entry.selection.version}</small></span>${entry.report.price.missing.length ? '缺价 · ' : ''}${money(entry.report.price.fen)} ${icon('chevron-right', 16)}</button>`,
          )
          .join('') || '<p>保存后可对照当时的配件、价格和检查结果。</p>'
      dest.querySelectorAll('[data-entry]').forEach(
        (btn) =>
          (btn.onclick = () => {
            const entry = data.saved[btn.dataset.entry]
            popup(
              esc(entry.name),
              `<div class="lab-history">${kinds.map((k) => `<div class="row"><b class="grow">${esc(fields[k].name)}</b>${esc(entry.report.models[k])}</div>`).join('')}${summary(entry.report)}</div>`,
            )
          }),
      )
    }
    save.onclick = () => {
      popup(
        '保存整机方案',
        `<label>方案名称<input id="labName" maxlength="80" value="${esc(name)} · ${data.saved.length + 1}"></label><p>保存当前选件、预算、教学报价和检查结果。不会改变 CPU 课程任务。</p><button class="btn primary full" id="labCommit">确认保存</button>`,
      )
      $('#labCommit').onclick = async (e) => {
        const btn = e.currentTarget
        btn.disabled = true
        try {
          const name = $('#labName').value.trim()
          if (!name) throw Error('请填写方案名称')
          await api('lab/save', 'POST', { ...draft, name })
          data.saved = (await api('lab')).saved
          if (btn.isConnected) {
            $('#modal').close()
            list()
            toast('已保存到整机方案记录')
          }
        } catch (e) {
          toast(e.message, true)
          btn.disabled = false
        }
      }
    }
    list()
    calculate()
  }
  draw()
}

function searchDialog(draft, fields, model, original, redraw) {
  const name = (k) => esc(fields[k].name)
  const details = (counts) =>
    Object.entries(counts)
      .map(([k, v]) => esc(k) + ' ' + v)
      .join('、') || '无'
  popup(
    '查找组合',
    `<p>仅比较当前教学包，保持${draft.parts.gpu ? '独显' : '核显'}方案。勾选本次搜索要保留的配件。</p>
 <div class="lab-locks">${kinds
   .filter((k) => draft.parts[k])
   .map(
     (k) =>
       `<label><input type="checkbox" value="${k}" ${k === 'cpu' || (scenario === 'fit' && k === 'case') ? 'checked' : ''}>${name(k)}</label>`,
   )
   .join('')}</div>
 <button id="runSearch" class="btn primary full">查找并比较</button><div class="lab-found" aria-live="polite"></div>`,
  )
  const run = $('#runSearch'),
    output = $('.lab-found')
  let ticket = 0
  const locks = [...document.querySelectorAll('.lab-locks input')]
  for (const lock of locks)
    lock.onchange = () => {
      ticket++
      output.textContent = '锁定条件已更改，请重新查找。'
      run.disabled = false
    }
  run.onclick = async () => {
    const current = ++ticket
    run.disabled = true
    output.textContent = '正在逐套检查…'
    try {
      const locked = locks.filter((el) => el.checked).map((el) => el.value)
      const r = await api('lab/search', 'POST', { ...draft, locked })
      if (current !== ticket || !run.isConnected) return
      const first =
        r.minimum === null
          ? '未找到费用完整且已检查项无冲突的组合。'
          : `已检查范围最低 ${money(r.minimum)}，${r.gap ? '超预算 ' + money(r.gap) : '预算内 ' + r.within + ' 套（含符合条件的当前方案）'}。`
      output.innerHTML = `<p>已查 ${r.checked} / ${r.total} 套。${first}</p>
   <small>仅按本练习的检查项筛选，按费用从低到高最多列出三套替换方案。未覆盖实际性能和全部安装条件。</small>
   <details><summary>冲突与待查</summary><p>冲突项次数 · ${details(r.conflicts)}</p><p>待查项次数 · ${details(r.unknown)}。补齐资料可能改变结果。</p></details>
   ${r.options
     .map(
       (
         o,
         i,
       ) => `<div class="lab-candidate"><div class="section"><b>${money(o.fen)}</b><small>${o.delta === null ? '原方案缺价，无法比较' : (o.delta > 0 ? '增加 ' : o.delta < 0 ? '减少 ' : '差额 ') + money(Math.abs(o.delta))}</small></div>
    ${o.changed.map((k) => `<p>${name(k)}　${esc(model(draft.parts[k]).model)} → ${esc(model(o.parts[k]).model)}</p>`).join('')}
    <button data-use="${i}" class="btn soft">预览检查结果</button><div></div></div>`,
     )
     .join('')}`
      output.querySelectorAll('[data-use]').forEach(
        (el) =>
          (el.onclick = async () => {
            const proposal = r.options[el.dataset.use]
            const proposed = { ...draft, parts: proposal.parts }
            el.disabled = true
            try {
              const next = await api('lab/check', 'POST', proposed)
              if (!el.isConnected || current !== ticket) return
              const removed = original.price.lines.filter(
                (q) =>
                  q.models.length > 1 &&
                  !next.price.lines.some((n) => n.id === q.id),
              )
              const preview = el.nextElementSibling
              preview.innerHTML = `${removed.length ? '<p>原套餐失效，已重新计价。</p>' : ''}${summary(next)}<button class="btn primary full" data-apply>采用这套选件</button>`
              preview.querySelector('[data-apply]').onclick = () => {
                draft.parts = { ...proposal.parts }
                $('#modal').close()
                redraw()
              }
              el.hidden = true
              preview.scrollIntoView({ block: 'nearest' })
            } catch (e) {
              toast(e.message, true)
              el.disabled = false
            }
          }),
      )
    } catch (e) {
      output.textContent = e.message
    } finally {
      run.disabled = false
    }
  }
}
