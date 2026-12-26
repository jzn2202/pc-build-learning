import {
  controls,
  readLayout,
  comparison,
  previewChange,
  applyParts,
  historyActions,
} from './layout.js'
import { peak } from './foundations.js'
import { decisionRefs, decisionHistory, planSelection } from './decisions.js'
import {
  $,
  course,
  coursePath,
  state,
  api,
  art,
  esc,
  icon,
  link,
  popup,
  toast,
  when,
} from './shared.js'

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
    `<div class="verdict ${c.status}"><b>${esc(c.title)}<span>${titles[c.status]}</span></b><p>${esc(c.reason)}</p><small>${esc(c.rule)} ${c.lesson ? link('lesson/' + c.lesson, '回到知识点', 'more') : ''} · ${esc(c.sources.map((k) => (k === 'manual' ? '教学规格表' : k)).join(' / ') || '教学题面')}</small></div>`
  return `<section class="panel box">
 <h2>${price.missing.length ? '已知小计' : '整机费用'}</h2>
 <div class="cost">${money(price.fen)}</div>
 <small>${esc(report.date)} · 教学报价</small>
 ${price.missing.length ? `<p class="lab-warn">缺价：${esc(price.missing.join('、'))}</p>` : `<p>${esc(checks.find((c) => c.rule === 'D14.budget').reason)}</p>`}
 ${price.reused?.length ? `<small>复用　${esc(price.reused.join('、'))}</small>` : ''}
 ${price.pending != null && (price.pending !== price.fen || price.net !== price.fen) ? `<small>待付 ${money(price.pending)} · 净支出 ${money(price.net)}</small>` : ''}
 <details><summary>费用明细 · ${price.lines.length} 笔</summary>
 ${price.lines.map((q) => `<div class="row"><span class="grow">${q.models.length > 1 ? '套餐 · ' : ''}${esc(q.models.join(' + '))}<small>${esc(q.day)} · ${esc(q.id)}</small></span>${money(q.fen)}</div>`).join('')}</details></section>
 <section class="panel box"><h2>选配检查</h2>
 <p>${issues.length ? '有 ' + issues.length + ' 项需要处理' : '已检查项未发现冲突'}</p>
 ${issues.map(row).join('')}
 <details><summary>通过或不适用 · ${others.length} 项</summary>${others.map(row).join('')}</details>
 <small class="limits">仅按本题已列条件判断。模拟负载和分数只供练习，请勿作为采购依据。</small>
 ${link(state.current === 'cpu' ? 'lesson/3' : coursePath(), state.current === 'cpu' ? '回看插槽与固件 ' : '返回本课 ' + icon('arrow-right', 15), 'more chapter')}</section>`
}

export function lab() {
  return (
    (state.current === 'cpu'
      ? benchTabs(true)
      : `<div class="library-back">${link(coursePath(), icon('chevron-left', 16) + '返回' + esc(course().name), 'more')}${link('lab', '自由练习', 'more')}</div>`) +
    `<div id="lab" class="stack"><p>正在读取本机教学数据…</p></div>`
  )
}

export async function bindLab(plan = null) {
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
  const exercise = state.current === 'cpu' ? null : course()
  const needs = plan?.value
  const memory = needs && peak(needs)
  const refs = plan ? decisionRefs(version) : {}
  let revision = 0
  function draw() {
    const task = exercise?.practice,
      draftId = plan
        ? 'plan/' + plan.revision + '/' + JSON.stringify(refs)
        : exercise?.id || scenario
    const [name, goal, budget, parts] = task
      ? [task.label, task.description, task.budget, task.parts]
      : plan
        ? [
            '需求单 · 游戏与虚拟机',
            '已带入预算、外设费用和显示目标。更换内存时会复查这份需求单的峰值。更改工作台条件不会改写原需求单，保存和导出方案会包含这份需求单。',
            needs.budget,
            scenarios.graphics[3],
          ]
        : scenarios[scenario]
    if (!drafts.has(draftId))
      drafts.set(
        draftId,
        plan
          ? planSelection(data, needs)
          : {
              parts: { ...parts },
              budget,
              kits: true,
              version,
              ...(task ? { course: exercise.id } : {}),
            },
      )
    const draft = drafts.get(draftId)
    root.innerHTML = `<div class="section"><h1>${task ? esc(exercise.name) + ' · 课后实践' : '整机选配'}</h1><button id="saveLab" class="btn primary" disabled>${icon('save', 17)}保存方案</button></div>
  ${
    task
      ? `<div id="exerciseHint" class="outcome">${exercise.passed ? '已完成本课实践，可再次练习。' : '只需更换本课配件，通过检查后保存方案即可完成实践。'}</div>`
      : plan
        ? `<div class="outcome plan-back">${link('foundations', '返回需求单', 'more')}<span>${esc(needs.game.trim() || '游戏与画质待确认')} · 内存峰值${memory === null ? '待确认' : memory + ' GB'}</span>${link('decisions/cpu', '我的选件单 · ' + Object.keys(refs).length + '/8', 'more')}</div>`
        : `<div class="scenario-list">${Object.entries(scenarios)
            .map(
              ([k, [title]], i) =>
                `<button data-scenario="${k}" aria-pressed="${scenario === k}"><span class="tile">${icon(presets[i], 20)}</span><span>${esc(title)}<small>${['检查显示输出', '比较组合报价', '排查安装冲突', '识别证据缺口'][i]}</small></span></button>`,
            )
            .join('')}</div>`
  }
  <div class="split"><div class="stack">
  <section class="panel box"><div class="section"><h2>${esc(name)}</h2><button id="resetLab" class="more">重置本题</button></div>
  <p>${esc(goal)}</p><small>虚构型号 · R1 教学手册 · 默认 BIOS V3 与单屏 HDMI</small>
  <div class="lab-options"><label>整机预算（元）<input id="labBudget" ${task ? 'disabled' : ''} type="number" required min="0" max="9999999" value="${draft.budget}"></label>
  <label><input type="checkbox" id="labKits" ${task ? 'disabled' : ''} ${draft.kits ? 'checked' : ''}>优先采用更低的套餐价</label></div>
  ${task ? '' : controls(draft, items, fields)}
  ${(task ? [exercise.id, ...kinds.filter((k) => k !== exercise.id)] : kinds)
    .map(
      (k, i) =>
        `<div class="row lab-item">${art(kinds.indexOf(k))}<label for="pick-${k}">${esc(fields[k].name)}</label><select id="pick-${k}" data-kind="${k}" ${task && k !== exercise.id ? 'disabled' : ''}>${k === 'gpu' && exercise?.id !== 'gpu' ? '<option value="">不装独显</option>' : ''}${items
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
  <div class="lab-search" ${task ? 'hidden' : ''}><button class="btn soft" id="findParts" disabled>${icon('search', 16)}查找组合</button><button class="btn" id="trialButton" disabled>试换配件</button><small>可锁定配件，按总价比较方案。刷新前请保存需要回看的方案。</small></div></section>
  <section class="panel box"><h2>${task ? '本课实践记录' : '整机方案记录'}</h2><div id="labSaved"></div></section></div>
  <div class="side" id="labReport" aria-live="polite"></div></div>`
    const box = $('#labReport'),
      save = $('#saveLab'),
      find = $('#findParts')
    const trial = $('#trialButton')
    async function calculate() {
      const req = ++revision
      save.disabled = find.disabled = trial.disabled = true
      if (!$('#labBudget').checkValidity()) {
        box.textContent = '请输入 0 到 9999999 之间的整数预算。'
        return
      }
      draft.budget = Number($('#labBudget').value)
      draft.kits = $('#labKits').checked
      for (const k of kinds)
        if (!task || k === exercise.id)
          draft.parts[k] = $('#pick-' + k).value || null
      if (!task) {
        const error = readLayout(draft)
        if (error) {
          box.textContent = error
          return
        }
      }
      try {
        const result = await api('lab/check', 'POST', draft)
        if (req !== revision || !box.isConnected) return
        box.innerHTML = summary(result)
        if (task && !exercise.passed)
          $('#exerciseHint').textContent = result.passed
            ? '已满足练习条件，保存方案即可完成本课实践。'
            : '请更换本课配件，查看选配检查。保存未通过的方案可供复盘。'
        save.disabled = find.disabled = trial.disabled = false
        trial.onclick = () =>
          previewChange(draft, fields, items, summary, draw, data.gpu_groups)
        find.onclick = () =>
          searchDialog(draft, fields, model, result, draw, draftId)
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
      drafts.delete(draftId)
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
      const savedEntries = exercise
        ? data.saved.filter((e) => e.course === exercise.id)
        : data.saved
      const dest = root.querySelector('#labSaved')
      dest.innerHTML =
        savedEntries
          .map(
            (entry, i) =>
              `<button class="row full" data-entry="${i}"><span class="grow">${esc(entry.name)}<small>${when(entry.created)} · 教学包 v${entry.selection.version}</small></span>${entry.report.price.missing.length ? '缺价 · ' : ''}${money(entry.report.price.fen)} ${icon('chevron-right', 16)}</button>`,
          )
          .join('') || '<p>保存后可对照当时的配件、价格和检查结果。</p>'
      dest.querySelectorAll('[data-entry]').forEach(
        (btn) =>
          (btn.onclick = () => {
            const entry = savedEntries[btn.dataset.entry]
            popup(
              esc(entry.name),
              `<div class="actions"><a class="btn" href="/api/v1/lab/saved/${entry.id}/export" download>导出 JSON</a><button id="reviewSnapshot" class="btn soft">按当前资料复评</button></div>
               <small>教学包 v${entry.selection.version} · 预算 ${money(entry.selection.budget * 100)}</small>
               ${data.saved.length>1?link('compare/'+entry.id,'与另一方案比较'+icon('arrow-right',15),'more chapter'):''}
               ${entry.changes ? comparison(entry.changes) : ''}
               ${decisionHistory(entry)}
               <div class="lab-history">${kinds.map((k) => `<div class="row"><b class="grow">${esc(fields[k].name)}</b>${esc(entry.report.models[k])}${k === 'ram' ? ' × ' + (entry.selection.layout?.ram_sets || 1) + ' 套' : ''}</div>`).join('')}${entry.report.additional ? `<p>第二块盘　${esc(entry.report.additional)}</p>` : ''}${summary(entry.report)}</div>`,
            )
            historyActions(entry, summary, async () => {
              data.saved = (await api('lab')).saved
              if (root.isConnected) list()
            })
          }),
      )
    }
    save.onclick = () => {
      const matching = plan ? decisionRefs(version, draft.parts) : {}
      const omitted = Object.keys(refs).filter((k) => !matching[k])
      popup(
        '保存整机方案',
        `<label>方案名称<input id="labName" maxlength="80" value="${esc(name)} · ${data.saved.length + 1}"></label><p>保存当前选件、预算、教学报价和检查结果。${task ? '只计入当前课程的实践。' : '不计入课程实践。'}</p>${plan ? `<p>随方案保存需求单及 ${Object.keys(matching).length} 项选件记录。${omitted.length ? '已更换' + omitted.map((k) => esc(fields[k].name)).join('、') + '，不附上原型号的理由。' : ''}</p>` : ''}<button class="btn primary full" id="labCommit">确认保存</button>`,
      )
      $('#labCommit').onclick = async (e) => {
        const btn = e.currentTarget
        btn.disabled = true
        try {
          const name = $('#labName').value.trim()
          if (!name) throw Error('请填写方案名称')
          const saved = await api('lab/save', 'POST', {
            ...draft,
            name,
            decision_refs: matching,
          })
          if (exercise && saved.passed) {
            exercise.passed = true
            if (root.isConnected)
              $('#exerciseHint').innerHTML =
                `已完成本课实践。${link(coursePath('tasks'), '查看本课进度', 'more')}`
          }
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

function searchDialog(draft, fields, model, original, redraw, draftId) {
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
       `<label><input type="checkbox" value="${k}" ${$('#pick-' + k).disabled ? 'checked disabled' : k === 'cpu' || (draftId === 'fit' && k === 'case') ? 'checked' : ''}>${name(k)}</label>`,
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
      output.innerHTML = `<p>已查 ${r.checked} / ${r.total} 套。${r.truncated ? '已到检查上限，未覆盖其余组合。' : ''}${first}</p>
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
              const result = await api('lab/preview', 'POST', {
                original: draft,
                proposed,
              })
              if (!el.isConnected || current !== ticket) return
              const preview = el.nextElementSibling
              preview.innerHTML =
                comparison(result.changes) +
                summary(result.report) +
                `<button class="btn primary full" data-apply>采用这套选件</button>`
              preview.querySelector('[data-apply]').onclick = () =>
                applyParts(draft, proposed, redraw)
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
