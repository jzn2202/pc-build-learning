// Run from the checkout with Playwright Core and Chrome installed.
const { chromium } = require('playwright-core')
const { execFileSync } = require('node:child_process')
const fs = require('node:fs')
const path = require('node:path')
const assert = require('node:assert/strict')
const base = path.resolve(__dirname, '..')
const sandbox = fs.mkdtempSync(
  path.join(require('node:os').tmpdir(), 'pc learn-'),
)
const data = path.join(sandbox, '隔离数据')
const screenshots = path.join(base, 'docs', 'screenshots')
const env = { ...process.env, PC_LEARN_DATA: data, PC_LEARN_NO_BROWSER: '1' }
const command = (op) =>
  execFileSync(
    process.env.ComSpec,
    ['/d', '/c', path.join(base, op + '装机助手.bat')],
    { cwd: sandbox, env, windowsHide: true, timeout: 35000 },
  )
    .toString()
    .trim()
async function test() {
  let browser,
    started = false
  const errors = []
  try {
    fs.mkdirSync(screenshots, { recursive: true })
    const url = command('启动')
    started = true
    console.log(url)
    assert.equal(command('启动'), url)
    browser = await chromium.launch({ channel: 'chrome', headless: true })
    const context = await browser.newContext({
      viewport: { width: 1440, height: 950 },
      colorScheme: 'light',
    })
    const page = await context.newPage()
    page.setDefaultTimeout(4500)
    page.on('pageerror', (e) => errors.push(e.message))
    page.on('response', (r) => {
      if (
        r.status() >= 400 &&
        !(r.status() === 422 && r.url().endsWith('/imports/preview'))
      )
        errors.push([r.status(), r.url()])
    })
    page.on('console', (m) => {
      if (m.type() === 'error') console.error(m.text())
    })
    await context.route('**/*', (route) => {
      if (route.request().url().startsWith('http://127.0.0.1:'))
        return route.continue()
      errors.push(route.request().url())
      return route.abort()
    })
    const click = (sel) => page.locator(sel).first().click()
    const has = (s, sel = 'main') =>
      page.locator(sel).getByText(s, { exact: false }).first().waitFor()
    const snap = async (name) => {
      const file = path.join(screenshots, name + '.png')
      if (
        fs.existsSync(file) &&
        !['1', name].includes(process.env.PC_LEARN_SCREENSHOTS)
      )
        return
      await page.locator('#toast').waitFor({ state: 'hidden' })
      await page.evaluate(() =>
        Promise.all([...document.images].map((im) => im.decode())),
      )
      await page.screenshot({
        path: file,
        fullPage: !['builder-preview'].includes(name),
      })
    }
    await page.goto(url)

    await has('17 个虚构型号')
    await snap('builder-home')
    await click('main a[href="#rig"]')
    await has('370 个型号')
    await has('已知小计', '#realReport')
    await click('#scores')
    await has('Blender', '#modal')
    await click('#modal [data-close]')
    await click('[data-start="2"]')
    await has('显卡长度', '#realReport')
    await snap('builder-real')
    await click('#saveRig')
    await has('查看快照')
    await click('[data-show="0"]')
    await has('3A 游戏', '#modal')
    await click('#modal [data-close]')
    await click('#profiles')
    await click('#addProfile')
    await has('载入档案', '#modal')
    await click('#modal [data-close]')
    await click('[data-pick="cpu"]')
    await has('已暂存候选', '#toast')
    await click('#parseList')
    await page.fill('#bill', '电源 750W 450 元\n2TB NVMe\n双塔风冷')
    await click('#readBill')
    await has('价格 450', '#modal')
    assert.equal(await page.inputValue('[data-line="0"]'), '')
    await click('#modal [data-close]')
    await click('#parseList')
    await page.fill('#bill', '显卡 DUAL-RTX5060TI-O16G × 1')
    await click('#readBill')
    await page.selectOption('[data-line="0"]', 'dual-5060ti')
    await click('#acceptBill')
    await click('[data-reuse="disk"]')
    await page.fill('[data-prop="name"]', '升级版')
    await has('本机草稿已保存')
    await click('#saveRig')
    await has('升级版', '#realHistory')
    await click('#compareReal')
    await has('缺价，无法计算差额', '#modal')
    await click('#modal [data-close]')
    await click('#optimizer')
    await click('#runSearch')
    await has('全品类已查', '#modal')
    await click('#modal [data-close]')
    await click('#realCalc')
    await page.selectOption('#whichCalc', '1')
    await has('12000', '#answer')
    await click('#modal [data-close]')
    await page.evaluate(() => {
      window.print = () => {}
    })
    await click('[data-print="0"]')
    const pdf = await page.pdf({
      format: 'A4',
      path: path.join(sandbox, 'real.pdf'),
    })
    assert.ok(pdf.length > 20000)
    await page.evaluate(() => window.dispatchEvent(new Event('afterprint')))
    await page.reload()
    await has('已恢复本机草稿')
    assert.equal(await page.inputValue('[data-prop="name"]'), '升级版')
    await click('#shortlist')
    await has('移出', '#modal')
    await click('#modal [data-close]')
    await click('[data-favorite="gpu"]')
    await has('取消收藏')
    await click('main a[href="#devices"]')
    await page.fill('#deviceName', '剪辑主机')
    await click('[data-owned="cpu"]')
    page.once('dialog', (d) => d.dismiss())
    await click('nav a[href="#home"]')
    await page.waitForURL('**/#devices')
    assert.equal(await page.inputValue('#deviceName'), '剪辑主机')
    await click('[data-book]')
    await click('[data-done="inventory"]')
    await click('#saveDevice')
    await has('已保存 · 第 1 版')
    await click('[data-amend="dual-5060ti"]')
    await page.selectOption('#ovField', 'length')
    await page.fill('#ovValue', '320 mm')
    await page.fill('#ovWhy', '临时测量，待核对')
    await click('#ovSave')
    await has('我的值 320 mm')
    const other = await context.newPage()
    other.setDefaultTimeout(5000)
    await other.goto(url + '#devices')
    await other.fill('#deviceReview', '副本验收记录')
    await page.selectOption('[data-component="gpu"]', 'prime-5070')
    await has('0 / 8', '#devices')
    await click('#saveDevice')
    await has('请填写换件理由', '#deviceError')
    await page.fill('#swapReason', '调整显存需求')
    await click('[data-done="inventory"]')
    await click('[data-done="mount"]')
    await click('#saveTasks')
    await has('已保存 · 第 2 版')
    await other.click('#saveDevice')
    await other.getByText('另一页面已更新').first().waitFor()
    assert.equal(await other.inputValue('#deviceReview'), '副本验收记录')
    await other.click('#copyDevice')
    await other.locator('[data-device]').first().waitFor()
    await other.getByText('剪辑主机 · 副本').first().waitFor()
    await other.close()
    await page.reload()
    await has('剪辑主机 · 副本')
    await click('[data-device="1"]')
    await has('调整显存需求')
    assert.equal(await page.inputValue('#deviceReview'), '')
    await snap('builder-devices')
    page.once('dialog', (d) => d.accept())
    await click('#reuseDevice')
    await has('已恢复本机草稿')
    assert.equal(await page.inputValue('[data-kind="gpu"]'), 'prime-5070')
    assert.ok(await page.isChecked('[data-reuse="cpu"]'))
    assert.ok(await page.isChecked('[data-reuse="disk"]'))
    await click('nav a[href="#home"]')
    await click('#search')
    await page.fill('#query', '课程')
    await has('未找到结果', '#modal')
    await page.fill('#query', 'LAB-MINI')
    await click('#results a')
    await has('LAB-MINI', '#catalog')
    await has('模拟负载', '#catalog')
    await snap('builder-catalog')
    await click('nav a[href="#wiki"]')
    await has('显卡限长 315 mm')
    await has('余量 11 mm', '[data-product=prime-5070]')
    await has('超出 14 mm', '[data-product=tuf-5070]')
    await snap('builder-market')
    await page.setViewportSize({ width: 390, height: 900 })
    await snap('builder-market-mobile')
    await page.setViewportSize({ width: 1440, height: 950 })
    await page.selectOption('#gpuChip', 'RTX 5070')
    await has('匹配 2 张')
    await click('#fitOnly')
    assert.equal(await page.locator('.market-card').count(), 1)
    await page.selectOption('#caseLayout', 'radiator360')
    await has('限长待核实')
    assert.equal(await page.locator('.market-card').count(), 0)
    await page.selectOption('#casePick', 'north')
    await click('#fitOnly')
    await has('超出 4 mm', '[data-product=prime-5070]')
    await page.selectOption('#caseLayout', 'fan')
    await has('余量 51 mm', '[data-product=prime-5070]')
    await click('#search')
    await page.fill('#query', 'DUAL-RTX5060TI-O16G')
    await click('#results a')
    await has('余量 86 mm', '[data-product=dual-5060ti]')
    await click('[data-product=dual-5060ti] summary')
    await has('1 × 8-pin')
    await page.selectOption('#casePick', 'north')
    await page.selectOption('#caseLayout', 'radiator360')
    await click('#fitOnly')
    await click('[data-quote=dual-5060ti]')
    await page.fill('[name=shop]', '隔离样本')
    await page.fill('[name=amount]', '1234.56')
    await page.fill('[name=url]', 'https://example.org/item')
    await page.fill('[name=location]', '临时报价')
    await click('#quoteForm .primary')
    await has('确认单件报价', '#modal')
    await click('#applyChange')
    await has('有效最低价 ¥1,234.56', '[data-product=dual-5060ti]')
    await has('余量 71 mm', '[data-product=dual-5060ti]')
    assert.equal(await page.locator('.market-card').count(), 1)
    assert.ok(await page.isChecked('#fitOnly'))
    await click('nav a[href="#settings"]')
    await has('1 条报价')
    const marketPack = await page.evaluate(async () =>
      (await fetch('/api/v1/market/package')).json(),
    )
    marketPack.version++
    marketPack.gpus[0].length = 318
    await page.locator('#marketFile').setInputFiles({
      name: 'check.json',
      mimeType: 'application/json',
      buffer: Buffer.from(JSON.stringify(marketPack)),
    })
    await has('304.0 → 318.0', '#modal')
    await has('长度满足 → 超长', '#modal')
    await click('#modal [data-close]')
    await click('nav a[href="#wiki"]')
    await has('余量 11 mm', '[data-product=prime-5070]')
    for (const route of [
      'courses',
      'lesson/ram/0',
      'topic/display',
      'scenes',
      'quiz',
      'mine',
      'lab/gpu',
      'practice',
    ]) {
      await page.goto(url + '#' + route)
      await has('17 个虚构型号')
      assert.equal(new URL(page.url()).hash, '#home')
    }
    await click('a[href="#foundations"]')
    await has('30 GB', '#needsResult')
    await page.fill('[name=peripherals]', '8000')
    await has('请为主机留出预算')
    await page.fill('[name=peripherals]', '700')
    await has('7,300')
    await page.fill('[name=machines]', '')
    await has('确认虚拟机数量和运行方式')
    await page.fill('[name=machines]', '2')
    await page.selectOption('[name=timing]', 'alternate')
    await has('峰值为 20 GB')
    await page.selectOption('[name=monitor]', '1440p144')
    await page.fill('[name=game]', '模拟赛车 · 高画质')
    await click('#needs button')
    await has('已保存到本机')
    await page.reload()
    await has('已保存到本机')
    await snap('builder-plan')
    await click('#planLab a')
    await has('模拟赛车 · 高画质')
    await has('6,569')
    await click('#labReport section:last-child details summary')
    await has('估算需 20 GB', '#labReport')
    await page.selectOption('#pick-ram', 'd4')
    await has('需求单内存峰值', '#labReport')
    await click('#resetLab')
    await has('6,569')
    assert.equal(await page.inputValue('#labBudget'), '8000')
    assert.equal(await page.inputValue('[data-layout=monitor]'), '1440p144')
    await click('.plan-back a')
    await has('已保存到本机')
    await click('a[href="#decisions/cpu"]')
    for (const kind of [
      'cpu',
      'gpu',
      'board',
      'disk',
      'psu',
      'cooler',
      'case',
    ]) {
      await click('.parts-path a[href="#decisions/' + kind + '"]')
      await page.waitForSelector(
        '.parts-path a[aria-current][href="#decisions/' + kind + '"]',
      )
      await has('整机 ¥', '#choiceReport')
      assert.ok((await page.locator('.choice-grid input').count()) >= 2)
    }
    await click('.parts-path a[href="#decisions/ram"]')
    await has('内存选配')
    await click('input[name=candidate][value="1"]')
    await has('需求单内存峰值', '#choiceReport')
    await click('input[name=candidate][value="0"]')
    const reason = '轮流运行需 20 GB，32 GB 还有余量。'
    await page.fill('[name=reason]', reason)
    await page.fill('[name=alternative]', '16 GB 容量不足，代际也不符。')
    await page.fill('[name=evidence]', '示例手册 R1 · 内存规格')
    await page.fill('[name=pending]', '实际负载下的占用峰值')
    await click('input[name=candidate][value="1"]')
    assert.equal(await page.inputValue('[name=reason]'), '')
    await page.fill('[name=reason]', '另一个候选，暂不采用')
    await click('input[name=candidate][value="0"]')
    assert.equal(await page.inputValue('[name=reason]'), reason)
    await click('#choiceForm a[href="#wiki/ram"]')
    await click('#catalog a[href="#decisions/ram"]')
    await has('页内暂存')
    assert.equal(await page.inputValue('[name=reason]'), reason)
    await click('#saveDecision')
    await has('已记录 1 / 8')
    await page.reload()
    await has(reason, '#chosenList')
    await has('6,569', '#choiceReport')
    await snap('builder-decisions')
    await click('#decisions a[href="#lab/plan"]')
    await has('6,569')
    await page.selectOption('#pick-ram', 'd4')
    await has('需求单内存峰值', '#labReport')
    await click('#saveLab')
    await has('不附上原型号的理由', '#modal')
    await click('[data-close]')
    await click('#resetLab')
    await has('6,569')
    await click('#saveLab')
    await has('1 项选件记录', '#modal')
    await click('#labCommit')
    await click('#labSaved button')
    await click('.choice-history summary')
    await has(reason, '.choice-history')
    await click('[data-close]')
    await page.selectOption('#pick-disk', 's2')
    await has('6,869')
    await click('#saveLab')
    await page.fill('#labName', '换成两 TB 硬盘')
    await click('#labCommit')
    await has('换成两 TB 硬盘')
    await click('#labSaved button')
    await click('#modal a[href^="#compare/"]')
    await has('减少 ¥ 300')
    await has('N2 · 2 TB', '.compare-row.changed')
    await click('.compare-picks a')
    await has('增加 ¥ 300')
    await page.locator('#toast').waitFor({ state: 'hidden' })
    await snap('builder-compare')
    await click('main a[href="#lab"]')
    await has('3,159')
    await click('a[href="#bench"]')
    await click('[data-cpu=A]')
    await has('明确冲突')
    await click('[data-cpu=B]')
    await has('待核实')
    await click('#manual')
    await click('#modal button.btn')
    await page.selectOption('#bios', 'V3')
    await has('满足最低版本')
    await page.fill('#reason', '兼容旧主板')
    await click('#snapshot')
    await click('#commit')
    await page.waitForSelector('#modal', { state: 'hidden' })

    await click('header [data-theme-choice=dark]')
    await click('nav a[href="#builds"]')
    await has('旧机升级 · 方案 1')
    await click('#recent a[href^="#lab/saved/"]')
    await has('换成两 TB 硬盘', '#modal')
    await click('[data-close]')
    await click('nav a[href="#builds"]')
    await snap('builder-saved')
    await page.goto('about:blank')
    command('停止')
    const url2 = command('启动')
    await page.goto(url2 + '#builds')
    await has('方案 1')
    assert.equal(await page.locator('html').getAttribute('data-theme'), 'dark')
    await click('a[href^="#saved/"]')
    await has('兼容旧主板')
    await click('header [data-theme-choice=system]')
    await click('nav a[href="#lab"]')
    await click('main a[href="#bench"]')
    await has('满足最低版本')
    assert.deepEqual(await page.locator('#items .grow').allTextContents(), [
      '处理器 B · S1',
      '独显 G · 示例版',
      '主板 M · R1 / S1',
      '示例套装 · 16 GB × 2',
      '示例 SSD · 1 TB',
      '示例电源 · 650 W',
      '示例塔式风冷',
      '示例中塔机箱',
    ])
    await click('header [data-theme-choice=light]')
    await click('main a[href="#lab"]')
    await has('3,159')
    await click('[data-scenario=graphics]')
    await has('5,869')
    await click('#labKits')
    await has('6,069')
    await click('#labKits')
    await has('5,869')
    await click('.layout-groups details:first-child summary')
    await page.selectOption('[data-layout=second]', 's1')
    await page.selectOption('[data-layout=sata]', 'SATA2')
    await page.selectOption('[data-layout=expansion]', 'slot2')
    await has('SATA 1 空闲')
    await has('第 4 位空闲')
    await snap('builder-layout')
    await has('超出预算 ¥289.00')
    await page.selectOption('[data-layout=sata]', 'SATA1')
    await has('有 2 项需要处理')
    await page.selectOption('[data-layout=expansion]', 'slot4')
    await has('有 1 项需要处理')
    await page.fill('#labBudget', '6300')
    await has('已检查项未发现冲突')
    await page.fill('[data-layout=ram_sets]', '2')
    await has('4 / 2 槽')
    await click('.layout-groups details:nth-child(2) summary')
    await page.selectOption('[data-layout=workload]', 'inference')
    await page.fill('[data-layout=sessions]', '3')
    await has('需 10 GB')
    await click('.layout-groups details:nth-child(3) summary')
    await click('[data-reuse=gpu]')
    await has('复用　G8')
    assert.equal(await page.locator('#pick-gpu').isDisabled(), true)
    await click('#resetLab')
    await has('5,869')
    await click('[data-scenario=research]')
    await has('已知小计')
    await click('[data-scenario=fit]')
    await has('超出 20 mm')
    await click('#trialButton')
    await page.selectOption('#trialKind', 'gpu')
    await has('仅知芯片时待查', '#modal')
    await page.selectOption('#trialItem', 'mini')
    await has('显卡长度 · 冲突 → 通过', '#modal')
    await snap('builder-preview')
    await click('[data-close]')
    assert.equal(await page.locator('#pick-gpu').inputValue(), 'max')
    await click('#findParts')
    await click('#runSearch')
    await has('已查 96 / 96', '#modal')

    await click('[data-use]')
    await has('采用这套选件', '#modal')
    await click('[data-close]')
    assert.equal(await page.locator('#pick-gpu').inputValue(), 'max')
    await click('#findParts')
    await click('#runSearch')
    await click('[data-use]')
    await click('[data-apply]')
    await has('已检查项未发现冲突')
    assert.equal(await page.locator('#pick-case').inputValue(), 'small')
    assert.equal(await page.locator('#pick-cpu').inputValue(), 'c8')
    await click('#resetLab')
    await has('超出 20 mm')
    await page.selectOption('#pick-gpu', 'mini')
    await page.selectOption('#pick-psu', 'p6')
    await page.selectOption('#pick-cooler', 'air')
    await has('已检查项未发现冲突')
    await click('[data-info=gpu]')
    await has('LAB-MINI', '#modal')
    await click('[data-close]')
    await click('#saveLab')
    await page.fill('#labName', '小机箱 · 修正后')
    await click('#labCommit')
    await has('小机箱 · 修正后')
    await click('#labSaved button')
    await has('G8 · 280 mm', '#modal')
    const downloadPromise = page.waitForEvent('download')
    await click('#modal a[download]')
    const download = await downloadPromise
    const exportFile = path.join(sandbox, 'lab-report.json')
    await download.saveAs(exportFile)
    assert.equal(
      JSON.parse(fs.readFileSync(exportFile, 'utf8')).selection.parts.case,
      'small',
    )
    await click('#reviewSnapshot')
    await click('#commitReview')
    await has('小机箱 · 修正后 · 复评')
    await click('nav a[href="#settings"]')
    await click('#auditLab')
    await has('12 / 12 项符合预期', '#modal')
    await click('[data-close]')
    await click('#backup')
    await has('手动备份')
    page.once('dialog', (d) => d.accept())
    const zipDownload = page.waitForEvent('download')
    await click('[data-export-backup]')
    const zip = path.join(sandbox, 'pc-transfer.zip')
    await (await zipDownload).saveAs(zip)
    await click('main details summary')
    await page.locator('#transferFile').setInputFiles(zip)
    await has('2 台设备', '#modal')
    await click('#modal [data-close]')
    await page.locator('#transferFile').setInputFiles(zip)
    await has('替换本机数据', '#modal')
    await Promise.all([page.waitForEvent('load'), click('#applyChange')])
    await has('恢复前')
    await page
      .locator('#upload')
      .setInputFiles(path.join(base, 'data', 'invalid.json'))
    await has('单位应为')
    await page
      .locator('#upload')
      .setInputFiles(path.join(base, 'data', 'teaching.json'))
    await has('无需导入')

    const pack = JSON.parse(
      fs.readFileSync(path.join(base, 'data', 'teaching.json'), 'utf8'),
    )
    pack.version = 2
    pack.quotes[0].fen += 100
    const source = path.join(sandbox, 'edit.json'),
      output = path.join(sandbox, 'preview.json')
    fs.writeFileSync(source, JSON.stringify(pack))
    execFileSync(
      path.join(base, '.venv', 'Scripts', 'python.exe'),
      ['-X', 'utf8', '-m', 'backend.catalog', source, output],
      { cwd: base, env, windowsHide: true },
    )
    await page.locator('#upload').setInputFiles(output)
    await has('确认导入', '#modal')
    await Promise.all([page.waitForEvent('load'), click('#applyChange')])
    await has('导入前')
    await page.goto(url2 + '#decisions/ram')
    await has('请重新核查后保存')
    await has('已记录 0 / 8')
    await click('#saveDecision')
    await has('已记录 1 / 8')
    assert.equal(await page.locator('#choiceForm .lab-warn').count(), 0)
    await click('nav a[href="#lab"]')
    await has('3,160')
    await has('小机箱 · 修正后')
    await click('nav a[href="#settings"]')
    await click('[data-restore]')
    await has('确认恢复', '#modal')
    await Promise.all([page.waitForEvent('load'), click('#applyChange')])
    await has('恢复前')
    await click('nav a[href="#lab"]')
    await has('3,159')
    await page.goto(url2 + '#decisions/ram')
    await has(reason, '#chosenList')
    for (const width of [1440, 768, 390]) {
      await page.setViewportSize({ width, height: 900 })
      for (const [target, sel] of Object.entries({
        home: '#count-cpu',
        foundations: '#needs',
        'decisions/ram': '#choiceForm',
        rig: '#realReport strong',
        devices: '#saveDevice',
        wiki: '#market .market-card',
        'wiki/gpu': '#catalog .box',
        lab: '#labReport .cost',
        bench: '#items',
        builds: '#recent a',
        compare: '.compare-row',
        tools: 'main h1',
        settings: '#backup',
      })) {
        await page.goto(url2 + '#' + target)
        await page.waitForSelector(sel)
        await page.waitForLoadState('networkidle')
        assert.doesNotMatch(
          await page.locator('body').innerText(),
          /学习|课程|课后|教学|自测|随堂|专题|章节|测验|练习|undefined/,
        )
        assert.ok(
          await page.evaluate(
            () => document.documentElement.scrollWidth <= innerWidth,
          ),
          target + ' ' + width,
        )
        if (width === 390 && target === 'home') await snap('builder-mobile')
      }
    }
    await click('#hamburger')
    await click('nav a[href="#tools"]')
    await click('main a[href="#tool/0"]')
    await has('20 GB')
    await page.locator('.calc input').first().fill('16')
    await has('28 GB')
    await page.setViewportSize({ width: 1440, height: 950 })
    console.log('Restart and screen checks', errors)
    assert.deepEqual(errors, [])
  } finally {
    if (browser) await browser.close()
    if (started) command('停止')
    console.log('Isolated data directory', sandbox)
  }
}
test().catch((e) => {
  console.error(e)
  process.exitCode = 1
})
