import { $, api, heading, esc, link, popup, toast } from './shared.js'
export const fmt = (v) =>
  v == null ? '待核价' : '¥' + (v / 100).toLocaleString('zh-CN')
export const option = (k, v, active) =>
  `<option value="${esc(k)}" ${active ? 'selected' : ''}>${esc(v)}</option>`
export const ref = (url, label) =>
  /^https:\/\//.test(url)
    ? `<a class="more" target="_blank" rel="noopener noreferrer" href="${esc(url)}">${esc(label)} ↗</a>`
    : ''
import { priceEditor, offers } from './market.js'
import { toggleFavorite, correction } from './devices.js'
export const labels = {
  arch: '架构',
  socket: '插槽',
  core: '核心',
  threads: '线程',
  igpu: '核显',
  types: '内存类型',
  tdp: 'TDP (W)',
  ppt: 'PPT (W)',
  length: '长度 mm',
  width: '宽度 mm',
  thickness: '厚度 mm',
  pins: '供电针数',
  watts: '额定 W',
  recommend: '建议电源 W',
  slot: '占槽',
  slots: '槽位',
  chip: '芯片',
  gb: '容量 GB',
  eps: 'CPU 供电组数',
  pin8: '6+2 针',
  pin16: '16 针',
  form: '规格',
  ddr: '代际',
  height: '高度 mm',
  modules: '条数',
  m2: 'M.2 数',
  nvme: 'PCIe 2280',
  maxgb: '容量上限 GB',
  eff: '认证',
  mount: '扣具',
  interface: '接口',
  speed: '速率 MT/s',
  default: '默认 MT/s',
  maxair: '塔高上限 mm',
  maxgpu: '参考限长 mm',
  limits: '各布局限长 mm',
  boards: '板型',
  power: '供电头',
}
export function facts(i) {
  const p = i.reference
  return `<h3>${esc(i.name)}</h3><p>${esc(i.part)} · ${esc(i.note)}</p>${Object.entries(
    i.spec,
  )
    .map(
      ([k, v]) =>
        `<div class="real-pair"><span>${labels[k] || esc(k)}</span><b>${esc(Array.isArray(v) ? v.join('、') : typeof v === 'object' ? JSON.stringify(v) : v)}</b></div>`,
    )
    .join('')}
 <p>${ref(i.source, '原始资料')} ${ref(i.vendor, '上游登记网址')}</p>
 ${i.proof ? `<p>${ref(i.proof[0], '厂商核对')} · ${esc(i.proof[1])}</p>` : ''}
 ${p ? `<p>${ref(p[3], '历史参考')} · ${p[1]} · ${fmt(p[0])} · ${esc(p[2])}，不计入采购。</p>` : ''}`
}
export function reportView(r) {
  const count = r.checks.filter((v) => v.status === '冲突').length
  return `<div class="real-pair"><b>${r.total == null ? '已知小计' : '采购总额'}</b><strong>${fmt(r.subtotal)}</strong></div>
 <p>${r.day} · ${count} 项冲突 · ${r.checks.filter((v) => v.status === '待核实').length} 项待核实</p>
 ${r.missing.length ? `<p>缺价 · ${r.missing.map((k) => esc(r.items[k].part)).join('、')}</p>` : ''}
 ${[...r.checks]
   .sort(
     (a, b) =>
       ['冲突', '待核实', '满足'].indexOf(a.status) -
       ['冲突', '待核实', '满足'].indexOf(b.status),
   )
   .map(
     (v) =>
       `<div class="real-check"><b>${esc(v.rule)}</b> <span class="result-${esc(v.status)}">${esc(v.status)}</span><small>${esc(v.reason)} ${v.rule === '固件' ? ref(r.support, '支持表') : ''}</small></div>`,
   )
   .join('')}`
}
export function rig() {
  return (
    heading(
      '实物装机',
      '从用途预设开始，替换配件并核对资料。预算是可调整的目标，结果仅供初筛。',
      link('lab', '模拟工作台'),
    ) + '<div id="real">正在读取本机目录…</div>'
  )
}
import {
  rigTools,
  toolbar,
  draftWriter,
  printReport,
  decode,
} from './rigtools.js'
export function bindRig() {
  let writer
  const ready = initialize((w) => (writer = w))
  return async () => {
    await ready
    await writer?.flush()
  }
}
async function initialize(setWriter) {
  const root = $('#real')
  try {
    const data = await api('real')
    let market = await api('market')
    const desk = await api('desk')
    const writer = draftWriter(desk, root)
    setWriter(writer)
    const actions = rigTools(data, desk, () => plan, start)
    if (!root.isConnected) return
    const { items, kinds, presets } = data
    let plan,
      seq = 0
    const byKind = (k) => Object.values(items).filter((i) => i.kind === k)
    const list = (k, filter = '') =>
      (k === 'gpu' ? option('', '不装独显', !plan.parts.gpu) : '') +
      byKind(k)
        .filter(
          (i) =>
            i.id === plan.parts[k] ||
            [i.name, i.part, i.brand, JSON.stringify(i.spec)]
              .join(' ')
              .normalize('NFKC')
              .toLowerCase()
              .replaceAll(' ', '')
              .includes(
                filter.normalize('NFKC').toLowerCase().replaceAll(' ', ''),
              ),
        )
        .map((i) =>
          option(i.id, i.name + ' · ' + i.part, plan.parts[k] === i.id),
        )
        .join('')
    function favorites() {
      for (const b of root.querySelectorAll('[data-favorite]')) {
        const id = plan.parts[b.dataset.favorite]
        b.disabled = !id
        b.textContent = desk.favorites[0]?.value.ids.includes(id)
          ? '取消收藏'
          : '收藏'
      }
    }
    function draw() {
      root.innerHTML = `<div class="real-tabs">${presets.map((v, k) => `<button class="btn ${plan.name === v.name ? 'primary' : 'soft'}" data-start="${k}">${v.name}</button>`).join('')}</div>
 ${toolbar()}<div class="real-columns"><div class="stack">
 <section class="panel box"><div class="section"><h2>用途与预算</h2><button class="more" id="scores">同组实测 ↗</button></div>
 <div class="real-fields">${[
   ['name', '方案名'],
   ['budget', '采购预算（元）'],
   ['need', '任务内存 GB'],
   ['vram', '独显需求 GB'],
   ['bios', '当前 BIOS'],
   ['extras', '外设与费用（元）'],
   ['trays', '硬盘架数量'],
 ]
   .map(
     ([k, v]) =>
       `<label>${v}<input data-prop="${k}" ${['name', 'bios'].includes(k) ? 'maxlength="100"' : 'type="number" min="0" step="1"'} value="${esc(plan[k])}"></label>`,
   )
   .join('')}
 <label>机箱布局<select data-prop="layout">${Object.entries({
   ...data.layouts,
   other: '其他或未知',
 })
   .map(([k, v]) => option(k, v, k === plan.layout))
   .join('')}</select></label></div>
 <label>用途与待查条件<input data-prop="goal" maxlength="160" value="${esc(plan.goal)}"></label></section>
 <section class="panel box"><h2>整机选件</h2><p>${Object.keys(items).length} 个型号 · 上游目录与厂商核对范围见每项资料</p>
 <input id="rigFilter" placeholder="筛选候选型号、品牌、料号或规格，保留当前选项" aria-label="筛选候选">
 ${Object.entries(kinds)
   .map(
     ([k, title]) =>
       `<div class="real-row"><div class="real-pair"><b>${title} · ${byKind(k).length}</b><button class="more" data-spec="${k}">规格与来源</button></div><select aria-label="${title}" data-kind="${k}">${list(k)}</select><div class="real-flags"><label><input type="checkbox" data-reuse="${k}" ${plan.reused.includes(k) ? 'checked' : ''}> 复用</label><label><input type="checkbox" data-lock="${k}" ${plan.locked.includes(k) ? 'checked' : ''}> 锁定</label><button class="more" data-favorite="${k}">收藏</button><button class="more" data-pick="${k}">暂存候选</button><button class="more" data-price="${k}">记报价</button><span id="price-${k}"></span></div></div>`,
   )
   .join('')}
 <label>选择理由<textarea data-prop="reason" maxlength="2000">${esc(plan.reason)}</textarea></label>
 <div class="actions"><button id="saveRig" class="btn primary">保存实物方案</button>${link('settings', '管理资料')}</div></section>
 <section class="panel box" id="realHistory"><h2>实物方案记录</h2>${data.history.map((v, n) => `<div class="real-row"><b>${esc(v.value.plan.name)}</b> · ${fmt(v.value.report.total)}<small> · ${esc(v.id.slice(-8))} ${v.value.plan.parent ? ' ← ' + esc(v.value.plan.parent.slice(-8)) : ''}</small><div class="actions"><button class="btn" data-show="${n}">查看快照</button><button class="btn" data-print="${n}">打印</button><button class="btn" data-copy="${n}">复制修改</button></div></div>`).join('') || '<p>保存后在这里查看</p>'}</section></div>
 <aside class="panel box real-report"><h2>装机检查</h2><div id="realReport" aria-live="polite"></div></aside></div>
 <p>目录选编自 ${esc(data.credit)} · ${ref(data.license, 'CC BY-NC-SA 4.0')} · 非商业用途 · 已筛选、规范化，剔除图片和报价。厂商核对字段另列。</p>`
      refresh()
    }
    function start(template, initial = false) {
      plan = {
        layout: 'fan',
        trays: 1,
        locked: [],
        reused: [],
        reason: '',
        extras: 0,
        bios: '',
        ...structuredClone(template),
      }
      draw()
      if (!initial) writer.save(plan)
      else if (desk.draft.length)
        $('#draftStatus').textContent = '已恢复本机草稿'
    }
    async function refresh() {
      favorites()
      const id = ++seq
      const out = $('#realReport')
      out.textContent = '正在核对…'
      try {
        const r = await api('real/check', 'POST', plan)
        if (id !== seq || !out.isConnected) return
        out.innerHTML = reportView(r)
        for (const k in kinds) {
          $('#price-' + k).textContent = !plan.parts[k]
            ? '未安装'
            : plan.reused.includes(k)
              ? '已复用'
              : fmt(r.lines[k]?.fen)
          root.querySelector('[data-kind="' + k + '"]').disabled =
            plan.reused.includes(k) || plan.locked.includes(k)
        }
      } catch (e) {
        out.textContent = e.message
      }
    }
    root.oninput = (e) => {
      const t = e.target,
        { prop, kind, reuse, lock } = t.dataset
      if (t.id === 'rigFilter') {
        root
          .querySelectorAll('[data-kind]')
          .forEach((s) => (s.innerHTML = list(s.dataset.kind, t.value)))
        return
      }
      if (prop) plan[prop] = t.type === 'number' ? Number(t.value) : t.value
      else if (kind) plan.parts[kind] = t.value || null
      else if (reuse || lock) {
        const a = reuse ? 'reused' : 'locked'
        plan[a] = plan[a].filter((k) => k !== (reuse || lock))
        if (t.checked) plan[a].push(reuse || lock)
      } else return
      writer.save(plan)
      refresh()
    }
    root.onclick = async (e) => {
      const t = e.target.closest('button')
      if (!t) return
      if (Object.hasOwn(actions, t.id)) return actions[t.id]()
      if (t.dataset.favorite) {
        await toggleFavorite(desk, plan.parts[t.dataset.favorite])
        return favorites()
      }
      if (t.dataset.pick) return actions.toggle(plan.parts[t.dataset.pick])
      if (t.dataset.print != null)
        return printReport(data.history[t.dataset.print], data)
      const { start: n, spec, show, copy } = t.dataset
      if (n != null) start(presets[n])
      if (t.dataset.price) {
        const i = items[plan.parts[t.dataset.price]]
        if (!i) return toast('未安装该配件')
        priceEditor(i, market, async () => {
          market = await api('market')
          data.digest = market.digest
          if (root.isConnected) refresh()
          toast('报价已保存')
        })
      }
      if (spec) {
        const i = items[plan.parts[spec]]
        popup(
          '产品资料',
          i
            ? correction(desk, i) +
                facts(i) +
                decode(i) +
                offers(i, market.quotes)
            : '未安装独显',
        )
        const quote = $('#modal [data-quote]')
        if (quote)
          quote.onclick = () =>
            root.querySelector('[data-price="' + spec + '"]').click()
      }
      if (copy != null) {
        const r = data.history[copy]
        start({ ...r.value.plan, parent: r.id })
        root.scrollIntoView()
      }
      if (show != null) {
        const { plan: v, report: r } = data.history[show].value
        popup(
          '保存时的实物方案',
          `<h3>${esc(v.name)}</h3><p>${esc(v.goal)} · ${esc(v.reason)}</p><pre>${esc(v.original)}</pre>${Object.values(
            r.items,
          )
            .map(
              (i) =>
                `<details><summary>${esc(i.name)}</summary>${facts(i)}</details>`,
            )
            .join('')}${reportView(r)}`,
        )
      }
      if (t.id === 'scores')
        popup(
          '同组性能参考',
          data.bench
            .map(
              (b) =>
                `<h3>${b.label}</h3><p>${b.note} ${ref(b.url, '条件与原表')}</p>${b.groups
                  .map(
                    ([title, values]) =>
                      `<p>${title}</p>${Object.entries(values)
                        .map(
                          ([k, v]) =>
                            `<div class="real-pair">${k}<b>${v}</b></div><meter style="width:100%" min="0" max="${Math.max(...Object.values(values))}" value="${v}"></meter>`,
                        )
                        .join('')}`,
                  )
                  .join('')}`,
            )
            .join(''),
        )
      if (t.id === 'saveRig') {
        t.disabled = true
        try {
          const v = await api('real/save?digest=' + data.digest, 'POST', plan)
          data.history.unshift(v)
          if (root.isConnected) {
            draw()
            toast('已保存实物方案')
          }
        } catch (e) {
          toast(e.message)
          t.disabled = false
        }
      }
    }
    start(desk.draft[0]?.value || presets[0], true)
  } catch (e) {
    root.textContent = e.message
  }
}
