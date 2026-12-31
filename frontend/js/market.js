import {
  $,
  api,
  esc,
  heading,
  link,
  popup,
  empty,
  art,
  toast,
} from './shared.js'
import { confirm } from './maintenance.js'

const money = (fen) =>
  '¥' + (fen / 100).toLocaleString('zh-CN', { minimumFractionDigits: 2 })
const normalize = (s) => s.normalize('NFKC').toLowerCase().replaceAll(' ', '')
const source = (s) =>
  `<a class="more" target="_blank" rel="noopener noreferrer" href="${esc(s.url)}">来源 ↗</a> · ${s.checked} · ${esc(s.location)}`
const options = (rows) =>
  rows
    .map(([id, label]) => `<option value="${esc(id)}">${esc(label)}</option>`)
    .join('')

export function market() {
  return (
    heading(
      '硬件库 · 实物型号',
      '选择机箱与前部布局，对照显卡长度和报价。宽度、占槽与供电走线需另查。',
      link('rig', '八类实物装机', 'btn primary') +
        link('wiki/gpu', '模拟型号', 'btn soft'),
    ) + '<div id="market">正在读取实物资料…</div>'
  )
}

export function priceEditor(item, data, onSaved) {
  popup(
    '记录单件报价',
    `<p>${esc(item.brand)} · ${esc(item.part)}</p>
  <form id="quoteForm" class="market-fields">
    <label>平台与店铺<input name="shop" maxlength="160" placeholder="平台 / 店铺名" required></label>
    <label>全新单件到手价（元）<input name="amount" type="number" step="0.01" min="0.01" max="1000000" required></label>
    <label>报价日<input name="day" type="date" max="${data.date}" value="${data.date}" required></label>
    <label>活动截止日（选填）<input name="expires" type="date"></label>
    <label class="full">商品链接<input name="url" type="url" maxlength="2000" required placeholder="https://…" pattern="https://.+"></label>
    <label class="full">页面位置与购买条件<input name="location" maxlength="160" required placeholder="具体款式、优惠和运费等，确认本人可用"></label>
    <p class="full">每店每款每天一条。仅填确定可购买的单品价，超过 30 天或活动结束后转为历史记录。请勿填写登录信息或带个人凭据的链接。</p>
    <div class="actions full"><button type="button" class="btn" data-close>取消</button><button class="btn primary">预览报价</button></div>
    <p role="alert" class="full"></p>
  </form>`,
  )
  const form = $('#quoteForm')
  form.onsubmit = async (e) => {
    e.preventDefault()
    const q = Object.fromEntries(new FormData(form))
    const btn = form.querySelector('.primary')
    btn.disabled = true
    try {
      const pack = await api('market/package')
      if (pack.version !== data.version)
        throw Error('资料已变化，请刷新后再记录。')
      pack.version++
      pack.quotes.push({
        product: item.id,
        shop: q.shop,
        fen: Math.round(Number(q.amount) * 100),
        day: q.day,
        expires: q.expires || null,
        source: { url: q.url, location: q.location, checked: data.date },
      })
      const ticket = await api('market/preview', 'POST', pack)
      if (form.isConnected && $('#modal').open)
        confirm(
          '确认单件报价',
          `<p>${esc(ticket.changes[0])}</p>`,
          '保存报价',
          'market',
          ticket,
          onSaved,
        )
    } catch (e) {
      form.querySelector('[role=alert]').textContent = e.message
    } finally {
      btn.disabled = false
    }
  }
}

export function offers(item, quotes) {
  const rows = quotes
    .filter((q) => q.product === item.id)
    .sort((a, b) => b.day.localeCompare(a.day))
  const groups = new Map()
  for (const q of rows) {
    const key = JSON.stringify([q.shop, q.source.location])
    if (!groups.has(key)) groups.set(key, [])
    groups.get(key).push(q)
  }
  const trends = [...groups.values()]
    .filter((v) => v.length > 1)
    .map((v) => {
      const values = v.map((q) => q.fen)
      return `<p>${esc(v[0].shop)} · ${esc(v[0].source.location)} · 同条件记录最低 ${money(Math.min(...values))} · 最近变动 ${money(values[0] - values[1])}</p>`
    })
    .join('')
  const active = rows.filter((q) => q.active).map((q) => q.fen)
  const value = active.length
    ? '有效最低价 ' + money(Math.min(...active))
    : '暂无有效报价'
  return `<div class="market-offer"><span>${value}</span><button class="more" data-quote="${item.id}">+ 记报价</button></div>
  ${rows.length ? `<details><summary>查看 ${rows.length} 条报价</summary>${trends}${rows.map((q) => `<p>${q.active ? '有效' : '历史'} · ${q.day} · ${esc(q.shop)} · ${money(q.fen)}${q.expires ? ' · 截止 ' + q.expires : ''}<br>${source(q.source)}</p>`).join('')}</details>` : ''}`
}

function gpuCard(gpu, limit, data) {
  const gap = limit == null ? null : Math.round((limit - gpu.length) * 10) / 10
  const status =
    gap == null
      ? '待核实'
      : gap < 0
        ? '超出 ' + -gap + ' mm'
        : '余量 ' + gap + ' mm'
  const tone = gap == null ? 'unknown' : gap < 0 ? 'fail' : 'pass'
  return `<article class="panel box market-card" data-product="${gpu.id}">
    <div class="market-line"><span>${esc(gpu.brand)} · ${esc(gpu.chip)} · ${gpu.gb} GB</span><strong class="${tone}">${status}</strong></div>
    <h3>${esc(gpu.part)}</h3>
    <div class="market-measure"><b>${gpu.length} mm</b><small>机箱限长 ${limit == null ? '待核实' : limit + ' mm'}</small></div>
    ${gap == null ? '' : `<div class="market-bar" aria-hidden="true"><i class="${tone}" style="width:${Math.min(100, (100 * gpu.length) / limit)}%"></i></div>`}
    <details><summary>规格与来源</summary>
    <p>${esc(gpu.model)} · ${esc(gpu.revision)}<br>长 × 宽 × 厚　${gpu.length} × ${gpu.width} × ${gpu.thickness} mm<br>${gpu.slots} 槽 · 1 × ${gpu.pins}-pin · 厂商建议电源 ${gpu.watts} W</p><p>${source(gpu.source)}</p></details>
    ${offers(gpu, data.quotes)}
  </article>`
}

export async function bindMarket(target, filters) {
  const root = $('#market')
  try {
    const data = await api('market')
    if (!root.isConnected) return
    const { cases, gpus, layouts } = data
    root.innerHTML = `<section class="panel box market-top"><div class="market-picture">${art(7)}</div><div>
      <div class="market-fields">
        <label>机箱型号<select id="casePick">${options(cases.map((c) => [c.id, c.model]))}</select></label>
        <label>前部布局<select id="caseLayout">${options(Object.entries(layouts))}<option value="other">其他或不确定</option></select></label>
      </div><div id="caseInfo"></div></div></section>
      <div class="market-filters">
        <input id="gpuTerm" placeholder="搜索品牌或显卡型号" aria-label="查找显卡">
        <select id="gpuChip" aria-label="按芯片筛选"><option value="">全部芯片</option>${options([...new Set(gpus.map((g) => g.chip))].map((c) => [c, c]))}</select>
        <label><input id="fitOnly" type="checkbox"> 仅看长度满足</label>
      </div>
      <div id="marketTotal" role="status"></div>
      <div class="market-grid" id="gpuList"></div>
      <p>实物资料 v${data.version} · ${data.bundled ? '随附厂商资料' : '本机导入，内容需自行核对'} · ${cases.length} 款机箱 / ${gpus.length} 张显卡 · 报价按 ${data.date} 筛选。<a class="more" href="#settings">更新资料</a></p>`
    const pick = $('#casePick'),
      layout = $('#caseLayout'),
      term = $('#gpuTerm'),
      chip = $('#gpuChip'),
      fit = $('#fitOnly')
    if (cases.some((c) => c.id === target)) pick.value = target
    term.value = gpus.find((g) => g.id === target)?.part || ''
    if (filters) {
      pick.value = filters.caseId
      layout.value = filters.layout
      term.value = filters.term
      chip.value = filters.chip
      fit.checked = filters.fit
    }
    function render() {
      const item = cases.find((c) => c.id === pick.value)
      const limit = item.limits[layout.value]
      $('#caseInfo').innerHTML = `
      <div class="market-line"><b>${esc(item.brand)} · ${esc(item.part)}</b><strong class="${limit == null ? 'unknown' : ''}">${limit == null ? '限长待核实' : '显卡限长 ' + limit + ' mm'}</strong></div>
      <small>${esc(item.revision)} · ${source(item.source)}</small>
      ${limit == null ? '<p>该布局没有对应的厂商限长。请核对实际风扇、冷排和可用净空。</p>' : ''}
      ${offers(item, data.quotes)}`
      filter()
    }
    function filter() {
      const limit = cases.find((c) => c.id === pick.value).limits[layout.value]
      const found = gpus.filter(
        (g) =>
          (!chip.value || g.chip === chip.value) &&
          normalize([g.brand, g.model, g.part, g.chip].join(' ')).includes(
            normalize(term.value),
          ),
      )
      const fits = found.filter((g) => limit != null && g.length <= limit)
      const shown = fit.checked ? fits : found
      $('#marketTotal').textContent =
        `匹配 ${found.length} 张 · ${limit == null ? '限长待核实' : fits.length + ' 张长度满足，' + (found.length - fits.length) + ' 张超长'}`
      $('#gpuList').innerHTML =
        shown.map((g) => gpuCard(g, limit, data)).join('') ||
        empty('没有符合条件的显卡，请调整筛选或机箱布局。')
    }
    root.onclick = (e) => {
      const key = e.target.closest('[data-quote]')?.dataset.quote
      if (key)
        priceEditor(
          [...cases, ...gpus].find((i) => i.id === key),
          data,
          async () => {
            if (!root.isConnected) return
            await bindMarket(target, {
              caseId: pick.value,
              layout: layout.value,
              term: term.value,
              chip: chip.value,
              fit: fit.checked,
            })
            if (root.isConnected)
              root.querySelector('[data-quote="' + key + '"]')?.focus()
            toast('已保存报价，原有资料已备份。')
          },
        )
    }
    pick.onchange = layout.onchange = render
    term.oninput = chip.onchange = fit.onchange = filter
    render()
  } catch (e) {
    root.textContent = e.message
  }
}
