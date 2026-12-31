import { $, api, esc, popup, toast, tools } from './shared.js'
import { fmt, option, reportView } from './rig.js'
import { models } from './work.js'

export async function put(kind, key, value, revision = 0) {
  return api('desk/' + kind + '/' + key, 'PUT', { value, revision })
}
export const uid = () => 'u-' + crypto.randomUUID()
export function draftWriter(desk, root) {
  let queue = Promise.resolve(),
    rev = desk.draft[0]?.revision || 0,
    blocked = false
  const status = (s) => {
    if (root.isConnected && $('#draftStatus')) $('#draftStatus').textContent = s
  }
  function save(plan) {
    const data = structuredClone(plan)
    status('正在保存…')
    queue = queue.then(async () => {
      if (blocked) return status('草稿冲突 · 请另存需求档案后刷新')
      try {
        const doc = await put('draft', 'current', data, rev)
        desk.draft = [doc]
        rev = doc.revision
        status('本机草稿已保存')
      } catch (e) {
        blocked = e.message.includes('另一页面')
        status(e.message + ' 可另存需求档案。')
      }
    })
  }
  return { save, flush: () => queue }
}
export const toolbar = () =>
  '<section class="panel box real-tabs"><button class="btn soft" id="profiles">需求档案</button><button class="btn soft" id="parseList">识别配置单</button><button class="btn soft" id="shortlist">候选与调查</button><button class="btn soft" id="optimizer">换件建议</button><button class="btn soft" id="realCalc">联动计算</button><button class="btn soft" id="compareReal">比较方案</button><a class="btn" href="#devices">我的设备</a><small id="draftStatus" role="status">修改后自动保存</small></section>'
export function rigTools(data, desk, getPlan, start) {
  const { items, kinds } = data
  const modal = $('#modal')
  const pinned = (k) =>
    getPlan().locked.includes(k) || getPlan().reused.includes(k)
  const use = (v) => {
    modal.close()
    start(v)
  }
  const picks = () => desk.shortlist[0]?.value.ids || []
  const menus = (ids) =>
    ids
      .map((key) => option(key, items[key].name + ' · ' + items[key].part))
      .join('')
  function profiles() {
    popup(
      '需求档案',
      `<label>档案名称<input id="profileName" maxlength="100" value="${esc(getPlan().name)}"></label><button id="addProfile" class="btn primary">另存当前需求与选件</button><p>切换会替换当前草稿，档案保留原始内容。</p>${desk.profile.map((v, n) => `<div class="real-pair real-row"><b>${esc(v.value.name)} · ${v.value.budget} 元</b><button class="btn" data-profile="${n}">载入档案</button></div>`).join('')}`,
    )
    $('#addProfile').onclick = async () => {
      desk.profile.unshift(
        await put('profile', uid(), {
          ...getPlan(),
          name: $('#profileName').value,
        }),
      )
      profiles()
    }
    modal
      .querySelectorAll('[data-profile]')
      .forEach(
        (b) => (b.onclick = () => use(desk.profile[b.dataset.profile].value)),
      )
  }
  async function toggle(key) {
    if (!key) return toast('请先选择配件')
    const ids = picks().includes(key)
      ? picks().filter((v) => v !== key)
      : [...picks(), key]
    desk.shortlist = [
      await put(
        'shortlist',
        'current',
        { ids },
        desk.shortlist[0]?.revision || 0,
      ),
    ]
    toast(ids.includes(key) ? '已暂存候选' : '已移出候选')
  }
  function shortlist() {
    popup(
      '候选与调查',
      `<h3>暂存候选</h3>${
        picks()
          .map(
            (key) =>
              `<div class="real-row">${esc(items[key].name)}<div class="actions"><button class="btn" data-use="${key}" ${pinned(items[key].kind) ? 'disabled' : ''}>换入</button><button class="btn" data-drop="${key}">移出</button></div></div>`,
          )
          .join('') || '<p>在每个选件下点“暂存候选”，跨页保留。</p>'
      }
  <h3>个人调查卡</h3><textarea id="originalCard" placeholder="库外型号或待核实的原始清单" maxlength="4000"></textarea><input id="cardMemo" placeholder="来源、规格和待查问题" maxlength="2000"><select id="cardLink" aria-label="关联型号">${option('', '暂不关联') + menus(Object.keys(items))}</select><button class="btn" id="createCard">保存调查卡</button>
  ${desk.card.map((c, n) => `<details class="real-row"><summary>${esc(c.value.original.slice(0, 45))}</summary><pre>${esc(c.value.original)}</pre><p>${esc(c.value.memo)}</p><p>${esc(items[c.value.match]?.name || '待查')}</p><button class="btn" data-edit-card="${n}">编辑或关联</button></details>`).join('')}`,
    )
    modal
      .querySelectorAll('[data-use]')
      .forEach((b) => (b.onclick = () => replace(items[b.dataset.use])))
    modal.querySelectorAll('[data-drop]').forEach(
      (b) =>
        (b.onclick = async () => {
          await toggle(b.dataset.drop)
          shortlist()
        }),
    )
    let edit
    modal.querySelectorAll('[data-edit-card]').forEach(
      (b) =>
        (b.onclick = () => {
          edit = desk.card[b.dataset.editCard]
          $('#originalCard').value = edit.value.original
          $('#cardMemo').value = edit.value.memo
          $('#cardLink').value = edit.value.match || ''
          $('#cardMemo').focus()
        }),
    )
    $('#createCard').onclick = async () => {
      const entry = await put(
        'card',
        edit?.id || uid(),
        {
          original: $('#originalCard').value,
          memo: $('#cardMemo').value,
          match: $('#cardLink').value || null,
        },
        edit?.revision || 0,
      )
      desk.card = [entry, ...desk.card.filter((c) => c.id !== entry.id)]
      shortlist()
    }
  }
  function replace(item) {
    const p = getPlan()
    if (pinned(item.kind)) return toast('需先解除该项锁定或复用')
    use({ ...p, parts: { ...p.parts, [item.kind]: item.id } })
  }
  function parse() {
    popup(
      '识别中文配置单',
      `<p>每行一项。保留原文，请手动确认型号。价格、数量仅作提取记录，当前整机每类一件。</p><textarea id="bill" rows="6" maxlength="4000" placeholder="处理器 Ryzen 7 9700X 价格 1600 元">${esc(getPlan().original || '')}</textarea><div class="actions"><button class="btn" id="readBill">逐行预览</button><button class="btn" data-close>取消</button></div><div id="parsed"></div>`,
    )
    $('#readBill').onclick = () => {
      const raw = $('#bill').value
      const rows = raw
        .split(/\r?\n/)
        .map((v) => v.trim())
        .filter(Boolean)
      if (!rows.length || rows.length > 32) return toast('请输入 1～32 行')
      const norm = (s) => s.normalize('NFKC').toLowerCase().replace(/\s+/g, '')
      const patterns = {
        gpu: /显卡|RTX|GTX|RX\s?\d/i,
        cpu: /处理器|CPU|锐龙|ryzen|酷睿/i,
        psu: /电源|\d+W\b/i,
        cooler: /散热|风冷|水冷|冷排/,
        disk: /固态|硬盘|SSD|NVMe/i,
        board: /主板|B[568]\d0/i,
        ram: /内存|DDR/i,
        case: /机箱/,
      }
      $('#parsed').innerHTML =
        rows
          .map((line, n) => {
            const exact = Object.values(items).filter((i) =>
              [i.name, i.part, i.tag].some(
                (v) => v && norm(v).length >= 4 && norm(line).includes(norm(v)),
              ),
            )
            const k =
              exact[0]?.kind ||
              Object.keys(patterns).find((k) => patterns[k].test(line))
            const money = line.match(
              /(?:[¥￥]|单价|价格)\s*[:：]?\s*(\d+(?:\.\d+)?)|(\d+(?:\.\d+)?)\s*元/,
            )
            const qty = line.match(
              /(?:×|\*|数量[:：]?)\s*(\d+)|(\d+)\s*(?:件|套|个)/,
            )
            const candidates = [
              ...new Set([
                ...exact.map((i) => i.id),
                ...Object.keys(items).filter(
                  (id) => !k || items[id].kind === k,
                ),
                ...Object.keys(items),
              ]),
            ]
            return `<div class="real-row"><b>${esc(line)}</b><p>${k ? kinds[k] : '类别待定'} · 数量 ${qty?.[1] || qty?.[2] || '待查'} · 价格 ${money?.[1] || money?.[2] || '待查'} · ${exact.length ? '候选 ' + exact.length : '请核实型号'}</p><select data-line="${n}" aria-label="第 ${n + 1} 行">${option('', '保留原文，不换件') + menus(candidates)}</select></div>`
          })
          .join('') +
        '<p>选中的配件将替换当前草稿，未选行保留在原文中。</p><div class="actions"><button class="btn primary" id="acceptBill">确认带入</button><button class="btn" id="noteBill">仅存为调查卡</button></div>'
      $('#bill').oninput = () => $('#parsed').replaceChildren()
      $('#noteBill').onclick = async () => {
        desk.card.unshift(
          await put('card', uid(), { original: raw, memo: '清单待核实' }),
        )
        shortlist()
      }
      $('#acceptBill').onclick = () => {
        const next = structuredClone(getPlan()),
          seen = new Set()
        for (const el of modal.querySelectorAll('[data-line]')) {
          if (!el.value) continue
          const i = items[el.value]
          if (pinned(i.kind) || seen.has(i.kind))
            return toast('重复、锁定或复用的类别不能替换')
          next.parts[i.kind] = i.id
          seen.add(i.kind)
        }
        next.original = raw
        use(next)
      }
    }
  }
  function search() {
    popup(
      '换件建议',
      '<p>每次只换一个未锁定的新购件，保留显示路径。按可核价优先，缺价和待核实项不能视为整机通过。</p><select id="mode" aria-label="优化目标"><option value="cost">优先降低采购成本</option><option value="ram">按内存容量筛选</option><option value="gpu">按显存容量筛选</option><option value="disk">按存储容量筛选</option></select><button class="btn" id="runSearch">检查候选</button><div id="options"></div>',
    )
    $('#runSearch').onclick = async () => {
      const out = $('#options')
      const r = await api(
        'real/search?mode=' + $('#mode').value,
        'POST',
        getPlan(),
      )
      out.innerHTML =
        `<p>全品类已查 ${r.checked} 项 · 冲突 ${r.conflict} · 缺价 ${r.missing} · 超预算 ${r.outside} · 预算内 ${r.within}</p>
   <p>${r.minimum == null ? (r.reference == null ? '暂无完整核价候选，预算缺口未知' : '最低已知费用 ' + fmt(r.reference) + '，仍有条件待查，预算缺口未知') : '有完整价格且无已知冲突的单换方案最低 ' + fmt(r.minimum) + '，与预算差额 ' + fmt(r.gap) + '。'} 最多显示 10 项。</p>` +
        r.options
          .map(
            (v) =>
              `<div class="real-row">${esc(items[v.id].name)} · ${fmt(v.cost)} · 待核实 ${v.unknown} 项<button class="btn" data-swap="${v.id}">试换预览</button></div>`,
          )
          .join('')
      out.querySelectorAll('[data-swap]').forEach(
        (b) =>
          (b.onclick = async () => {
            const i = items[b.dataset.swap],
              next = structuredClone(getPlan())
            next.parts[i.kind] = i.id
            const r = await api('real/check', 'POST', next)
            popup(
              '试换 · ' + esc(i.name),
              reportView(r) +
                '<div class="actions"><button data-close class="btn">取消</button><button class="btn primary" id="takeSwap">确认换入</button></div>',
            )
            $('#takeSwap').onclick = () => replace(i)
          }),
      )
    }
  }
  function compare() {
    const list = data.history
    if (list.length < 2) return toast('请先保存两份实物方案')
    const sel = (n) =>
      list
        .map((h, i) => option(i, i + 1 + ' · ' + h.value.plan.name, n === i))
        .join('')
    popup(
      '对照减原案',
      `<label>原案<select id="left">${sel(1)}</select></label><label>对照<select id="right">${sel(0)}</select></label><div id="diff"></div>`,
    )
    const run = () => {
      const [a, b] = [$('#left'), $('#right')].map(
        (el) => list[el.value].value.report,
      )
      $('#diff').innerHTML =
        a === b
          ? '请选择不同方案'
          : `<h3>${a.total == null || b.total == null ? '缺价，无法计算差额' : '差额 ' + fmt(b.total - a.total)}</h3>` +
            Object.entries(kinds)
              .map(
                ([k, label]) =>
                  `<div class="real-row"><b>${label}</b><p>${esc(a.items[k]?.part || '无')} → ${esc(b.items[k]?.part || '无')}</p>${fmt(a.lines[k]?.fen)} → ${fmt(b.lines[k]?.fen)}</div>`,
              )
              .join('') +
            `<p>冲突 ${a.checks.filter((v) => v.status === '冲突').length} → ${b.checks.filter((v) => v.status === '冲突').length}</p>`
    }
    $('#left').onchange = $('#right').onchange = run
    run()
  }
  function calculator() {
    popup(
      '联动计算',
      `<select id="whichCalc" aria-label="选择工具">${tools.map(([n], i) => option(i, n)).join('')}</select><div id="numbers"></div><p id="answer"></p>`,
    )
    const render = () => {
      const p = getPlan(),
        index = Number($('#whichCalc').value)
      const [names, defs, calc] = models[index],
        values = [...defs]
      if (index === 1) {
        values[0] = p.budget
        values[1] = p.extras
      }
      if (index === 2) {
        values[0] = items[p.parts.cpu].spec.tdp ?? ''
        values[1] = p.parts.gpu ? (items[p.parts.gpu].spec.tdp ?? '') : 0
      }
      $('#numbers').innerHTML = names
        .map(
          (n, i) =>
            `<label>${n}<input type="number" value="${values[i]}" min="0" max="${i === 2 && index === 1 ? 100 : 1000000}" required step="${index === 0 && i === 2 ? 1 : 'any'}"></label>`,
        )
        .join('')
      const update = () => {
        const fields = [...$('#numbers').querySelectorAll('input')]
        if (fields.some((el) => !el.checkValidity()))
          return ($('#answer').textContent = '请补齐并检查参数')
        const [v, u, msg] = calc(fields.map((el) => +el.value))
        $('#answer').textContent =
          v.toFixed(2) +
          ' ' +
          u +
          ' · ' +
          msg +
          (index === 2 ? ' TDP 只是输入参考，请按实际负载修改。' : '')
      }
      $('#numbers').oninput = update
      update()
    }
    $('#whichCalc').onchange = render
    render()
  }
  return {
    toggle,
    profiles,
    shortlist,
    parseList: parse,
    optimizer: search,
    compareReal: compare,
    realCalc: calculator,
  }
}

export function printReport(entry, data) {
  const { report: r, plan: p } = entry.value
  const output = document.createElement('article')
  output.id = 'rigPrint'
  output.innerHTML = `<h1>装机配置助手 · ${esc(p.name)}</h1><p>${esc(entry.id)} · ${r.day} · 预算 ${fmt(p.budget * 100)} · 附加费用 ${fmt(p.extras * 100)}</p><p>${esc(p.goal)} · ${esc(p.reason)}</p>
 <table><thead><tr><th>配件</th><th>成品与规格来源</th><th>数量</th><th>单件价格与来源</th></tr></thead><tbody>${Object.entries(
   r.items,
 )
   .map(
     ([k, i]) =>
       `<tr><td>${esc(data.kinds[k])}</td><td>${esc(i.name)} · ${esc(i.part)}<br>${esc(i.source)}</td><td>1</td><td>${p.reused.includes(k) ? '复用' : fmt(r.lines[k]?.fen)}<br>${esc(r.lines[k]?.shop)} ${esc(r.lines[k]?.day)} ${esc(r.lines[k]?.source.url)}</td></tr>`,
   )
   .join('')}</tbody></table>
 ${reportView(r)}<p>目录选编自 BuildCores OpenDB · CC BY-NC-SA 4.0 · https://creativecommons.org/licenses/by-nc-sa/4.0/</p>`
  $('#rigPrint')?.remove()
  document.body.append(output)
  window.addEventListener('afterprint', () => output.remove(), { once: true })
  window.print()
}
export function decode(i) {
  const txt = i.name + ' ' + i.part
  let note = '当前没有可靠的后缀规则，保留原文。'
  if (i.brand.toLowerCase() === 'amd' && i.kind === 'cpu')
    note =
      'Ryzen 型号 · ' +
      (txt.includes('X3D')
        ? 'X3D 表示采用 3D V-Cache。'
        : /\dF\b/.test(txt)
          ? 'F 款需核对独显输出。'
          : '核显能力按具体产品规格核对。')
  if (i.kind === 'gpu')
    note =
      '芯片与显存 · ' +
      i.spec.chip +
      ' / ' +
      i.spec.gb +
      ' GB。' +
      (txt.includes('Ti') ? 'Ti 与同编号基础版属于不同芯片规格。' : '') +
      '后缀、散热版本与尺寸按完整料号确认。'
  if (i.kind === 'ram')
    note =
      '套装 ' +
      i.spec.modules +
      ' 条，合计 ' +
      i.spec.gb +
      ' GB，标称 ' +
      i.spec.speed +
      ' MT/s。核对默认与超频档。'
  if (i.kind === 'cpu' && i.brand.toLowerCase() === 'intel')
    note =
      'Intel 桌面系列 · ' +
      (/\dK?F\b/.test(txt)
        ? 'F / KF 通常需要独显。'
        : '请查具体核显与平台支持表。')
  return '<p>型号解读 · ' + esc(note) + '</p>'
}
