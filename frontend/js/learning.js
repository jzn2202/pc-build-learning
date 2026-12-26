import { demo, bindDemo } from './demonstrations.js'
import {
  $,
  course,
  coursePath,
  lessonPath,
  quizPath,
  minePath,
  practicePath,
  state,
  progress,
  link,
  icon,
  row,
  heading,
  art,
  esc,
  write,
  toast,
  api,
  when,
  attempts,
  builds,
  mistakes,
  empty,
} from './shared.js'

import {
  reading,
  sectionKey,
  questionFor,
  questionBox,
  noteEditor,
  readerNav,
  summary,
} from './course.js'

function diagram(parallel = true) {
  return `<div class="diagram"><div class="section"><b>4 个核心 · 8 份工作</b><button id="mode" class="btn soft">${parallel ? '改为串行' : '改为并行'}</button></div>${Array.from({ length: 4 }, (_, i) => `<div class="lane">核心 ${i + 1} ${Array.from({ length: 8 }, (_, j) => `<i class="${parallel ? (j < 2 ? 'on' : '') : i === 0 ? 'on' : ''}">${parallel ? (j < 2 ? i * 2 + j + 1 : '') : i === 0 ? j + 1 : ''}</i>`).join('')}</div>`).join('')}<p>${parallel ? '并行 · 工作可独立进行，理想情况下需要 2 轮。' : '串行 · 每份工作依赖上一份结果，需要 8 轮。'}</p></div>`
}
function platform() {
  return `<div class="diagram"><b>查看处理器与主板的关系</b>
  <div class="chain">${[0, 2, 3].map((part, i) => `<button class="btn" data-node="${i}" aria-pressed="${i === 0}">${art(part)}${['处理器', '主板', '内存'][i]}</button>`).join(icon('chevron-right', 16))}</div>
  <p id="point" aria-live="polite">处理器与主板首先要匹配插槽，再查看主板支持表中的最低固件版本。</p></div>`
}
export function lesson(i) {
  const sec = state.sections[i],
    c = course(),
    cpu = c.id === 'cpu',
    last = i === state.sections.length - 1
  const html = sec.html.replaceAll(
    '<a href=',
    '<a target="_blank" rel="noopener" href=',
  )
  const chart = `<div class="diagram"><b>Cinebench R23 多核 · 分数越高越好</b><div class="bar">7600 <i style="width:62%"></i>14,344</div><div class="bar">7700 <i style="width:80%"></i>18,373</div><small>TechSpot · 默认设置，未开启 PBO</small></div>`
  return `<div class="heading"><div><small>${link(coursePath(), esc(c.name), 'more')}　/　第 ${i + 1} 节，共 ${state.sections.length} 节</small><h1>${sec.title}</h1></div>${link(practicePath(), icon('wrench') + '装机工作台', 'btn soft')}</div>
   <div class="split"><article class="panel box article"><div class="outcome">${icon('graduation-cap', 18)}<span><b>本节目标　</b>${esc(sec.goal)}</span></div>
     ${cpu && i === 2 ? html.replace('</table>', '</table>' + chart) : html}${!cpu ? demo(c, sec) : i === 0 ? diagram() : i === 3 ? platform() : ''}

     <div class="mark-section"><button id="complete" class="btn soft">${reading(i)?.completed ? '已完成 · 取消标记' : '标记本节读完'}</button>
       <small>阅读与测验分别计入进度</small></div>
     <section class="checkpoint" id="check" aria-live="polite">${questionBox(i)}</section>
     ${state.plan ? row('decisions/' + c.id, '我的选件单 · ' + c.name, 'boxes', '把这节课的判断写入整机案例') : ''}
     <div class="section foot">${link(i ? lessonPath(i - 1) : coursePath(), icon('chevron-left') + (i ? '上一节' : '目录'))}
     ${link(last ? practicePath() : lessonPath(i + 1), (last ? '开始选件' : '下一节') + icon('arrow-right'), 'btn primary')}</div>
    </article><div class="side">
      <section class="panel box" id="readerNav">${readerNav(i)}</section>
      ${noteEditor(i)}</div></div>`
}
function notes() {
  return `<section class="panel box"><h2>${icon('sticky-note')}本课笔记</h2><textarea id="notes" aria-label="本课笔记" maxlength="6000" rows="5" placeholder="记下选购思路或疑问…">${esc(course().records.note?.value)}</textarea><div class="section"><small id="saved">${course().records.note ? '已保存' : '输入后自动保存'}</small><button id="saveNote" class="more">立即保存</button></div></section>`
}
export function studyBindings(key, i) {
  const courseId = state.current
  const notes = $('#notes'),
    label = $('#saved')
  const isSection = key === 'lesson'
  const noteKey = isSection ? sectionKey(i) : 'note'
  const slug = isSection ? state.sections[i].id : ''
  let pendingNote,
    timer,
    scrollTimer,
    track,
    active = true
  const persistNote = async () => {
    const text = notes.value
    label.textContent = '保存中…'
    try {
      await write(
        noteKey,
        'notes/' + courseId + (isSection ? '/' + slug : ''),
        {
          text,
        },
        courseId,
      )
      if (notes.value === text) label.textContent = '已保存'
    } catch (e) {
      label.textContent = '保存失败'
      toast(e.message, true)
    }
  }
  const saveNote = () => {
    clearTimeout(timer)
    timer = null
    pendingNote = persistNote()
  }
  if (notes) {
    notes.oninput = () => {
      label.textContent = '正在编辑'
      clearTimeout(timer)
      timer = setTimeout(saveNote, 500)
    }
    $('#saveNote').onclick = saveNote
  }
  if (key === 'lesson') {
    bindDemo(courseId)
    let parallel = true
    const toggle = () => {
      parallel = !parallel
      $('.diagram').outerHTML = diagram(parallel)
      $('#mode').onclick = toggle
    }
    if ($('#mode')) $('#mode').onclick = toggle
    const tips = [
      '处理器与主板首先要匹配插槽，再查看主板支持表中的最低固件版本。',
      '主板的具体型号和修订版决定要查哪张支持表。插槽相同仍可能需要更新 BIOS。',
      '准备复用内存时，同时核对 CPU 内存控制器、主板支持的代际、槽位和容量。本次 D01 练习尚未检查内存。',
    ]
    const nodes = [...document.querySelectorAll('[data-node]')]
    nodes.forEach(
      (node, n) =>
        (node.onclick = () => {
          nodes.forEach((b) => b.setAttribute('aria-pressed', b === node))
          $('#point').textContent = tips[n]
        }),
    )
    const panel = $('#check')
    let eventId = crypto.randomUUID()
    panel.onclick = async (e) => {
      if (e.target.closest('#retry')) {
        eventId = crypto.randomUUID()
        panel.innerHTML = questionBox(i, true)
        return
      }
      const answer = e.target.closest('[data-answer]')
      if (!answer) return
      const opts = [...panel.querySelectorAll('[data-answer]')]
      opts.forEach((el) => (el.disabled = true))
      try {
        await respond(questionFor(i), Number(answer.dataset.answer), eventId)
        if (!active) return
        panel.innerHTML = questionBox(i)
        $('#readerNav').innerHTML = readerNav(i)
      } catch (e) {
        opts.forEach((el) => (el.disabled = false))
        toast(e.message, true)
      }
    }
    let isRead = !!reading(i)?.completed
    let saving
    const save = () =>
      (saving = write(
        'progress',
        'reading/' + courseId + '/' + slug,
        {
          completed: isRead,
          offset: Math.max(0, Math.round(window.scrollY)),
        },
        courseId,
      ))
    track = () => {
      clearTimeout(scrollTimer)
      scrollTimer = setTimeout(() => {
        scrollTimer = null
        save().catch((e) => toast(e.message, true))
      }, 350)
    }
    const mark = $('#complete')
    mark.onclick = async () => {
      clearTimeout(scrollTimer)
      scrollTimer = null
      mark.disabled = true
      isRead = !isRead
      try {
        await save()
        if (!active) return
        mark.textContent = isRead ? '已完成 · 取消标记' : '标记本节读完'
        $('#readerNav').innerHTML = readerNav(i)
      } catch (e) {
        isRead = !isRead
        toast(e.message, true)
      } finally {
        mark.disabled = false
      }
    }
    const focus = location.hash.split('/').at(-1)
    if (focus === 'check') panel.scrollIntoView({ block: 'start' })
    else if (focus === 'note') notes.focus()
    else window.scrollTo(0, reading(i)?.offset || 0)
    save().catch((e) => toast(e.message, true))
    window.addEventListener('scroll', track)
    track.flush = () =>
      (scrollTimer ? save() : saving)?.catch((e) => toast(e.message, true))
  }
  const clear = () => {
    if (!active) return pendingNote
    active = false
    clearTimeout(scrollTimer)
    if (timer) saveNote()
    if (track) {
      window.removeEventListener('scroll', track)
      pendingNote = Promise.all([pendingNote, track.flush()])
    }
    window.removeEventListener('pagehide', clear)
    return pendingNote
  }
  window.addEventListener('pagehide', clear)
  return clear
}
function coursePicker(type) {
  return `<div class="study-picker"><label for="selectCourse">当前课程</label><select id="selectCourse">${Object.values(
    state.library,
  )
    .map(
      (c) =>
        `<option value="${type === 'quiz' ? quizPath(0, c.id) : minePath(c.id)}" ${state.current === c.id ? 'selected' : ''}>${esc(c.name)}</option>`,
    )
    .join(
      '',
    )}</select>${link(coursePath(), '查看课程' + icon('chevron-right', 15), 'more')}</div>`
}
export function quiz(i) {
  const q = state.questions[i]
  return (
    heading('测验中心', '按课程自测，每次作答均单独保存。') +
    coursePicker('quiz') +
    `<div class="split"><section class="panel box">
    <small>第 ${i + 1} / ${state.questions.length} 题</small><h2 class="question">${q.title}</h2>
    ${q.options.map((v, j) => `<button class="option" data-choice="${j}"><b>${String.fromCharCode(65 + j)}</b>${esc(v)}</button>`).join('')}
    <div id="answer" aria-live="polite"></div></section>
    <section class="panel box"><h2>答题记录</h2>
    ${state.questions
      .map((v, j) => {
        const hist = attempts().filter((a) => a.question === j)
        return row(
          quizPath(j),
          '第 ' + (j + 1) + ' 题',
          hist.length
            ? hist[0].correct
              ? 'circle-check'
              : 'circle-x'
            : 'circle-dashed',
          hist.length
            ? `${hist.length} 次 · 最近${hist[0].correct ? '正确' : '答错'}`
            : '未作答',
        )
      })
      .join('')}
    ${link(minePath(), '查看历史与错题', 'more chapter')}</section></div>`
  )
}
async function respond(question, choice, event_id) {
  const result = await api('attempts', 'POST', {
    course: state.current,
    question,
    choice,
    event_id,
  })
  state.events.unshift({
    ...result,
    kind: 'quiz',
    created: new Date().toISOString().slice(0, 19),
  })
  return result
}
export function bindQuiz(i) {
  const q = state.questions[i]
  const opts = Array.from(document.querySelectorAll('.option'))
  const event_id = crypto.randomUUID()
  opts.forEach(
    (el, choice) =>
      (el.onclick = async () => {
        opts.forEach((o) => (o.disabled = true))
        try {
          const result = await respond(i, choice, event_id)
          if (!el.isConnected) return
          opts[q.answer].classList.add('good')
          if (!result.correct) el.classList.add('wrong')
          $('#answer').innerHTML =
            `<h3>${result.correct ? '回答正确' : '再想一想 · 正确选项 ' + String.fromCharCode(65 + q.answer)}</h3><p>${q.explanation}</p><div class="actions">${link(lessonPath(q.section), '回到课程')}${link(i + 1 < state.questions.length ? quizPath(i + 1) : minePath(), i + 1 < state.questions.length ? '下一题' : '查看复盘', 'btn primary')}</div>`
          const sidebar = document.querySelector('.split section:last-child')
          const view = document.createElement('div')
          view.innerHTML = quiz(i)
          sidebar.innerHTML = view.querySelector(
            '.split section:last-child',
          ).innerHTML
        } catch (e) {
          opts.forEach((o) => (o.disabled = false))
          toast(e.message, true)
        }
      }),
  )
}
export function mine() {
  const a = attempts(),
    b = builds()
  return (
    heading(
      '我的学习',
      '在这台电脑上保存的学习记录与教学方案。',
      link(coursePath('notes'), '查看分节笔记', 'btn soft'),
    ) +
    coursePicker('mine') +
    `<div class="split"><div class="stack">
    <section class="panel box"><h2>${esc(course().name)}</h2>${row(lessonPath(progress().section), course().title, 'book-open', '已完成 ' + summary().done + ' / ' + summary().total + ' 个任务点')}
    ${row(quizPath(mistakes()[0] || 0), mistakes().length ? '复习错题' : '章节测验', 'clipboard-check', `累计答对 ${a.filter((x) => x.correct).length} / ${a.length} 次 · ${mistakes().length} 道待复习`)}</section>
    <section class="panel box"><h2>旧机升级方案</h2>${b.map((v, i) => row('saved/' + v.id, v.name, 'pc-case', when(v.created) + ' · 教学快照 ' + (b.length - i))).join('') || empty('暂无方案，先去工作台完成一次选配。')}${link('bench', '旧机升级', 'more') + '　' + link('lab', '整机方案记录', 'more')}</section>
    <section class="panel box"><h2>测验历史</h2>${a.map((v, i) => row(quizPath(v.question), v.title, v.correct ? 'circle-check' : 'circle-x', (a.slice(i + 1).some((x) => x.question === v.question) ? '复练' : '首次') + ' · ' + when(v.created) + ' · ' + (v.correct ? '正确' : '错误') + ' · ' + v.selected)).join('') || empty('暂无答题记录')}</section></div>
    <div class="side">${notes()}</div></div>`
  )
}
