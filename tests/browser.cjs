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
const data = path.join(sandbox, '学习数据')
const screenshots = path.join(base, 'docs', 'screenshots')
const env = { ...process.env, PC_LEARN_DATA: data, PC_LEARN_NO_BROWSER: '1' }
const command = (op) =>
  execFileSync(
    process.env.ComSpec,
    ['/d', '/c', path.join(base, op + '学习网站.bat')],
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
      await page.evaluate(() =>
        Promise.all([...document.images].map((im) => im.decode())),
      )
      await page.screenshot({
        path: file,
        fullPage: !['lab-search', 'hardware-preview'].includes(name),
      })
    }
    await page.goto(url)
    await has('认识八大配件')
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
    await snap('foundations')
    for (let i = 0; i < 8; i++) {
      await click('[data-concept="' + i + '"]')
      const paths = await page
        .locator('#concept a')
        .evaluateAll((links) => links.map((a) => a.hash))
      assert.match(paths[0], /^#lesson\/(\w+\/)?[0-3]$/)
      assert.match(paths[1], /^#quiz\/(\w+\/)?[0-3]$/)
    }
    await click('[data-peak="30"]')
    await has('不能把两段占用相加')
    await click('[data-peak="20"]')
    await has('回答正确', '#peakAnswer')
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
    await has('峰值出现时')
    await click('input[name=candidate][value="1"]')
    await has('需求单内存峰值', '#choiceReport')
    await click('input[name=candidate][value="0"]')
    const reason = '轮流运行需 20 GB，32 GB 还有余量。'
    await page.fill('[name=reason]', reason)
    await page.fill('[name=alternative]', '16 GB 容量不足，代际也不符。')
    await page.fill('[name=evidence]', '教学手册 R1 · 内存规格')
    await page.fill('[name=pending]', '实际负载下的占用峰值')
    await click('input[name=candidate][value="1"]')
    assert.equal(await page.inputValue('[name=reason]'), '')
    await page.fill('[name=reason]', '另一个候选，暂不采用')
    await click('input[name=candidate][value="0"]')
    assert.equal(await page.inputValue('[name=reason]'), reason)
    await click('#choiceForm a[href="#lesson/ram/0"]')
    await click('article a[href="#decisions/ram"]')
    await has('页内暂存')
    assert.equal(await page.inputValue('[name=reason]'), reason)
    await click('#saveDecision')
    await has('已记录 1 / 8')
    await page.reload()
    await has(reason, '#chosenList')
    await has('6,569', '#choiceReport')
    await snap('decisions')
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
    await snap('compare-builds')
    await click('main a[href="#lab"]')
    await has('3,159')
    await click('nav a[href="#courses"]')
    await has('硬件课程', 'main h1')
    await click('a[href="#topic/display"]')
    await has('显示器与显示链路', 'main h1')
    await click('[data-topic-answer="0"]')
    await has('转接器的限制仍在', '#topicCheck')
    await click('#topicRetry')
    await click('[data-topic-answer="1"]')
    await has('回答正确', '#topicCheck')
    await page.reload()
    await has('已答 2 次', '#topicCheck')
    await snap('topic-display')
    for (const [key, i] of Object.entries({
      upgrade: 0,
      software: 2,
      research: 1,
      inspection: 0,
    })) {
      await click('#topicMenu a[href="#topic/' + key + '"]')
      await page.waitForSelector(
        '#topicMenu .current[href="#topic/' + key + '"]',
      )
      await click('[data-topic-answer="' + i + '"]')
      await has('回答正确', '#topicCheck')
    }
    await click('main a[href="#courses"]')
    await has('最近答对 5 / 5')
    assert.equal(await page.locator('.subject').count(), 8)
    await click('.subject[href="#courses/cpu"]')
    await has('0%')
    await click('a[href="#courses/cpu/tasks"]')
    await click('[data-filter=todo]')
    assert.equal(await page.locator('#taskrows a').count(), 9)
    await click('a[href="#courses/cpu/resources"]')
    await has('原始资料')
    await click('nav a[href="#home"]')
    await page.waitForSelector('.hero a[href="#lesson/ram/0"]')
    await click('nav a[href="#courses"]')
    await click('.subject[href="#courses/cpu"]')
    await click('main a[href="#lesson/0"]')
    await click('#mode')
    await has('需要 8 轮')
    await click('#complete')
    await has('取消标记')
    await click('[data-answer="0"]')
    await has('待复习')
    await has('不可以，同一核心上的线程会共享部分执行资源')
    await click('#readerNav a[href="#courses/cpu/tasks"]')
    await has('已答 · 待复习')
    await click('[data-filter=todo]')
    assert.equal(await page.locator('#taskrows a').count(), 7)
    await click('[data-filter=all]')
    await click('a[href="#lesson/0/check"]')
    await click('#retry')
    await click('[data-answer="2"]')
    await has('回答正确')
    await click('#readerNav a[href="#courses/cpu"]')
    await has('22%')

    await click('main a[href="#lesson/0"]')
    await page.fill('#notes', '切换前的分节笔记')
    await click('main a[href="#courses/cpu/notes"]')
    await has('切换前的分节笔记')
    await click('nav a[href="#home"]')
    await Promise.all([
      page.waitForResponse('**/settings'),
      click('header [data-theme-choice=dark]'),
    ])
    await click('nav a[href="#courses"]')

    await click('#search')
    await page.fill('#query', 'BIOS')
    await page.press('#query', 'ArrowDown')
    await page.press('#query', 'Enter')
    await has('支持表')
    await click('a[href="#bench"]')
    await click('[data-cpu=A]')
    await has('明确冲突')
    await click('a[href="#lesson/3"]')
    await click('[data-node="2"]')
    await has('尚未检查内存')
    await page.fill('#notes', '先核对插槽，再看主板支持表中的最低 BIOS 版本。')
    await click('#saveNote')
    await has('已保存')
    await click('main a[href="#bench"]')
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
    await click('nav a[href="#quiz"]')
    await click('[data-choice="0"]')
    await has('再想一想')
    await click('main a[href="#quiz/0"]')
    await click('[data-choice="1"]')
    await has('回答正确')
    console.log(
      'Lesson, notes, socket fail, BIOS unknown/pass, snapshot, quiz and retry OK',
    )
    await page.goto('about:blank')
    command('停止')
    const url2 = command('启动')
    await page.goto(url2 + '#mine')
    await has('方案 1')
    await has('首次')
    await has('复练')
    assert.equal(await page.locator('#notes').inputValue(), '')
    assert.equal(await page.locator('html').getAttribute('data-theme'), 'dark')
    await has('已完成 4 / 9')
    await click('a[href="#courses/cpu/notes"]')
    await has('先核对插槽，再看主板支持表中的最低 BIOS 版本。')
    await click('a[href="#lesson/3/note"]')
    assert.equal(
      await page.locator('#notes').inputValue(),
      '先核对插槽，再看主板支持表中的最低 BIOS 版本。',
    )
    await click('nav a[href="#mine"]')
    const saved = await page
      .locator('a[href^="#saved/"]')
      .first()
      .getAttribute('href')
    await click('a[href^="#saved/"]')
    await has('兼容旧主板')
    await click('header [data-theme-choice=system]')
    await click('nav a[href="#bench"]')
    await has('满足最低版本')
    assert.deepEqual(await page.locator('#items .grow').allTextContents(), [
      '处理器 B · S1',
      '独显 G · 教学版',
      '主板 M · R1 / S1',
      '教学套装 · 16 GB × 2',
      '教学 SSD · 1 TB',
      '教学电源 · 650 W',
      '教学塔式风冷',
      '教学中塔机箱',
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
    await snap('hardware-layout')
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
    await snap('hardware-preview')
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
    await click('nav a[href="#bench"]')
    await click('main a[href="#lab"]')
    await has('3,160')
    await has('小机箱 · 修正后')
    await click('nav a[href="#mine"]')
    await page.fill('#notes', '恢复测试')
    await click('#saveNote')
    await has('已保存', '#saved')
    await click('nav a[href="#settings"]')
    await click('[data-restore]')
    await has('确认恢复', '#modal')
    await Promise.all([page.waitForEvent('load'), click('#applyChange')])
    await has('恢复前')
    await click('nav a[href="#bench"]')
    await click('main a[href="#lab"]')
    await has('3,159')
    await click('nav a[href="#mine"]')
    assert.equal(await page.locator('#notes').inputValue(), '')
    await click('nav a[href="#home"]')
    for (const width of [1440, 768, 390]) {
      await page.setViewportSize({ width, height: width === 390 ? 844 : 950 })
      for (const target of [
        'home',
        'foundations',
        'decisions/ram',
        'compare',
        'topic/display',
        'topic/software',
        'lab/plan',
        'courses',
        'courses/cpu',
        'courses/gpu',
        'courses/ram/notes',
        'lesson/board/2',
        'lesson/gpu/0/check',
        'lab/disk',
        'mine/ram',
        'quiz/gpu/0',
        'courses/tasks',
        'courses/resources',
        'courses/notes',
        'courses/records',
        'lesson/0/check',
        'lesson/0',
        'lesson/2',
        'lesson/3',
        'scenes',
        'wiki',
        'part/0',
        'bench',
        'lab',
        'tools',
        'tool/0',
        'practice',
        'quiz',
        'mine',
        saved.slice(1),
        'settings',
      ]) {
        await page.goto(url2 + '#' + target)
        if (target === 'foundations') {
          await has('已保存到本机')
          if (width === 390) await snap('foundations-mobile')
        }
        if (target === 'lab/plan') await has('6,569')
        if (target === 'compare') await has('配件对照')
        if (target === 'topic/display') {
          await has('已答 2 次', '#topicCheck')
          if (width === 390) await snap('topic-mobile')
        }
        if (target === 'decisions/ram') {
          await has(reason, '#chosenList')
          await has('6,569', '#choiceReport')
          if (width === 390) await snap('decisions-mobile')
        }
        await page.waitForTimeout(110)
        const extra = await page.evaluate(
          () => document.documentElement.scrollWidth - innerWidth,
        )
        if (extra > 0) errors.push({ width, target, extra })
        if (target === 'courses/cpu') {
          assert.ok(
            await page
              .locator('.meter')
              .evaluate(
                (el) =>
                  el.clientHeight <=
                  Math.ceil(parseFloat(getComputedStyle(el).lineHeight)),
              ),
          )
        }
        if (width === 390 && target === 'lab') await snap('hardware-mobile')
      }
    }
    for (const i of [1, 2, 3]) {
      await page.goto(url2 + '#lesson/' + i)
      await page.waitForSelector(
        '#readerNav a.current[href="#lesson/' + i + '"]',
      )
      await click('#complete')
      await has('取消标记')
      if (i === 1) continue
      await click('[data-answer="' + (i === 2 ? 1 : 0) + '"]')
      await has('回答正确')
    }
    await click('#readerNav a[href="#courses/cpu/tasks"]')
    await has('100%').catch(async (error) => {
      console.error(await page.locator('main').innerText(), errors)
      throw error
    })
    await click('[data-filter=todo]')
    await has('本课任务均已完成。')
    await click('a[href="#courses/cpu/records"]')
    await has('已答 2 次，最近正确')
    await click('#hamburger')
    await click('nav a[href="#tools"]')
    await click('main a[href="#tool/0"]')
    await has('20 GB')
    await page.locator('.calc input').first().fill('16')
    await has('28 GB')
    await page.setViewportSize({ width: 1440, height: 950 })
    await click('nav a[href="#courses"]')
    await click('[data-mode-filter=finished]')
    assert.equal(await page.locator('.subject:visible').count(), 1)
    await click('[data-mode-filter=all]')
    await click('.subject[href="#courses/gpu"]')
    await has('0%')
    await click('a[href="#lesson/gpu/0"]')
    await has('画面从哪里来')
    await click('#complete')
    await has('取消标记')
    await click('[data-answer="0"]')
    await has('待复习')
    await page.fill('#notes', '只属于显卡课程的笔记')
    await click('a[href="#courses/gpu/notes"]')
    await has('只属于显卡课程的笔记')
    await click('a[href="#quiz/gpu/0"]')
    await click('[data-choice="1"]')
    await has('回答正确')
    await page.selectOption('#selectCourse', 'quiz/0')
    await has('只比较两款 CPU')
    await click('nav a[href="#mine"]')
    await page.selectOption('#selectCourse', 'mine/gpu')
    await has('已完成 2 / 9')
    await page.fill('#notes', '显卡整课笔记')
    await click('a[href="#courses/gpu"]')
    await click('a[href="#lab/gpu"]')
    await has('超出 20 mm')
    assert.equal(await page.locator('select[data-kind]:enabled').count(), 1)
    await page.selectOption('#pick-gpu', 'mini')
    await has('已满足练习条件')
    await click('#saveLab')
    await click('#labCommit')
    await has('查看本课进度')
    await click('#exerciseHint a')
    await has('33%')
    await page.reload()
    await has('33%')
    await click('nav a[href="#home"]')
    await click('.hero a')
    await has('画面从哪里来')
    assert.equal(
      await page.locator('#notes').inputValue(),
      '只属于显卡课程的笔记',
    )
    await click('nav a[href="#courses"]')
    await click('.subject[href="#courses/cpu"]')
    await has('100%')
    await click('nav a[href="#courses"]')
    await click('.subject[href="#courses/ram"]')
    await has('0%')
    await click('a[href="#lesson/ram/0"]')
    assert.equal(await page.locator('#notes').inputValue(), '')
    const answers = {
      board: 'm5',
      ram: 'd5',
      disk: 's2',
      psu: 'p6',
      cooler: 'air',
      case: 'large',
    }
    for (const id of Object.keys(answers)) {
      await page.goto(url2 + '#courses/' + id)
      await has('0%')
      await click('a[href="#lesson/' + id + '/0"]')
      await has('随堂测验')
      await click('a[href="#lab/' + id + '"]')
      await page.waitForSelector('#pick-' + id + ':enabled')
      if (id === 'disk') {
        await has('已有 1000 GB')
        await page.locator('#toast').waitFor({ state: 'hidden' })
      }
      if (['board', 'ram', 'disk', 'cooler'].includes(id))
        assert.equal(await page.locator('#pick-gpu').inputValue(), '')
      await has('请更换本课配件')
      await page.selectOption('#pick-' + id, answers[id])
      await has('已满足练习条件')
      await click('#saveLab')
      await click('#labCommit')
      await has('查看本课进度')
      await click('#exerciseHint a')
      await has('11%')
    }
    for (const [key, section] of Object.entries({
      gpu: 2,
      board: 2,
      ram: 1,
      disk: 2,
      psu: 2,
      cooler: 2,
      case: 3,
    })) {
      await page.goto(url2 + '#lesson/' + key + '/' + section)
      await page.waitForSelector('#readerNav a[href="#courses/' + key + '"]')
      const before = await page.locator('#exampleView').textContent()
      await click('[data-example="1"]')
      assert.notEqual(await page.locator('#exampleView').textContent(), before)
      if (key === 'gpu') {
        await page.locator('#toast').waitFor({ state: 'hidden' })
        await click('nav a[href="#mine/gpu"]')
        await page.waitForSelector('#selectCourse')
        assert.equal(
          await page.getByLabel('本课笔记').inputValue(),
          '显卡整课笔记',
        )
      }
    }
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
