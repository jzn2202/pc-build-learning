import { $, api, esc, heading, link, popup, toast } from './shared.js'
import { facts, option, labels } from './rig.js'
import { put, uid } from './rigtools.js'

const tasks = [
  [
    '装机',
    {
      inventory: '清点型号、配件与扣具',
      mount: '检查主板固定、内存和散热安装',
      wires: '核对供电与风扇接线',
      clearance: '检查空间、走线和风道',
    },
  ],
  [
    '验机',
    {
      boot: '开机并记录固件版本',
      identify: '核对容量与设备识别',
      test: '记录温度、稳定性和异常情况',
      receipt: '检查外观并保留验收记录',
    },
  ],
]
const checked = (v) => (v ? 'checked' : '')
const today = () =>
  new Date().toLocaleDateString('sv-SE', { timeZone: 'Asia/Shanghai' })
const savedIds = (desk) => desk.favorites[0]?.value.ids || []
export async function toggleFavorite(desk, id) {
  if (!id) return toast('未安装该配件')
  const ids = new Set(savedIds(desk))
  if (ids.has(id)) ids.delete(id)
  else ids.add(id)
  desk.favorites = [
    await put(
      'favorites',
      'current',
      { ids: [...ids] },
      desk.favorites[0]?.revision,
    ),
  ]
  toast(ids.has(id) ? '已加入我的收藏' : '已移出我的收藏')
}
export function correction(desk, i) {
  const v = desk.override.find((d) => d.id === i.id)?.value
  if (!v?.enabled) return ''
  const now = i.spec[v.field]
  return `<div class="real-check"><b>个人修订 · ${esc(labels[v.field] || v.field)}</b><p>我的值 ${esc(v.personal)} · 原值 ${esc(v.original ?? '未知')} · 现值 ${esc(now ?? '未知')}</p><small>${esc(v.reason)} · ${esc(v.day)} · 基准 ${esc(v.version.slice(0, 8))} · ${now !== v.original ? '基础值变化，请复核' : '仅供对照，不参与诊断'}</small></div>`
}
function amend(desk, i, digest, redraw) {
  const saved = desk.override.find((v) => v.id === i.id)
  const fields = Object.entries(i.spec).filter(
    ([, v]) => v == null || typeof v !== 'object',
  )
  popup(
    '个人规格修订',
    `<h3>${esc(i.part)}</h3>${correction(desk, i)}
 <p>每个型号保留一项修订。保存会以当前资料为新基准，替换先前的个人值。诊断仍使用目录规格。</p>
 <label>字段与当前值<select id="ovField">${fields.map(([k, v]) => option(k, (labels[k] || k) + ' · ' + (v ?? '未知'), saved?.value.field === k)).join('')}</select></label>
 <label>个人值（请注明单位）<input maxlength="160" id="ovValue" value="${esc(saved?.value.personal)}"></label>
 <label>依据或原因<input maxlength="160" id="ovWhy" value="${esc(saved?.value.reason)}"></label>
 <div class="actions"><button class="btn primary" id="ovSave">保存修订</button>${saved?.value.enabled ? '<button id="ovOff" class="btn">停用修订</button>' : ''}</div><p id="ovError" role="alert"></p>`,
  )
  async function apply(enabled) {
    const field = $('#ovField').value
    try {
      const value = enabled
        ? {
            field,
            original: i.spec[field],
            product: i.id,
            personal: $('#ovValue').value,
            reason: $('#ovWhy').value,
            day: today(),
            version: digest,
            enabled,
          }
        : { ...saved.value, enabled }
      const doc = await put('override', i.id, value, saved?.revision)
      desk.override = [doc, ...desk.override.filter((v) => v.id !== i.id)]
      if ($('#ovError')) {
        $('#modal').close()
        redraw()
      }
    } catch (e) {
      if ($('#ovError')) $('#ovError').textContent = e.message
    }
  }
  $('#ovSave').onclick = () => apply(true)
  if ($('#ovOff')) $('#ovOff').onclick = () => apply(false)
}
export function devices() {
  return (
    heading(
      '我的设备',
      '按设备记录已有配件、换件经过与验收情况。',
      link('rig', '实物装机', 'btn soft'),
    ) + '<div id="devices">正在读取本机设备…</div>'
  )
}
export function bindDevices() {
  const root = $('#devices')
  const warn = (e) => {
    if (root.dataset.dirty) {
      e.preventDefault()
      e.returnValue = true
    }
  }
  window.addEventListener('beforeunload', warn)
  loadDevices()
  return () => {
    if (
      root.dataset.dirty &&
      !window.confirm('离开将丢失未保存的设备更改，仍要离开吗？')
    )
      return false
    window.removeEventListener('beforeunload', warn)
  }
}
async function loadDevices() {
  const root = $('#devices')
  try {
    const [data, desk] = await Promise.all([api('real'), api('desk')])
    if (!root.isConnected) return
    const { items, kinds, history, presets } = data
    const sources = [
      ...history.map((d) => ({ ...d.value.plan, parent: d.id })),
      ...presets,
    ]
    const title = (id) => (id ? items[id].part : '未安装')
    let doc, form, dirty
    function open(d, template = sources[0]) {
      doc = d
      form = structuredClone(
        d?.value || {
          name: template.name,
          plan: template,
          owned: template.reused || [],
          done: [],
          review: '',
          favorites: [],
          changes: [],
        },
      )
      delete root.dataset.dirty
      dirty = false
      render()
    }
    function render() {
      const p = form.plan
      root.innerHTML = `<div class="real-tabs">${desk.device.map((v, n) => `<button class="btn ${v === doc ? 'primary' : 'soft'}" data-device="${n}">${esc(v.value.name)} · ${v.value.done.length}/8</button>`).join('')}<button class="btn" id="newDevice">＋ 新建设备</button></div>
 <div class="real-columns"><div class="stack"><section class="panel box"><div class="section"><h2>${doc ? '设备档案' : '新建设备'}</h2><small id="editStatus" role="status">${dirty ? '更改尚未保存' : doc ? '已保存 · 第 ' + doc.revision + ' 版' : '请选择起点并保存'}</small></div>
 ${doc ? `<p>源方案 · ${esc(p.name)} ${p.parent ? ' · ' + esc(p.parent.slice(-8)) : ''}</p>` : `<label>从方案或预设开始<select id="fromPlan">${sources.map((v, n) => option(n, (v.parent ? '方案 · ' : '预设 · ') + v.name + (v.parent ? ' · ' + v.parent.slice(-8) : ''), p.parent ? v.parent === p.parent : p.name === v.name)).join('')}</select></label>`}
 <label>设备名称<input id="deviceName" maxlength="100" value="${esc(form.name)}"></label>
 <p>勾选实际持有的配件。带入工作台时，这些配件会标记复用。更换型号后需重新确认持有状态与两份清单。</p>
 ${Object.entries(kinds)
   .map(
     ([
       k,
       name,
     ]) => `<div class="real-row"><div class="real-pair"><b>${name}</b><label><input type="checkbox" data-owned="${k}" ${checked(form.owned.includes(k))} ${p.parts[k] ? '' : 'disabled'}> 已有</label></div>
 <select data-component="${k}" aria-label="${name}">${k === 'gpu' ? option('', '未安装', !p.parts[k]) : ''}${Object.values(
   items,
 )
   .filter((i) => i.kind === k)
   .map((i) => option(i.id, i.name + ' · ' + i.part, i.id === p.parts[k]))
   .join('')}</select>
 ${p.parts[k] ? `<div class="real-flags"><button class="more" data-detail="${p.parts[k]}">规格与来源</button><button class="more" data-amend="${p.parts[k]}">个人修订</button></div>${correction(desk, items[p.parts[k]])}` : ''}</div>`,
   )
   .join('')}
 <label>换件理由（修改已有设备的型号时必填）<input id="swapReason" maxlength="160" value="${esc(reason)}"></label>
 <label>购后评价与验机记录<textarea rows="3" maxlength="2000" id="deviceReview">${esc(form.review)}</textarea></label>
 <div class="actions"><button id="saveDevice" class="btn primary">保存设备</button>${doc ? '<button class="btn" id="copyDevice">另存新设备</button><button class="btn soft" id="reuseDevice">带入工作台</button>' : ''}</div><p role="alert" id="deviceError"></p></section></div>
 <div class="stack"><section class="panel box"><div class="section"><h2>装机与验机</h2><b id="progress">${form.done.length} / 8</b></div>
 ${tasks
   .map(
     ([title, list]) =>
       `<h3>${title}</h3>${Object.entries(list)
         .map(
           ([k, label]) =>
             `<label class="task"><input type="checkbox" data-done="${k}" ${checked(form.done.includes(k))}> ${label}</label>`,
         )
         .join('')}`,
   )
   .join('')}
 <p>勾选仅记录个人进度，保存设备后生效。</p><button class="btn soft" id="saveTasks">保存设备与清单</button></section>
 <section class="panel box"><h2>我的收藏</h2><p>在实物工作台收藏，勾选后保存到这台设备。</p>
 ${[...new Set([...savedIds(desk), ...form.favorites])].map((id) => `<div class="real-row"><label><input type="checkbox" data-book="${id}" ${checked(form.favorites.includes(id))}> ${esc(items[id].name)}</label><div class="real-pair"><button class="more" data-detail="${id}">${esc(title(id))}</button><button class="more" data-fav="${id}">${savedIds(desk).includes(id) ? '取消全局收藏' : '恢复全局收藏'}</button></div></div>`).join('') || link('rig', '去收藏型号', 'more')}</section>
 <section class="panel box"><h2>换件记录</h2>${
   [...form.changes]
     .reverse()
     .map(
       (c) =>
         `<div class="real-check"><b>${kinds[c.kind]} · ${esc(c.day)}</b><p>${esc(title(c.old))} → ${esc(title(c.new))}</p>${esc(c.reason)}</div>`,
     )
     .join('') || '<p>保存换件后在这里查看。</p>'
 }</section>
 ${desk.override.length ? `<section class="panel box"><h2>个人修订</h2>${desk.override.map(({ id, value }) => `<button class="more" data-amend="${id}">${esc(title(id))} · ${value.enabled ? '编辑' : '已停用'}</button>${correction(desk, items[id])}`).join('')}</section>` : ''}
 </div></div>`
    }
    let reason = ''
    function switchTo(d, source) {
      if (dirty && !window.confirm('放弃本页尚未保存的设备更改？')) {
        render()
        return
      }
      reason = ''
      open(d, source)
    }
    root.oninput = (e) => {
      const t = e.target,
        { component, owned, done, book } = t.dataset
      if (t.id === 'fromPlan') return switchTo(null, sources[t.value])
      root.dataset.dirty = 'yes'
      dirty = true
      $('#editStatus').textContent = '更改尚未保存'
      if (t.id === 'deviceName') form.name = t.value
      if (t.id === 'deviceReview') form.review = t.value
      if (t.id === 'swapReason') reason = t.value
      if (component) {
        form.plan.parts[component] = t.value || null
        if (component === 'board') form.plan.bios = ''
        form.owned = form.owned.filter((k) => k !== component)
        form.done = []
        render()
      }
      if (owned || done || book) {
        const list = owned ? 'owned' : done ? 'done' : 'favorites',
          key = owned || done || book
        form[list] = form[list].filter((k) => k !== key)
        if (t.checked) form[list].push(key)
        $('#progress').textContent = form.done.length + ' / 8'
      }
    }
    async function save(copy) {
      if (!form.name.trim()) throw Error('请填写设备名称。')
      const v = structuredClone(form)
      if (doc)
        for (const [kind, old] of Object.entries(doc.value.plan.parts)) {
          const next = v.plan.parts[kind]
          if (next === old) continue
          if (!reason.trim()) throw Error('请填写换件理由，再保存设备。')
          v.changes.push({ kind, old, new: next, reason, day: today() })
        }
      v.plan.reused = v.owned
      if (copy && v.name === doc.value.name)
        v.name = v.name.slice(0, 95) + ' · 副本'
      const d = await put(
        'device',
        copy ? uid() : doc?.id || uid(),
        v,
        copy ? 0 : doc?.revision,
      )
      desk.device = [d, ...desk.device.filter((x) => x.id !== d.id)]
      reason = ''
      open(d)
      toast(copy ? '已另存新设备' : '设备与清单已保存')
    }
    root.onclick = async (e) => {
      const t = e.target.closest('button')
      if (!t) return
      const { device, detail, amend: key, fav } = t.dataset
      try {
        if (device != null) return switchTo(desk.device[device])
        if (t.id === 'newDevice') return switchTo()
        if (detail)
          return popup(
            '产品资料',
            correction(desk, items[detail]) + facts(items[detail]),
          )
        if (key) return amend(desk, items[key], data.digest, render)
        if (fav) {
          await toggleFavorite(desk, fav)
          render()
          return
        }
        if (['saveTasks', 'saveDevice', 'copyDevice'].includes(t.id)) {
          root.inert = true
          try {
            await save(t.id === 'copyDevice')
          } finally {
            root.inert = false
          }
        }
        if (t.id === 'reuseDevice') {
          if (dirty) throw Error('请先保存当前设备。')
          if (
            desk.draft.length &&
            !window.confirm(
              '要用此设备替换工作台草稿吗？已保存的方案和档案将保留。',
            )
          )
            return
          await put(
            'draft',
            'current',
            { ...form.plan, name: form.name, reused: form.owned },
            desk.draft[0]?.revision,
          )
          location.hash = 'rig'
        }
      } catch (e) {
        if (root.isConnected) {
          $('#deviceError').textContent = e.message
          toast(e.message)
        }
      }
    }
    open(desk.device[0])
  } catch (e) {
    root.textContent = e.message
  }
}
