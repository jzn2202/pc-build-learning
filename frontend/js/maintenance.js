import { $, api, esc, icon, popup, toast } from './shared.js'

const reasons = {
  manual: '手动备份',
  restore: '恢复前',
  upgrade: '升级前',
  import: '导入前',
}
const counts = (v) =>
  `${v.devices ?? 0} 台设备 · ${v.favorites ?? 0} 项全局收藏 · ${v.overrides ?? 0} 条修订 · ${v.profiles ?? 0} 份档案 · ${v.cards ?? 0} 张调查卡 · ${v.rigs ?? 0} 份实物方案 · ${v.builds} 份旧机方案 · ${v.lab} 份整机方案 · ${v.plans ?? 0} 份需求单 · ${v.decisions ?? 0} 项选件记录 · 实物 v${v.market ?? 1} · ${v.quotes ?? 0} 条报价`
export function maintenance(theme) {
  return `<div class="split"><div class="stack">
 <section class="panel box"><div class="section"><h2>${icon('history')}本机备份</h2><button class="btn primary" id="backup">${icon('save', 16)}立即备份</button></div>
 <p>保存需求单、选件记录、方案、实物资料、报价、示例包更新和偏好设置。备份保存在项目的 backups 目录。</p>
 <details class="real-row"><summary>跨机迁移 · 导入整库</summary><p>在原机立即备份并导出对应的迁移包。ZIP 含全部个人资料，未加密，请妥善保管。仅选择自己导出的原始文件，最大 64 MB。</p>
 <button class="btn soft" id="transferChoose">选择迁移包并预检</button><input type="file" id="transferFile" accept=".zip" hidden><p id="transferStatus" role="status"></p></details>
 <div id="backups" aria-live="polite"></div></section>
 <section class="panel box"><h2>${icon('boxes')}示例数据包</h2><p>仅用于整机模拟选配。可预览完整 JSON 包的变更和案例复查结果，确认前不写入。每包不超过 2 MB。</p>
 <div class="actions"><label class="btn soft" for="upload" tabindex="0">${icon('folder-open', 16)}选择文件并预览</label><input id="upload" type="file" accept=".json" hidden><a href="/api/v1/lab/package" class="btn" download>导出当前示例包</a></div>
 <button class="more action-link" id="auditLab">复查全部配置案例</button><p id="importStatus" role="status"></p></section></div>
 <div class="stack"><section class="panel box"><h2>${icon('boxes')}实物资料包</h2>
<p>显卡、机箱与个人报价。导出文件包含店铺和来源，分享前请核对。仅导入可信的完整 JSON 包，最大 2 MB。</p>
<div class="actions"><button class="btn soft" id="marketChoose">预览实物包</button><input id="marketFile" type="file" accept=".json" hidden><a href="/api/v1/market/package" class="btn" download>导出实物包</a></div><p id="marketStatus" role="status"></p><a href="#wiki" class="more">查看实物型号与报价</a></section><section class="panel box lab-theme"><h2>外观</h2>${theme}</section>
</div></div>`
}

export function confirm(title, content, label, action, ticket, onSaved) {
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
      if (onSaved) {
        if (apply.isConnected) $('#modal').close()
        await onSaved()
        return
      }
      sessionStorage.setItem(
        'maintenanceResult',
        action === 'market'
          ? '实物资料已更新，示例方案保持不变。'
          : action === 'imports'
            ? '已更新示例包，原有方案保留。'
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
  const transfer = $('#transferFile'),
    feedback = $('#transferStatus')
  $('#transferChoose').onclick = () => transfer.click()
  transfer.onchange = async () => {
    const file = transfer.files[0]
    if (!file) return
    transfer.disabled = true
    try {
      if (file.size > 64 * 1024 * 1024)
        throw Error('迁移包超过 64 MB，请使用原机完整备份目录迁移。')
      feedback.textContent = '正在检查清单、版本、数据完整性与可用空间…'
      const r = await api('transfers/preview', 'POST', file)
      if (!list.isConnected) return
      feedback.textContent = '已预检。取消或关闭弹窗后，本机数据保持不变。'
      confirm(
        '确认整库迁移',
        `<p>将用 ${esc(file.name)} 替换本机全部记录和设置，无法合并。其他标签页需重新加载。请先保存其他页面上的内容。</p><b>当前 · 示例包 v${r.before.catalog}</b><p>${esc(counts(r.before))}</p><b>迁移后 · 示例包 v${r.after.catalog}</b><p>${esc(counts(r.after))}</p>`,
        '替换本机数据',
        'transfers',
        r,
      )
    } catch (e) {
      feedback.textContent = e.message
    } finally {
      transfer.disabled = false
      transfer.value = ''
    }
  }
  const refresh = async () => {
    const rows = await api('backups')
    if (!list.isConnected) return
    list.innerHTML =
      rows
        .map((v, i) =>
          v.damaged
            ? `<p role="alert">备份 ${esc(v.id)} 的清单缺失或损坏。请从原机重新复制完整备份目录，或选其他备份。</p>`
            : `<div class="row"><span class="tile">${icon('history')}</span><span class="grow">${esc(reasons[v.reason])} · ${esc(new Date(v.created).toLocaleString('zh-CN', { hour12: false }))}<small>${esc(counts(v.counts))}</small><button class="more" data-export-backup="${i}">导出迁移包</button></span><button class="btn" data-restore="${i}">恢复预检</button></div>`,
        )
        .join('') || '<p>暂无备份。建议在修改数据前保存一份。</p>'
    list.querySelectorAll('[data-export-backup]').forEach(
      (btn) =>
        (btn.onclick = async () => {
          if (
            !window.confirm(
              '迁移包未加密，含个人资料和历史记录。确认保存到本机下载目录？',
            )
          )
            return
          btn.disabled = true
          try {
            const key = rows[btn.dataset.exportBackup].id
            const res = await fetch(
              '/api/v1/backups/' + encodeURIComponent(key) + '/transfer',
            )
            if (!res.ok) throw Error((await res.json()).detail)
            const a = document.createElement('a')
            a.href = URL.createObjectURL(await res.blob())
            a.download = 'pc-build-' + key + '.zip'
            a.click()
            setTimeout(() => URL.revokeObjectURL(a.href), 30000)
          } catch (e) {
            toast(e.message, true)
          } finally {
            btn.disabled = false
          }
        }),
    )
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
                `<p>将用 ${esc(new Date(entry.created).toLocaleString('zh-CN'))} 的备份替换本机全部记录（含旧版数据）、草稿、方案、示例包更新与设置。请先保存其他页面的内容，恢复后重新打开。</p>
     <b>当前 · 示例包 v${r.before.catalog}</b><p>${counts(r.before)}</p>
     <b>恢复后 · 示例包 v${r.after.catalog}</b><p>${counts(r.after)}</p>`,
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
   ${s.fen != null ? `<small>示例小计　${s.previous_fen != null ? s.previous_fen / 100 + ' → ' : ''}${s.fen / 100} 元</small>` : ''}</details>`,
      )
      .join('')
  $('#auditLab').onclick = async () => {
    try {
      const { version, scenarios } = await api('lab/audit')
      if (list.isConnected)
        popup(
          '配置案例复查',
          `<p>示例包 v${version} · ${scenarios.filter((s) => s.ok).length} / ${scenarios.length} 项符合预期</p>${rowsHtml(scenarios)}`,
        )
    } catch (e) {
      toast(e.message, true)
    }
  }
  const marketFile = $('#marketFile'),
    marketStatus = $('#marketStatus')
  $('#marketChoose').onclick = () => marketFile.click()
  marketFile.onchange = async () => {
    const file = marketFile.files[0]
    if (!file) return
    marketFile.value = ''
    marketStatus.textContent = '正在检查实物资料…'
    try {
      if (file.size > 2097152) throw Error('实物资料不能超过 2 MB')
      const r = await api('market/preview', 'POST', await file.text())
      if (!marketFile.isConnected) return
      marketStatus.textContent = r.duplicate
        ? '当前已是同一实物包。'
        : '预览完成，确认后才写入。'
      if (!r.duplicate)
        confirm(
          '更新实物资料',
          `<p>v${r.version} · ${r.count} 个型号 · ${r.quotes} 条报价。请自行核对来源和规格，格式检查不验证内容真实性。</p><b>已有组合中有 ${r.impact.count} 项长度判断变化</b>${r.impact.examples.map((c) => '<p>' + esc(c) + '</p>').join('')}${r.impact.count > 40 ? '<p>仅列前 40 项</p>' : ''}<h3>资料变化</h3>${r.changes.map((c) => '<p>' + esc(c) + '</p>').join('')}`,
          '确认更新',
          'market',
          r,
        )
    } catch (e) {
      marketStatus.textContent = e.message
    }
  }
  input.onchange = async () => {
    const file = input.files[0]
    if (!file) return
    input.disabled = true
    try {
      if (file.size > 2097152) throw Error('示例包不能超过 2 MB')
      status.textContent = '正在检查示例数据…'
      const r = await api('imports/preview', 'POST', await file.text())
      if (!input.isConnected) return
      if (r.duplicate) {
        status.textContent = '当前已是同一数据包，无需导入。'
        return
      }
      const html = `<p>示例包 v${r.version} · ${r.count} 个型号 · ${r.changes.length} 项变更</p>${rowsHtml(r.scenarios)}<details><summary>逐项查看变更</summary>${r.changes.map((s) => `<p>${esc(s)}</p>`).join('')}</details>`
      status.textContent = r.blocked
        ? '案例检查未通过，无法导入。'
        : '预览完成，等待确认。'
      if (r.blocked) popup('发现意外变化', html)
      else confirm('预览示例包', html, '确认导入', 'imports', r)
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
