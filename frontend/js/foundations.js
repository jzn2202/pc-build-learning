import { $, api, esc, heading, icon, link, state } from './shared.js'

const example = {
  budget: 8000,
  peripherals: 0,
  monitor: 'unknown',
  game: '',
  machines: 2,
  timing: 'together',
}
let draft
function select(name, label, options, p) {
  return `<label>${label}<select name="${name}">${Object.entries(options)
    .map(
      ([key, text]) =>
        `<option value="${key}" ${key === p[name] ? 'selected' : ''}>${text}</option>`,
    )
    .join('')}</select></label>`
}
export function peak(plan) {
  if (plan.machines === null || plan.timing === 'unknown') return null
  const vm = 6 * plan.machines
  return 8 + (plan.timing === 'together' ? 10 + vm : Math.max(10, vm))
}
export function foundations() {
  const p = draft ?? state.plan?.value ?? example
  return (
    heading(
      '装机需求单',
      '根据游戏和虚拟机的使用方式，估算主机预算和峰值内存。',
      link('lab', '直接选配'),
    ) +
    `<div class="stack foundations">
 <div class="needs-grid">
 <form class="panel box" id="needs">
 <div class="section"><h2>预算与用途</h2><small>游戏与虚拟机</small></div>
 <p>沿用已有外设时，新购费用填 0 元。暂时不清楚的用途可以留空。</p>
 <div class="needs-fields">
 <label>总预算（元）<input type="number" min="1" max="9999999" name="budget" required value="${esc(p.budget)}"></label>
 <label>其中新购外设（元）<input type="number" min="0" max="999999" name="peripherals" required value="${esc(p.peripherals)}"></label>
 <label>目标游戏与画质<input name="game" maxlength="80" value="${esc(p.game)}" placeholder="待确认"></label>
 ${select('monitor', '显示目标', { unknown: '待确认', '1080p60': '1080p · 60 Hz', '1440p144': '1440p · 144 Hz' }, p)}
 <label>同时开的虚拟机（台）<input type="number" min="1" max="8" name="machines" placeholder="待确认" value="${esc(p.machines)}"></label>
 ${select('timing', '游戏与虚拟机', { together: '同时运行', alternate: '轮流运行', unknown: '待确认' }, p)}
 </div>
 <div class="actions"><button type="submit" class="btn primary">${icon('save', 16)}保存需求单</button><small id="planStatus" role="status"></small></div>
 </form>
 <section class="panel box needs-summary"><h2>需求估算</h2>
 <div id="needsResult" aria-live="polite"></div>
 <small>按示例假设估算，未计额外余量。实际选件前还需记录应用峰值，核对相同分辨率、画质与版本下的帧率和帧时间。</small>
 <div id="planLab"></div></section>
 </div>
</div>`
  )
}

export function bindFoundations() {
  const form = $('#needs'),
    f = form.elements,
    button = form.querySelector('button'),
    status = $('#planStatus')
  let saving = false
  const refresh = () => {
    const budget = f.budget.valueAsNumber,
      fees = f.peripherals.valueAsNumber
    f.peripherals.setCustomValidity(
      fees >= budget ? '新购外设费用必须低于总预算。' : '',
    )
    const p = (draft = {
      budget: f.budget.value,
      peripherals: f.peripherals.value,
      game: f.game.value,
      monitor: f.monitor.value,
      machines: f.machines.value,
      timing: f.timing.value,
    })
    const view = $('#needsResult')
    $('#planLab').innerHTML = ''
    if (!form.checkValidity()) {
      button.disabled = true
      status.textContent = '请检查输入范围'
      view.textContent =
        fees >= budget
          ? '请为主机留出预算。'
          : '请填写有效的整数金额，虚拟机数量为 1 至 8 台或留空。'
      return
    }
    p.budget = budget
    p.peripherals = fees
    p.machines = p.machines === '' ? null : Number(p.machines)
    const saved =
      state.plan && Object.keys(p).every((k) => p[k] === state.plan.value[k])
    status.textContent = saved ? '已保存到本机' : '尚未保存'
    button.disabled = saving || !!saved
    const gb = peak(p),
      vm = 6 * p.machines
    const missing = [
      !p.game.trim() && '游戏与画质',
      p.monitor === 'unknown' && '显示目标',
      p.machines === null && '虚拟机数量',
      p.timing === 'unknown' && '运行方式',
    ].filter(Boolean)
    view.innerHTML = `<div class="needs-totals"><div>主机可用<strong>¥${(budget - fees).toLocaleString('zh-CN')}</strong></div><div>内存峰值<strong>${gb === null ? '待确认' : gb + ' GB'}</strong></div></div>
 <p>系统常驻 8 GB，游戏另占 10 GB，每台虚拟机另占 6 GB。</p>
 <p>${gb === null ? '确认虚拟机数量和运行方式后再估算峰值。' : p.timing === 'together' ? `同时运行时相加，8 + 10 + 6 × ${p.machines} = ${gb} GB。` : `轮流运行时取较大值，游戏共 18 GB，虚拟机共 ${8 + vm} GB，峰值为 ${gb} GB。`}</p>
 <p>${missing.length ? '待补充　' + missing.join('、') : '接下来，查找同条件的游戏实测。'}</p>`
    $('#planLab').innerHTML = saved
      ? '<div class="actions">' +
        link('lab/plan', '带入整机选配' + icon('arrow-right', 16), 'btn soft') +
        link('decisions/cpu', '逐件选配与记录', 'more') +
        '</div>'
      : '<small>保存后可把预算、外设费用和显示目标带入工作台。</small>'
  }
  form.oninput = refresh
  refresh()
  form.onsubmit = async (e) => {
    e.preventDefault()
    if (button.disabled) return
    button.disabled = saving = true
    status.textContent = '正在保存…'
    try {
      state.plan = await api('drafts/foundations', 'PUT', {
        base_revision: state.plan?.revision ?? 0,
        plan: draft,
      })
    } catch (error) {
      status.textContent = error.message
      button.disabled = saving = false
      return
    }
    saving = false
    if (form.isConnected) refresh()
  }
}
