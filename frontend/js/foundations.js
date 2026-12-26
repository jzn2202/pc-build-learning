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
  quizPath,
  state,
} from './shared.js'

const example = {
  budget: 8000,
  peripherals: 0,
  monitor: 'unknown',
  game: '',
  machines: 2,
  timing: 'together',
}
const parts = [
  [
    'cpu',
    '处理器',
    '核心与线程',
    '游戏要及时处理每一帧，虚拟机也要占用执行时间。线程共享部分执行资源，不能直接按线程数分配满负载任务。',
    0,
  ],
  [
    'board',
    '主板',
    '固件',
    '主板在启动时用固件识别处理器。确认插槽后，按修订版查支持表和最低 BIOS，再看内存代际。',
    1,
  ],
  [
    'ram',
    '内存',
    '峰值占用',
    '运行中的任务共享系统内存。先按同一时刻的需求估算容量，再查主板插槽数、每条容量与支持的组合。',
    0,
  ],
  [
    'disk',
    '硬盘',
    '接口与协议',
    '关机后保留的游戏文件和虚拟机镜像都占磁盘空间。第二块盘即使能插入，也要核对协议和端口共享表。',
    2,
  ],
  [
    'gpu',
    '显卡',
    '帧时间',
    '帧时间是生成一帧所用的时间。每秒 60 帧平均约 16.7 毫秒一帧。显示器能刷新 144 次，不代表游戏能输出 144 帧。',
    2,
  ],
  [
    'psu',
    '电源',
    '供电接头',
    '选好显卡和处理器后，把两者的负载计入整机，再逐一核对接头类型、数量和布线空间。',
    2,
  ],
  [
    'cooler',
    '散热器',
    '安装高度',
    '风扇可能需要抬高才能避开内存。按抬高后的总高度对照机箱限高，并确认扣具适配处理器平台。',
    2,
  ],
  [
    'case',
    '机箱',
    '净空',
    '净空是装好其他部件后实际可用的空间。核对显卡长度和冷排位置，厂商若已扣除风扇厚度就不要再扣一次。',
    1,
  ],
]
let draft
function select(name, label, options, p) {
  return `<label>${label}<select name="${name}">${Object.entries(options)
    .map(
      ([key, text]) =>
        `<option value="${key}" ${key === p[name] ? 'selected' : ''}>${text}</option>`,
    )
    .join('')}</select></label>`
}
function concept(i) {
  const [id, , term, reason, section] = parts[i]
  return `<b>${term}</b><p>${reason}</p><div class="actions">${link(lessonPath(section, id), esc(course(id).sections[section].title) + icon('arrow-right', 15), 'more')}${link(
    quizPath(
      course(id).questions.findIndex((q) => q.section === section),
      id,
    ),
    '去做随堂题',
    'more',
  )}</div>`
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
      '整机基础',
      '游戏与虚拟机共用一台电脑时，哪些需求会同时出现？',
      link('courses', '返回硬件课程'),
    ) +
    `<div class="stack foundations">
 <div class="needs-grid">
 <form class="panel box" id="needs">
 <div class="section"><h2>01　写一份需求单</h2><small>必学 · 教学案例</small></div>
 <p>示例有 8000 元，沿用显示器。试着改成自己的条件，暂时不清楚的项目可以留空。</p>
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
 <section class="panel box needs-summary"><h2>02　核算主机预算与内存</h2>
 <div id="needsResult" aria-live="polite"></div>
 <small>按教学假设估算，未计额外余量。实际选件前还需记录应用峰值，核对相同分辨率、画质与版本下的帧率和帧时间。</small>
 <div id="planLab"></div></section>
 </div>
 <section class="panel box">
 <h2>03　沿着配件关系选课</h2><p>先确定平台与容量，再看显示、供电和安装空间。选择配件，查看术语与关联课程。</p>
 <div class="parts-path">${parts.map(([id, name], i) => `<button type="button" data-concept="${i}" aria-pressed="${i === 0}">${art(course(id).art)}${name}</button>`).join('')}</div>
 <div id="concept" aria-live="polite">${concept(0)}</div></section>
 <section class="panel box"><h2>04　换个条件再算一次</h2>
 <p>系统常驻 8 GB，游戏占 10 GB，两台虚拟机各占 6 GB。两台虚拟机一起开，但玩游戏前会全部关闭。按题设最低需要多少系统内存？</p>
 <div class="actions">${[18, 20, 30].map((n) => `<button type="button" class="btn" data-peak="${n}" aria-pressed="false">${n} GB</button>`).join('')}<small>自测，不计入分课进度</small></div>
 <p id="peakAnswer" role="status"></p>
 </section></div>`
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
  for (const [key, render] of [
    [
      'concept',
      (i) => {
        $('#concept').innerHTML = concept(i)
      },
    ],
    [
      'peak',
      (n) => {
        $('#peakAnswer').textContent =
          {
            18: '漏算了两台虚拟机。',
            20: '回答正确。',
            30: '游戏和虚拟机分时运行，不能把两段占用相加。',
          }[n] + '游戏时共 18 GB，实验时共 8 + 2 × 6 = 20 GB，取较大值 20 GB。'
      },
    ],
  ]) {
    const buttons = document.querySelectorAll('[data-' + key + ']')
    for (const b of buttons)
      b.onclick = () => {
        for (const el of buttons) el.setAttribute('aria-pressed', el === b)
        render(Number(b.dataset[key]))
      }
  }
}
