import { $, api, esc, icon, popup, toast } from './shared.js'

const reasons = {
  manual: '手动备份',
  restore: '恢复前',
  upgrade: '升级前',
  import: '导入前',
}
const counts = (v) =>
  `${v.notes} 份笔记 · ${v.attempts} 次课程答题 · ${v.topic_attempts ?? 0} 次专题答题 · ${v.builds} 份旧机方案 · ${v.lab} 份整机方案 · ${v.plans ?? 0} 份需求单 · ${v.decisions ?? 0} 项选件记录`
export function maintenance(theme) {
  return `<div class="split"><div class="stack">
 <section class="panel box"><div class="section"><h2>${icon('history')}本机备份</h2><button class="btn primary" id="backup">${icon('save', 16)}立即备份</button></div>
 <p>保存学习进度、笔记、测验、方案、教学包更新和偏好设置。备份保存在项目的 backups 目录。</p>
 <div id="backups" aria-live="polite"></div></section>
 <section class="panel box"><h2>${icon('boxes')}教学数据包</h2><p>仅用于整机选配练习。可预览完整 JSON 包的变更和案例复查结果，确认前不写入。每包不超过 2 MB。</p>
 <div class="actions"><label class="btn soft" for="upload" tabindex="0">${icon('folder-open', 16)}选择文件并预览</label><input id="upload" type="file" accept=".json" hidden><a href="/api/v1/lab/package" class="btn" download>导出当前教学包</a></div>
 <button class="more chapter" id="auditLab">复查全部教学案例</button><p id="importStatus" role="status"></p></section></div>
 <div class="stack"><section class="panel box lab-theme"><h2>外观</h2>${theme}</section>
 <section class="panel box"><h2>AI 学习助手</h2><p>尚未启用。课程、测验与装机检查均可离线使用。</p></section></div></div>`
}

function confirm(title, content, label, action, ticket) {
  popup(
    title,
    `<div class="maintenance-review">${content}</div><p>确认后会先备份当前数据，再执行操作。</p><div class="actions"><button class="btn" data-close>取消</button><button class="btn primary" id="applyChange">${label}</button></div><p role="alert" id="changeError"></p>`,
  )
  const apply = $('#applyChange'),
    error = $('#changeError')
  apply.onclick = async () => {
    apply.disabled = true
    const { preview, base, sha256 } = ticket
    try {
      await api(action + '/apply', 'POST', { preview, base, sha256 })
      sessionStorage.setItem(
        'maintenanceResult',
        action === 'imports'
          ? '已更新教学包，原有方案保留。'
          : '已恢复本机数据，恢复前的内容已自动备份。',
      )
      location.reload()
    } catch (e) {
      error.textContent = e.message
    }
  }
}

export async function bindMaintenance() {
  const message = sessionStorage.getItem('maintenanceResult')
  if (message) {
    toast(message)
    sessionStorage.removeItem('maintenanceResult')
  }
  const list = $('#backups'),
    create = $('#backup'),
    input = $('#upload'),
    status = $('#importStatus')
  const refresh = async () => {
    const rows = await api('backups')
    if (!list.isConnected) return
    list.innerHTML =
      rows
        .map(
          (v, i) =>
            `<div class="row"><span class="tile">${icon('history')}</span><span class="grow">${esc(reasons[v.reason])} · ${esc(new Date(v.created).toLocaleString('zh-CN', { hour12: false }))}<small>${esc(counts(v.counts))}</small></span><button class="btn" data-restore="${i}">恢复预检</button></div>`,
        )
        .join('') || '<p>暂无备份。建议在修改数据前保存一份。</p>'
    list.querySelectorAll('[data-restore]').forEach(
      (btn) =>
        (btn.onclick = async () => {
          const entry = rows[btn.dataset.restore]
          btn.disabled = true
          try {
            const r = await api('restores/preview', 'POST', { id: entry.id })
            if (btn.isConnected)
              confirm(
                '恢复本机数据',
                `<p>将用 ${esc(new Date(entry.created).toLocaleString('zh-CN'))} 的备份替换本机学习记录、草稿、方案、教学包更新与设置。请先保存其他页面的内容，恢复后重新打开。</p>
     <b>当前 · 教学包 v${r.before.catalog}</b><p>${counts(r.before)}</p>
     <b>恢复后 · 教学包 v${r.after.catalog}</b><p>${counts(r.after)}</p>`,
                '确认恢复',
                'restores',
                r,
              )
          } catch (e) {
            toast(e.message, true)
          } finally {
            btn.disabled = false
          }
        }),
    )
  }
  create.onclick = async () => {
    create.disabled = true
    try {
      await api('backups', 'POST', {})
      await refresh()
      toast('已创建本机备份')
    } catch (e) {
      toast(e.message, true)
    } finally {
      create.disabled = false
    }
  }
  $('label[for=upload]').onkeydown = (e) => {
    if (['Enter', ' '].includes(e.key)) {
      e.preventDefault()
      input.click()
    }
  }
  const rowsHtml = (rows) =>
    rows
      .map(
        (
          s,
        ) => `<details class="audit-row"><summary>${esc(s.name)} · ${s.ok ? '符合预期' : '与预期不符'}</summary>
   <small>预期　${esc(JSON.stringify(s.expected ?? '待核对'))}</small><small>实际　${esc(JSON.stringify(s.actual))}</small>
   ${s.previous ? `<small>原结果　${esc(JSON.stringify(s.previous))}</small>` : ''}
   ${s.fen != null ? `<small>教学小计　${s.previous_fen != null ? s.previous_fen / 100 + ' → ' : ''}${s.fen / 100} 元</small>` : ''}</details>`,
      )
      .join('')
  $('#auditLab').onclick = async () => {
    try {
      const { version, scenarios } = await api('lab/audit')
      if (list.isConnected)
        popup(
          '教学案例复查',
          `<p>教学包 v${version} · ${scenarios.filter((s) => s.ok).length} / ${scenarios.length} 项符合预期</p>${rowsHtml(scenarios)}`,
        )
    } catch (e) {
      toast(e.message, true)
    }
  }
  input.onchange = async () => {
    const file = input.files[0]
    if (!file) return
    input.disabled = true
    try {
      if (file.size > 2097152) throw Error('教学包不能超过 2 MB')
      status.textContent = '正在检查教学数据…'
      const r = await api('imports/preview', 'POST', await file.text())
      if (!input.isConnected) return
      if (r.duplicate) {
        status.textContent = '当前已是同一数据包，无需导入。'
        return
      }
      const html = `<p>教学包 v${r.version} · ${r.count} 个型号 · ${r.changes.length} 项变更</p>${rowsHtml(r.scenarios)}<details><summary>逐项查看变更</summary>${r.changes.map((s) => `<p>${esc(s)}</p>`).join('')}</details>`
      status.textContent = r.blocked
        ? '案例检查未通过，无法导入。'
        : '预览完成，等待确认。'
      if (r.blocked) popup('发现意外变化', html)
      else confirm('预览教学包', html, '确认导入', 'imports', r)
    } catch (e) {
      status.textContent =
        e instanceof SyntaxError ? '无法解析 JSON，请检查文件。' : e.message
    } finally {
      input.disabled = false
      input.value = ''
    }
  }
  try {
    await refresh()
  } catch (e) {
    list.textContent = e.message
  }
}
