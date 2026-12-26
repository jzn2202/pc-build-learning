import { summary } from './course.js'
import { topicLink } from './topics.js'
import {
  icon,
  lastCourse,
  coursePath,
  lessonPath,
  quizPath,
  art,
  hardware,
  link,
  state,
  progress,
  builds,
  mistakes,
  tools,
  when,
  row,
  heading,
  esc,
  empty,
} from './shared.js'

export function grid() {
  return `<div class="parts">${hardware.map(([name, sub], i) => link('part/' + i, `${art(i)}<span class="grow"><strong>${name}</strong><small>${sub}</small></span>${icon('chevron-right', 16)}`, 'panel partcard')).join('')}</div>`
}

export function home() {
  const c = lastCourse(),
    cid = c.id,
    current = progress(cid),
    info = summary(cid),
    errors = mistakes(cid)
  const started = c.records.progress
  const saved = builds()
  return `<section class="hero">
    <div class="hero-text">
      <div class="tag">${icon('graduation-cap', 18)} ${started ? '继续学习' : '快速入门'}</div>
      <h1>${started ? esc(c.title) : '从认识硬件到独立搭配主机'}</h1>
      <p>${started ? `上次读到 · ${esc(c.sections[current.section].title)}` : '先读懂 CPU 参数，再为旧主板选一颗合适的处理器。'}</p>
      <div class="actions">${link(lessonPath(current.section, cid), (started ? '继续学习' : '开始学习') + icon('arrow-right', 17), 'btn white')}${link('bench', icon('wrench', 17) + '装机工作台', 'btn ghost')}</div>
    </div>
  </section>
  <div class="section spaced"><h2>认识八大配件</h2><div class="actions">${link('foundations', '整机基础', 'more')}${link('wiki', '硬件百科' + icon('arrow-right', 16), 'more')}</div></div>
  ${grid()}
  <div class="dash">
   <section class="panel box"><div class="section"><h2>实用工具</h2>${link('tools', '全部工具' + icon('chevron-right', 15), 'more')}</div>
   <div class="toolgrid">${tools.map(([name, ico], i) => link('tool/' + i, `<span class="tile t${i}">${icon(ico, 22)}</span>${name}`, 'tool')).join('')}</div></section>
   <section class="panel box"><div class="section"><h2>我的方案</h2>${link('mine', '查看全部' + icon('chevron-right', 15), 'more')}</div>
    ${
      saved.length
        ? saved
            .slice(0, 2)
            .map((b) =>
              row(
                'saved/' + b.id,
                b.name,
                'pc-case',
                '教学方案 · ' + when(b.created),
              ),
            )
            .join('')
        : `<div class="no-build">${icon('folder-open', 32)}<div><b>还没有保存的方案</b><p>动手完成第一次装机练习</p></div>${link('bench', icon('plus', 16) + '创建方案', 'btn soft')}</div>`
    }
   </section>
  </div>
  <div class="section spaced"><h2>学习任务</h2>${link('mine', '我的学习' + icon('chevron-right', 15), 'more')}</div>
  <section class="panel">${row(coursePath('', cid), c.title, 'book-open', '已完成 ' + info.done + ' / ' + info.total + ' 个任务点')}${row(quizPath(errors[0] || 0, cid), c.name + ' · 复习', 'history', errors.length ? errors.length + ' 道错题待复习' : '暂无待复习错题，可进入测验中心自测')}</section>`
}

export function wiki(i) {
  if (i === undefined)
    return (
      heading('硬件百科', '先认识配件的分工，再学习怎样读规格。') +
      grid() +
      `<section class="panel box spaced"><h2>型号资料</h2>${empty('正式型号库尚未入库。课程中的实测资料可在下方查阅。')}${row('lesson/2', 'Ryzen 5 7600 与 Ryzen 7 7700', 'cpu', '规格对照 · Cinebench R23 多核测试')}</section>`
    )
  const [name, sub, use, params, tip] = hardware[i]
  const c = Object.values(state.library).find((x) => x.art === i)
  return (
    heading(name, sub, link('wiki', '返回百科')) +
    `<div class="panel box article"><div class="itemhero">${art(i)}<div><h2>${use}</h2><p>${params}</p></div></div><h3>选购前要查什么？</h3><p>${tip}</p><h3>关联学习</h3>${row(coursePath('', c.id), c.title, 'book-open', '进入' + c.name + '课程')}
  ${i === 0 || i === 2 ? row('lesson/' + (i === 0 ? 0 : 3), 'CPU 与主板支持表', 'book-open') : ''}
  ${[1, 5, 6].includes(i) ? row('tool/2', '估算整机功耗', 'zap') : ''}
  ${i === 3 ? row('tool/0', '核算并发内存需求', 'memory-stick') : ''}
  ${row('bench', '在练习配置中查看位置', 'wrench', '旧机升级 · 教学样本')}</div>`
  )
}

const scenes = [
  [
    '日常办公与影音',
    'briefcase-business',
    '先写明显示器数量、分辨率和视频格式，核对核显及主板输出能力。安静环境还要查散热器低负载噪声。',
    1,
  ],
  [
    '网络游戏',
    'gamepad-2',
    '记下游戏、分辨率和目标刷新率。选择同版本测试，比较低帧和帧时间，单看平均帧率可能漏掉卡顿。',
    2,
  ],
  [
    '3A 游戏',
    'monitor',
    '先固定画质、光追和超分辨率设置，再比较显卡。把显示器是否计入预算写清楚。',
    1,
  ],
  [
    '编程与虚拟机',
    'code-xml',
    '分别记录宿主系统、每台虚拟机与工具用量。并发负载要相加，轮流运行时先找峰值。',
    0,
  ],
  [
    'AI 与深度学习',
    'brain',
    '先查框架、驱动和显卡支持。模型权重只是显存的一部分，还需考虑上下文和并发。',
    3,
  ],
  [
    '剪辑、建模与渲染',
    'film',
    '记录素材编码、分辨率、特效和导出格式。核对实际软件使用的是 CPU 还是 GPU 渲染。',
    2,
  ],
  [
    '混合用途',
    'shuffle',
    '列出必须同时运行的任务。比较同时跑与错峰运行的资源差额，决定哪些升级有必要。',
    0,
  ],
]
export function topics() {
  return (
    heading(
      '场景专题',
      '从常用软件和并发任务出发，先理清需求。以下为选型提示。',
    ) +
    `<div class="panel guide-entry">${topicLink()}</div>` +
    `<div class="cards">${scenes.map(([title, ico, s, t]) => `<section class="panel box"><h2>${icon(ico)}${title}</h2><p>${s}</p>${link('tool/' + t, tools[t][0] + icon('arrow-right', 15), 'more')}</section>`).join('')}</div>`
  )
}
