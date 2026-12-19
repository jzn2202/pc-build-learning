import {
  $,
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

export function courses() {
  return (
    heading('系统课程', '按顺序完成快速入门，或直接跳到需要的知识点。') +
    `<section class="panel box">
    <div class="itemhero">${art(0)}<div><small>快速入门 · 第 1 课</small><h2>CPU 的核心、线程、频率与性能</h2></div></div>
    ${state.sections.map((s, i) => row('lesson/' + i, '0' + (i + 1) + '　' + s.title, 'book-open', i === progress().section && state.records.progress ? '上次阅读位置' : '')).join('')}
    ${row('bench', '课后任务 · 为旧主板选择 CPU', 'wrench')}
    ${row('quiz', '章节自测', 'clipboard-check')}
    </section><p class="muted">当前开放第 1 课。其他配件的选购要点可在硬件百科查看。</p>`
  )
}
function diagram(parallel = true) {
  return `<div class="diagram"><div class="section"><b>4 个核心 · 8 份工作</b><button id="mode" class="btn soft">${parallel ? '改为串行' : '改为并行'}</button></div>${Array.from({ length: 4 }, (_, i) => `<div class="lane">核心 ${i + 1} ${Array.from({ length: 8 }, (_, j) => `<i class="${parallel ? (j < 2 ? 'on' : '') : i === 0 ? 'on' : ''}">${parallel ? (j < 2 ? i * 2 + j + 1 : '') : i === 0 ? j + 1 : ''}</i>`).join('')}</div>`).join('')}<p>${parallel ? '并行 · 工作可独立进行，理想情况下需要 2 轮。' : '串行 · 每份工作依赖上一份结果，需要 8 轮。'}</p></div>`
}
function platform() {
  return `<div class="diagram"><b>查看处理器与主板的关系</b>
  <div class="chain">${[0, 2, 3].map((part, i) => `<button class="btn" data-node="${i}" aria-pressed="${i === 0}">${art(part)}${['处理器', '主板', '内存'][i]}</button>`).join(icon('chevron-right', 16))}</div>
  <p id="point" aria-live="polite">处理器与主板首先要匹配插槽，再查看主板支持表中的最低固件版本。</p></div>`
}
export function lesson(i) {
  const sec = state.sections[i]
  const html = sec.html.replaceAll(
    '<a href=',
    '<a target="_blank" rel="noopener" href=',
  )
  const chart = `<div class="diagram"><b>Cinebench R23 多核 · 分数越高越好</b><div class="bar">7600 <i style="width:62%"></i>14,344</div><div class="bar">7700 <i style="width:80%"></i>18,373</div><small>TechSpot · 默认设置，未开启 PBO</small></div>`
  return `<div class="heading"><div><small>快速入门　/　第 1 课　/　第 ${i + 1} 节，共 4 节</small><h1>${sec.title}</h1></div>${link('bench', icon('wrench') + '装机工作台', 'btn soft')}</div>
   <div class="split"><article class="panel box article">
     ${i === 2 ? html.replace('</table>', '</table>' + chart) : html}${i === 0 ? diagram() : i === 3 ? platform() : ''}
     <div class="section foot">${link(i ? 'lesson/' + (i - 1) : 'courses', icon('chevron-left') + (i ? '上一节' : '目录'))}
     ${link(i === 3 ? 'bench' : 'lesson/' + (i + 1), (i === 3 ? '开始选件' : '下一节') + icon('arrow-right'), 'btn primary')}</div>
    </article><div class="side">
      <section class="panel box"><h2>本课目录</h2>${state.sections.map((s, j) => link('lesson/' + j, '0' + (j + 1) + '　' + s.title, 'chapter ' + (j === i ? 'current' : ''))).join('')}
       <button id="complete" class="btn soft full">${icon('circle-check')}${progress().completed ? '已完成 · 取消标记' : '标记本课完成'}</button>
       ${link('quiz', '去做章节自测' + icon('arrow-right', 16), 'more chapter')}</section>
      ${notes()}</div></div>`
}
function notes() {
  return `<section class="panel box"><h2>${icon('sticky-note')}本课笔记</h2><textarea id="notes" aria-label="本课笔记" maxlength="6000" rows="5" placeholder="记下选购思路或疑问…">${esc(state.records.note?.value)}</textarea><div class="section"><small id="saved">${state.records.note ? '已保存' : '输入后自动保存'}</small><button id="saveNote" class="more">立即保存</button></div></section>`
}
export function studyBindings(key, i) {
  const notes = $('#notes'),
    label = $('#saved')
  let timer,
    scrollTimer,
    track,
    active = true
  const saveNote = async () => {
    const text = notes.value
    label.textContent = '保存中…'
    try {
      await write('note', 'notes/cpu', { text })
      if (notes.value === text) label.textContent = '已保存'
    } catch (e) {
      label.textContent = '保存失败'
      toast(e.message, true)
    }
  }
  if (notes) {
    notes.oninput = () => {
      label.textContent = '正在编辑'
      clearTimeout(timer)
      timer = setTimeout(saveNote, 500)
    }
    $('#saveNote').onclick = () => {
      clearTimeout(timer)
      saveNote()
    }
  }
  if (key === 'lesson') {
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
    const save = (completed = progress().completed) =>
      write('progress', 'progress/cpu', {
        section: i,
        completed,
        offset: Math.max(0, Math.round(window.scrollY)),
      })
    track = () => {
      clearTimeout(scrollTimer)
      scrollTimer = setTimeout(
        () => save().catch((e) => toast(e.message, true)),
        350,
      )
    }
    $('#complete').onclick = async () => {
      clearTimeout(scrollTimer)
      const completed = !progress().completed
      await save(completed)
      if (!$('#complete')) return
      $('#complete').innerHTML =
        icon('circle-check') +
        (completed ? '已完成 · 取消标记' : '标记本课完成')
      window.dispatchEvent(new Event('refreshnav'))
    }
    if (progress().section === i) window.scrollTo(0, progress().offset)
    save().catch((e) => toast(e.message, true))
    window.addEventListener('scroll', track)
  }
  const clear = () => {
    if (!active) return
    active = false
    clearTimeout(timer)
    clearTimeout(scrollTimer)
    if (notes && notes.value !== (state.records.note?.value || '')) saveNote()
    if (track) window.removeEventListener('scroll', track)
    window.removeEventListener('pagehide', clear)
  }
  window.addEventListener('pagehide', clear)
  return clear
}
export function quiz(i) {
  const q = state.questions[i]
  return (
    heading('测验中心', 'CPU 章节自测 · 每次作答均单独保存') +
    `<div class="split"><section class="panel box">
    <small>第 ${i + 1} / ${state.questions.length} 题</small><h2 class="question">${q.title}</h2>
    ${q.options.map((v, j) => `<button class="option" data-choice="${j}"><b>${String.fromCharCode(65 + j)}</b>${esc(v)}</button>`).join('')}
    <div id="answer" aria-live="polite"></div></section>
    <section class="panel box"><h2>答题记录</h2>
    ${state.questions
      .map((v, j) => {
        const hist = attempts().filter((a) => a.question === j)
        return row(
          'quiz/' + j,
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
    ${link('mine', '查看历史与错题', 'more chapter')}</section></div>`
  )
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
          const result = await api('attempts', 'POST', {
            question: i,
            choice,
            event_id,
          })
          state.events.unshift({
            ...result,
            kind: 'quiz',
            created: new Date().toISOString().slice(0, 19),
          })
          if (!el.isConnected) return
          opts[q.answer].classList.add('good')
          if (!result.correct) el.classList.add('wrong')
          $('#answer').innerHTML =
            `<h3>${result.correct ? '回答正确' : '再想一想 · 正确选项 ' + String.fromCharCode(65 + q.answer)}</h3><p>${q.explanation}</p><div class="actions">${link('lesson/' + q.section, '回到课程')}${link(i + 1 < state.questions.length ? 'quiz/' + (i + 1) : 'mine', i + 1 < state.questions.length ? '下一题' : '查看复盘', 'btn primary')}</div>`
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
    heading('我的学习', '在这台电脑上保存的学习记录与教学方案。') +
    `<div class="split"><div class="stack">
    <section class="panel box"><h2>快速入门</h2>${row('lesson/' + progress().section, 'CPU 的核心、线程、频率与性能', 'book-open', progress().completed ? '已标记完成' : state.records.progress ? '继续阅读 · 第 ' + (progress().section + 1) + ' 节' : '还未开始')}
    ${row(mistakes().length ? 'quiz/' + mistakes()[0] : 'quiz', mistakes().length ? '复习错题' : '章节测验', 'clipboard-check', `累计答对 ${a.filter((x) => x.correct).length} / ${a.length} 次 · ${mistakes().length} 道待复习`)}</section>
    <section class="panel box"><h2>我的方案</h2>${b.map((v, i) => row('saved/' + v.id, v.name, 'pc-case', when(v.created) + ' · 教学快照 ' + (b.length - i))).join('') || empty('暂无方案，先去工作台完成一次选配。')}${link('bench', '打开装机工作台', 'more')}</section>
    <section class="panel box"><h2>测验历史</h2>${a.map((v, i) => row('quiz/' + v.question, v.title, v.correct ? 'circle-check' : 'circle-x', (a.slice(i + 1).some((x) => x.question === v.question) ? '复练' : '首次') + ' · ' + when(v.created) + ' · ' + (v.correct ? '正确' : '错误') + ' · ' + v.selected)).join('') || empty('暂无答题记录')}</section></div>
    <div class="side">${notes()}</div></div>`
  )
}
