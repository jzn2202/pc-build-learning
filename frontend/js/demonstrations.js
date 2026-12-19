import { art, esc, icon } from './shared.js'

// Fixed examples follow the offline texts. No market or benchmark claims.
const examples = {
  gpu: [
    'frames',
    '同样的总时间，画面一样连贯吗？',
    ['均匀输出', '最后一帧变慢'],
    (i) => {
      const ms = i ? [8, 8, 8, 40] : [16, 16, 16, 16]
      return `<div class="frames">${ms.map((n) => `<span style="flex:${n}">${n}</span>`).join('')}</div><p>四帧共 64 ms，最长一帧 ${Math.max(...ms)} ms。${i ? '最后一帧占去总时间的 62.5%，平均值掩盖了这次等待。' : '每一帧的间隔相同。'}</p>`
    },
  ],
  board: [
    'lanes',
    '主板接口共享示意',
    ['B 槽空闲', 'B 槽装入新盘'],
    (i) =>
      path(
        [4, 2, 4],
        ['旧盘 · SATA 2', '主板', 'B 槽 · ' + (i ? '已装盘' : '空闲')],
        i
          ? '按本例手册，SATA 2 已停用。检查旧盘能否移到 SATA 1。'
          : 'SATA 2 可用，旧盘保持原连接。',
      ),
  ],
  ram: [
    'kit',
    '一块双槽主板，能装几套？',
    ['一套', '两套'],
    (i) =>
      bar(
        '内存条数',
        (i + 1) * 2,
        2,
        '条',
        i ? '总容量 64 GB，但还缺两个槽。' : '两条各 16 GB，合计 32 GB。',
      ),
  ],
  disk: [
    'sharing',
    '旧盘接在哪个口？',
    ['接 SATA 2', '改接 SATA 1'],
    (i) =>
      path(
        [4, 2, 4],
        ['旧盘 · SATA ' + (i ? 1 : 2), '主板', 'B 槽 · 新盘'],
        i
          ? 'SATA 1 已确认空闲，两块盘都有可用位置。'
          : 'B 槽启用后 SATA 2 停用，旧盘失去连接。',
      ),
  ],
  psu: [
    'cables',
    '显卡需要两个对应的供电头',
    ['P4 · 450 W', 'P6 · 650 W'],
    (i) =>
      bar(
        '供电头需求',
        2,
        i + 1,
        '个',
        i
          ? '数量满足题面，实际还要确认类型与连接限制。'
          : '估计负载低于 450 W，但还差一个供电头。',
      ),
  ],
  cooler: [
    'clearance',
    '风扇上移后还能盖上侧板吗？',
    ['34 mm 内存', '46 mm 内存'],
    (i) =>
      bar(
        '风冷最终高度',
        i ? 170 : 160,
        168,
        'mm',
        i
          ? '内存高出原净空 10 mm，抬升后超过限高。'
          : '风扇不用上移，剩余 8 mm。',
      ),
  ],
  case: [
    'fit',
    '给 320 mm 长卡留空间',
    ['方盒机箱', '远山机箱'],
    (i) =>
      bar(
        '显卡长度',
        320,
        i ? 340 : 300,
        'mm',
        i
          ? '还剩 20 mm，继续检查板卡厚度和走线。'
          : '超出 20 mm。检查短卡或换箱。',
      ),
  ],
}
function path(parts, labels, caption) {
  return `<div class="course-path">${parts.map((part, i) => `<div>${art(part)}<small>${labels[i]}</small></div>`).join(icon('chevron-right', 16))}</div><p>${caption}</p>`
}
function bar(label, need, available, unit, caption) {
  const scale = Math.max(need, available)
  return `<div class="plot">${[need, available].map((n, i) => `<div>${i ? '可用上限' : label}<i style="width:${(n / scale) * 100}%"></i><b>${n} ${unit}</b></div>`).join('')}</div><p>${caption}</p>`
}
export function demo(c, sec) {
  const example = examples[c.id]
  if (!example || example[0] !== sec.id) return ''
  const [, title, labels, display] = example
  return `<section class="diagram experiment"><b>${esc(title)}</b><small>教学示意 · 切换条件查看变化</small><div class="actions">${labels.map((v, i) => `<button class="btn" data-example="${i}" aria-pressed="${i === 0}">${esc(v)}</button>`).join('')}</div><div id="exampleView" aria-live="polite">${display(0)}</div></section>`
}
export function bindDemo(id) {
  const buttons = document.querySelectorAll('[data-example]')
  buttons.forEach(
    (btn) =>
      (btn.onclick = () => {
        buttons.forEach((el) => el.setAttribute('aria-pressed', el === btn))
        document.querySelector('#exampleView').innerHTML = examples[id][3](
          Number(btn.dataset.example),
        )
      }),
  )
}
