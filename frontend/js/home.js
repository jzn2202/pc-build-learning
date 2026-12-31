import {
  $,
  api,
  art,
  builds,
  empty,
  esc,
  hardware,
  heading,
  icon,
  kinds,
  link,
  row,
  state,
  tools,
  when,
} from './shared.js'
import { specTable } from './lab.js'

export function dashboard(all) {
  const plan = state.plan?.value
  const records = '<div id="recent">正在读取本机方案…</div>'
  if (all)
    return (
      heading(
        '我的方案',
        '按保存时间查看整机配置和旧机升级记录。',
        link('devices', '我的设备', 'btn soft') +
          link('rig', '实物方案', 'btn soft') +
          link('lab', '新建方案', 'btn primary'),
      ) +
      '<section class="panel box">' +
      records +
      '</section>'
    )
  return `<section class="hero"><div class="hero-text">
 <div class="tag">${icon('pc-case', 18)} 本地装机工作台</div>
 <h1>${plan ? '继续搭配你的主机' : '搭配你的主机'}</h1>
 <p>${plan ? '主机预算 ¥' + (plan.budget - plan.peripherals).toLocaleString('zh-CN') + ' · ' + esc(plan.monitor === 'unknown' ? '显示目标待确认' : plan.monitor) : '选择配件，核算整机费用，检查兼容性。'}</p>
 <div class="actions">${link(plan ? 'lab/plan' : 'lab', (plan ? '带入需求单' : '开始选配') + icon('arrow-right', 17), 'btn white')}${link('foundations', plan ? '修改需求单' : '填写需求单', 'btn ghost')}</div>
 </div></section>
 <div class="section spaced"><h2>模拟选配</h2>${link('decisions', '我的选件单' + icon('chevron-right', 16), 'more')}</div>
 <div class="market-link"><a href="#rig" class="btn primary">实物装机</a><a href="#wiki" class="more">查实物型号与显卡限长 ${icon('arrow-right', 16)}</a> <span id="scope">虚构型号与示例报价，仅供模拟。</span></div>
 <div class="parts">${kinds.map((k, i) => link('wiki/' + k, `${art(i)}<span class="grow"><strong>${hardware[i]}</strong><small id="count-${k}">查看规格</small></span>${icon('chevron-right', 16)}`, 'panel partcard')).join('')}</div>
 <div class="dash">
 <section class="panel box"><div class="section"><h2>最近方案</h2>${link('builds', '查看全部' + icon('chevron-right', 15), 'more')}</div>${records}</section>
 <section class="panel box"><div class="section"><h2>实用工具</h2>${link('tools', '全部工具' + icon('chevron-right', 15), 'more')}</div>
 <div class="toolgrid">${tools.map(([name, ic], i) => link('tool/' + i, `<span class="tile t${i}">${icon(ic, 22)}</span>${name}`, 'tool')).join('')}</div></section>
 </div>`
}

export async function bindDashboard(all) {
  const root = $('#recent')
  try {
    const { items, saved } = await api('lab')
    if (!root.isConnected) return
    if (!all) {
      $('#scope').textContent =
        items.length + ' 个虚构型号，仅供模拟。示例价格不代表市场报价。'
      kinds.forEach(
        (k) =>
          ($('#count-' + k).textContent =
            items.filter((i) => i.category === k).length + ' 个型号'),
      )
    }
    const entries = [...saved, ...builds()].sort((a, b) =>
      b.created.localeCompare(a.created),
    )
    root.innerHTML =
      (all && saved.length > 1
        ? link('compare', '对比整机方案', 'btn soft')
        : '') +
      (entries
        .slice(0, all ? entries.length : 2)
        .map((b) =>
          row(
            (b.selection ? 'lab/saved/' : 'saved/') + b.id,
            b.name,
            b.selection ? 'pc-case' : 'cpu',
            (b.selection ? '整机选配' : '旧机升级') + ' · ' + when(b.created),
          ),
        )
        .join('') ||
        `<div class="no-build">${icon('folder-open', 32)}<div><b>还没有保存的方案</b><p>保存后可在这里查看</p></div>${link('lab', '新建方案', 'btn soft')}</div>`)
  } catch (e) {
    root.textContent = e.message
  }
}

export function catalog() {
  return (
    heading(
      '硬件库 · 模拟型号',
      '按类别查看示例型号、规格和资料来源。',
      link('wiki', '查看实物型号', 'btn soft'),
    ) + '<div id="catalog">正在读取硬件库…</div>'
  )
}
export async function bindCatalog(kind) {
  const root = $('#catalog')
  try {
    const data = await api('lab')
    if (!root.isConnected) return
    root.innerHTML = `<div class="parts-path">${kinds.map((k, i) => `<a href="#wiki/${k}" ${k === kind ? 'aria-current="page"' : ''}>${art(i)}${hardware[i]}</a>`).join('')}</div>
 <div class="choice-grid">${
   data.items
     .filter((item) => item.category === kind)
     .map(
       (item) =>
         `<section class="panel box"><h2>${esc(item.model)}</h2>${specTable(item, data)}</section>`,
     )
     .join('') || empty('暂无此类配件')
 }</div>
 ${link('decisions/' + kind, '前往选件单', 'btn soft')}`
  } catch (e) {
    root.textContent = e.message
  }
}
