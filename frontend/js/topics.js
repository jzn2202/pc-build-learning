import {
  $,
  api,
  course,
  esc,
  heading,
  icon,
  link,
  lessonPath,
  row,
  state,
  when,
} from './shared.js'

const attempts = (key) =>
  state.events.filter((e) => e.kind === 'topic' && e.topic === key)
const progress = (key) => {
  const recent = attempts(key)[0]
  return !recent ? '未作答' : recent.correct ? '已答对' : '待复习'
}

export function topicLink() {
  const items = Object.values(state.topics)
  const done = items.filter((t) => attempts(t.key)[0]?.correct).length
  const next = items.find((t) => !attempts(t.key)[0]?.correct) || items[0]
  return row(
    'topic/' + next.key,
    '独立专题 · ' + items.length + ' 讲',
    'layers',
    '显示器、升级、软件、库外调查与验机　·　最近答对 ' +
      done +
      ' / ' +
      items.length,
  )
}
function menu(key) {
  return Object.values(state.topics)
    .map((t) =>
      link(
        'topic/' + t.key,
        `<span class="grow">${esc(t.name)}<small>${t.level} · ${progress(t.key)}</small></span>${icon('chevron-right', 16)}`,
        'row' + (t.key === key ? ' current' : ''),
      ),
    )
    .join('')
}
function exercise(t, retry = false) {
  const history = attempts(t.key)
  const recent = history[0]
  if (!recent || retry)
    return t.options
      .map(
        ([option], i) =>
          `<button data-topic-answer="${i}" class="option"><b>${String.fromCharCode(65 + i)}</b> ${esc(option)}</button>`,
      )
      .join('')
  return `<h3 class="${recent.correct ? 'answer-ok' : 'answer-wrong'}">${recent.correct ? '回答正确' : '待复习'}</h3>
 <p>你的选择　${esc(recent.selected)}</p><p>${esc(recent.explanation)}</p>
 ${recent.correct ? '' : `<p>正确选项　${esc(recent.solution)}</p>`}
 <div class="actions"><button class="btn soft" id="topicRetry">重新作答</button><small>已答 ${history.length} 次，按最近一次统计</small></div>
 <details><summary>全部作答与解析</summary>${history.map((a) => `<p><small>${when(a.created)} · ${a.correct ? '正确' : '答错'}</small><br>${esc(a.selected)}<br>${esc(a.explanation)}</p>`).join('')}</details>`
}
export function topic() {
  const t = activeTopic()
  return (
    heading(
      t.name,
      '独立专题 · ' + t.level + '　' + t.goal,
      link('courses', '返回硬件课程'),
    ) +
    `<div class="split topic-page"><div class="stack">
 <article class="panel box article"><div class="outcome">${icon('graduation-cap', 18)}<span>先备知识　${esc(t.before)}　${link(lessonPath(t.section, t.course), '补学' + esc(course(t.course).name), 'more')}</span></div>
 ${t.steps.map(([title, body], i) => `<h2>0${i + 1}　${esc(title)}</h2><p>${esc(body)}</p>`).join('')}
 <small>文中金额、设备和负载均为教学示例。</small></article>
 <section class="panel box"><h2>情境自测</h2><p>${esc(t.question)}</p>
 <div id="topicCheck" aria-live="polite">${exercise(t)}</div><small>专题自测单独记录，不改变硬件课程进度。</small></section></div>
 <div class="stack"><section class="panel box"><h2>专题目录</h2><div id="topicMenu">${menu(t.key)}</div></section>
 <section class="panel box"><h2>带回整机案例</h2><p>${esc(t.task)}</p>
 ${t.key === 'software' ? link('lab', '进入工作台', 'btn soft') : t.key === 'display' || !state.plan ? link('foundations', '填写需求单', 'btn soft') : link('decisions/' + t.course, '记录选件理由', 'btn soft')}</section></div></div>`
  )
}
function activeTopic() {
  const key = location.hash.split('/')[1]
  return Object.hasOwn(state.topics, key)
    ? state.topics[key]
    : state.topics.display
}
export function bindTopic() {
  const t = activeTopic()
  const panel = $('#topicCheck')
  let eventId = crypto.randomUUID()
  panel.onclick = async (e) => {
    if (e.target.closest('#topicRetry')) {
      eventId = crypto.randomUUID()
      panel.innerHTML = exercise(t, true)
      panel.querySelector('button').focus({ preventScroll: true })
      return
    }
    const answer = e.target.closest('[data-topic-answer]')
    if (!answer || answer.disabled) return
    const buttons = panel.querySelectorAll('button')
    buttons.forEach((b) => (b.disabled = true))
    try {
      const result = await api('topics/' + t.key + '/attempts', 'POST', {
        event_id: eventId,
        choice: Number(answer.dataset.topicAnswer),
      })
      state.events.unshift({
        ...result,
        kind: 'topic',
        created: new Date().toISOString().slice(0, 19),
      })
      if (!panel.isConnected) return
      $('#topicMenu').innerHTML = menu(t.key)
      panel.innerHTML = exercise(t)
    } catch (error) {
      buttons.forEach((b) => (b.disabled = false))
      let msg = panel.querySelector('[role=alert]')
      if (!msg) {
        msg = document.createElement('p')
        msg.setAttribute('role', 'alert')
        panel.append(msg)
      }
      msg.textContent = error.message
    }
  }
}
