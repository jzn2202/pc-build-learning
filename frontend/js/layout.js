import { reportText, $, api, esc, icon, popup, toast } from './shared.js'

const groups = [
  [
    '安装布局',
    '存储共享、扩展槽和机箱空间',
    [
      ['ram_sets', '内存套数', 1, 4],
      ['target_speed', '目标 MT/s（0 表示不指定）', 0, 10000],
      ['second', 'M.2 B 槽', 'disk'],
      [
        'sata',
        '已有 SATA 盘',
        {
          none: '无',
          SATA1: '接 SATA 1',
          SATA2: '接 SATA 2',
          both: '两个口各一块',
        },
      ],
      [
        'sharing',
        '共享表',
        { known: 'B 槽占用时 SATA 2 停用', unknown: '缺少手册' },
      ],
      [
        'expansion',
        '已有扩展卡',
        { none: '无', slot2: '第 2 位', slot4: '第 4 位' },
      ],
      ['rack', '硬盘架', { yes: '保留', no: '移除' }],
      [
        'front',
        '前置 USB-C',
        { none: '不需要', usb: '可选', required: '必需' },
      ],
      ['fans', '机箱风扇数量', 0, 8],
      ['bios', '主板固件', { V3: 'V3', V2: 'V2', V1: 'V1', unknown: '待确认' }],
      [
        'radiator',
        '前置冷排占用',
        {
          none: '无额外占用',
          unknown: '安装后净空待查',
          measured: '按安装后的净空核对',
        },
      ],
      ['net_mm', '装好后净空（mm）', 0, 1000],
    ],
  ],
  [
    '用途与证据',
    '显示、软件环境和并发负载',
    [
      [
        'workload',
        '用途',
        {
          general: '仅安装与费用',
          office: '日常办公',
          gaming: '游戏帧率',
          render: '渲染负载',
          vm: '虚拟机',
          inference: '本地推理',
        },
      ],
      ['sessions', '并发任务数', 1, 8],
      [
        'software',
        '软件支持资料',
        {
          verified: '预设已确认',
          disputed: '同版本资料冲突',
          unknown: '缺少支持表',
        },
      ],
      [
        'monitor',
        '显示链路',
        {
          '1080p60': '单屏 1080p60',
          '1440p144': '单屏 1440p144',
          unknown: '条件待查',
        },
      ],
      ['quiet', '静音要求', { no: '不指定', yes: '需要噪声实测' }],
    ],
  ],
  [
    '采购范围',
    '复用配件、外设与已付费用',
    [
      [
        'included',
        '处理器随附散热器',
        {
          separate: '单独购买',
          unknown: '是否随附待核实',
          confirmed: '预设已确认随附',
        },
      ],
      ['peripherals', '外设（元）', 0, 999999],
      ['shipping', '运费与服务费（元）', 0, 999999],
      ['paid', '已付款（元）', 0, 999999],
      ['sold', '转售已到账（元）', 0, 999999],
    ],
  ],
]
export function controls(draft, items, fields) {
  const l = (draft.layout ||= { reused: {}, fans: 1 })
  function input([key, label, kind, max]) {
    if (typeof kind === 'number')
      return `<label>${label}<input type="number" data-layout="${key}" value="${l[key] ?? kind}" min="${kind}" max="${max}" required></label>`
    const options =
      kind === 'disk'
        ? {
            '': '不加第二块盘',
            ...Object.fromEntries(
              items
                .filter((x) => x.category === 'disk')
                .map((x) => [x.id, x.model]),
            ),
          }
        : kind
    let selected = l[key]
    if (typeof selected === 'boolean') selected = selected ? 'yes' : 'no'
    return `<label>${label}<select data-layout="${key}">${Object.entries(
      options,
    )
      .map(
        ([k, v]) =>
          `<option value="${esc(k)}" ${k === selected ? 'selected' : ''}>${esc(v)}</option>`,
      )
      .join('')}</select></label>`
  }
  return `<div class="layout-groups">${groups
    .map(
      (
        [name, sub, fieldsList],
        i,
      ) => `<details><summary>${icon('chevron-right', 15)}${name}<small>${sub}</small></summary>
 <div class="layout-grid">${fieldsList.map(input).join('')}</div>
 ${
   i === 2
     ? `<small>复用勾选的已有配件，本次不计价且不替换。内存只复用一套，硬盘只复用第一块。</small>
 <div class="reuse-list">${Object.keys(fields)
   .map(
     (k) =>
       `<label><input data-reuse="${k}" type="checkbox" ${l.reused[k] ? 'checked' : ''}>${esc(fields[k].name)}</label>`,
   )
   .join('')}</div>`
     : ''
 }</details>`,
    )
    .join('')}</div>`
}

export function readLayout(draft) {
  const l = draft.layout
  for (const el of document.querySelectorAll('[data-layout]')) {
    const key = el.dataset.layout
    const inactive =
      (key === 'net_mm' && l.radiator !== 'measured') ||
      (['sessions', 'software'].includes(key) &&
        !['vm', 'inference'].includes(l.workload))
    el.disabled = inactive
    if (!el.checkValidity()) return '请检查输入的数值范围。'
    l[key] =
      el.type === 'number'
        ? Number(el.value)
        : el.value === 'yes'
          ? true
          : el.value === 'no'
            ? false
            : el.value || null
  }
  if (l.radiator === 'measured' && !l.net_mm) return '请填写安装后的显卡净空。'
  for (const el of document.querySelectorAll('[data-reuse]')) {
    const k = el.dataset.reuse
    el.disabled = !draft.parts[k]
    const included = ['cpu', 'cooler'].includes(k) && l.included === 'confirmed'
    el.disabled = el.disabled || (included && !el.checked)
    $('#pick-' + k).disabled = el.checked || included
    if (el.checked) l.reused[k] = draft.parts[k]
    else delete l.reused[k]
  }
  return ''
}

const status = {
  pass: '通过',
  fail: '冲突',
  warning: '有条件',
  unknown: '待查',
  not_applicable: '不适用',
}
const money = (fen) =>
  '¥ ' + (fen / 100).toLocaleString('zh-CN', { maximumFractionDigits: 2 })
export function comparison(diff, historical = false) {
  const { checks, delta, bundles } = diff
  return `<section class="impact"><h3>变化对照</h3><p>${delta === null ? '存在缺价项，不计算差额' : delta === 0 ? '总额不变' : (delta > 0 ? '增加 ' : '减少 ') + money(Math.abs(delta))}</p>
 ${bundles.length ? (historical ? '<p>两次核价采用的套餐不同。</p>' : '<p>原套餐失效，已重新计价。</p>') : ''}
 ${checks.map((c) => `<details><summary>${reportText(c.title)} · ${c.before === c.after ? '条件变化' : (status[c.before] || '未检查') + ' → ' + (status[c.after] || '未检查')}</summary><p>原来　${reportText(c.previous || '未检查')}</p><p>现在　${reportText(c.reason || '未检查')}</p></details>`).join('') || '<small>检查项没有变化。</small>'}</section>`
}

export function previewChange(draft, fields, items, summary, draw, gpuGroups) {
  const options = Object.keys(fields).filter((k) => !$('#pick-' + k).disabled)
  if (!options.length) return toast('请先取消至少一个复用项。')
  popup(
    '试换一件配件',
    `<div class="layout-grid"><label>配件<select id="trialKind">${options.map((k) => `<option value="${k}">${esc(fields[k].name)}</option>`).join('')}</select></label>
 <label>新型号<select id="trialItem"></select></label></div><div id="chipList"></div><div id="trialReport" aria-live="polite"></div>`,
  )
  const kind = $('#trialKind'),
    item = $('#trialItem'),
    out = $('#trialReport')
  let counter = 0
  kind.onchange = () => {
    const pool = items.filter((i) => i.category === kind.value)
    $('#chipList').innerHTML =
      kind.value === 'gpu'
        ? gpuGroups
            .map(
              (g) =>
                `<details class="audit-row"><summary>${esc(g.chip)} · ${g.items.length} 款板卡 · 仅知芯片时待查</summary>${g.items.map((x) => `<p>${esc(x.name)}　${x.length == null ? '长度待查' : x.length + ' mm'}</p>`).join('')}</details>`,
            )
            .join('')
        : ''
    if (kind.value === 'gpu') pool.push({ id: '', model: '不装独显' })
    item.innerHTML = pool
      .filter((v) => v.id !== (draft.parts[kind.value] || ''))
      .map((v) => `<option value="${v.id}">${esc(v.model)}</option>`)
      .join('')
    item.onchange()
  }
  item.onchange = async () => {
    const n = ++counter
    if (!item.options.length) {
      out.textContent = '没有其他型号'
      return
    }
    const proposed = {
      ...draft,
      parts: { ...draft.parts, [kind.value]: item.value || null },
    }
    out.textContent = '正在复查…'
    try {
      const result = await api('lab/preview', 'POST', {
        original: draft,
        proposed,
      })
      if (n !== counter || !out.isConnected) return
      out.innerHTML =
        comparison(result.changes) +
        `<div class="actions"><button class="btn" data-close>取消</button><button class="btn primary" id="acceptTrial">采用换件</button></div>` +
        summary(result.report)
      $('#acceptTrial').onclick = () => applyParts(draft, proposed, draw)
    } catch (e) {
      if (n === counter) out.textContent = e.message
    }
  }
  kind.onchange()
}

export async function applyParts(draft, proposed, draw) {
  const modal = $('#modal'),
    view = modal.querySelector('button')
  try {
    await api('lab/check', 'POST', proposed)
    if (!view.isConnected || !modal.open) return
    draft.parts = { ...proposed.parts }
    modal.close()
    draw()
  } catch (e) {
    toast(e.message, true)
  }
}

export function historyActions(entry, summary, refresh) {
  const action = $('#reviewSnapshot')
  action.onclick = async () => {
    action.disabled = true
    try {
      const ticket = await api('lab/saved/' + entry.id + '/preview', 'POST', {})
      if (!action.isConnected) return
      popup(
        '按当前资料复评',
        `<p>示例包 v${entry.selection.version} → v${ticket.version}。原案保持不变。</p>
   ${comparison(ticket.changes)}<button id="commitReview" class="btn primary full">另存复评版本</button>${summary(ticket.report)}`,
      )
      $('#commitReview').onclick = async (e) => {
        const btn = e.currentTarget
        btn.disabled = true
        try {
          const { preview, base, sha256 } = ticket
          await api('lab/recheck', 'POST', { preview, base, sha256 })
          await refresh()
          if (btn.isConnected) $('#modal').close()
          toast('复评版本已保存')
        } catch (err) {
          toast(err.message, true)
        }
      }
    } catch (e) {
      toast(e.message, true)
      action.disabled = false
    }
  }
}
