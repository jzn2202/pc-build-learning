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
      await page.evaluate(() =>
        Promise.all([...document.images].map((im) => im.decode())),
      )
      await page.screenshot({
        path: path.join(screenshots, name + '.png'),
        fullPage: name !== 'lab-search',
      })
    }
    await page.goto(url)
    await has('认识八大配件')
    await click('nav a[href="#courses"]')
    await has('0%')
    await click('a[href="#courses/tasks"]')
    await click('[data-filter=todo]')
    assert.equal(await page.locator('#taskrows a').count(), 9)
    await click('a[href="#courses/resources"]')
    await has('原始资料')
    await click('nav a[href="#home"]')
    await click('.hero a')
    await click('#mode')
    await has('需要 8 轮')
    await click('#complete')
    await has('取消标记')
    await click('[data-answer="0"]')
    await has('待复习')
    await has('不可以，同一核心上的线程会共享部分执行资源')
    await click('#readerNav a[href="#courses/tasks"]')
    await has('已答 · 待复习')
    await click('[data-filter=todo]')
    assert.equal(await page.locator('#taskrows a').count(), 7)
    await click('[data-filter=all]')
    await click('a[href="#lesson/0/check"]')
    await click('#retry')
    await click('[data-answer="2"]')
    await has('回答正确')
    await click('#readerNav a[href="#courses"]')
    await has('22%')

    await click('main a[href="#lesson/0"]')
    await page.fill('#notes', '切换前的分节笔记')
    await click('main a[href="#courses/notes"]')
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
    await click('a[href="#courses/notes"]')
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
    await click('[data-scenario=research]')
    await has('已知小计')
    await click('[data-scenario=fit]')
    await has('超出 20 mm')
    await snap('lab')
    await click('#findParts')
    await click('#runSearch')
    await has('已查 96 / 96', '#modal')
    await snap('lab-search')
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
    await click('[data-close]')
    await click('nav a[href="#settings"]')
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
    await snap('maintenance')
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
        'courses',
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
        await page.waitForTimeout(110)
        const extra = await page.evaluate(
          () => document.documentElement.scrollWidth - innerWidth,
        )
        if (extra > 0) errors.push({ width, target, extra })
        if (target === 'courses') {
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
        if (width === 390 && target === 'lab') await snap('lab-mobile')
      }
    }
    for (const i of [1, 2, 3]) {
      await page.goto(url2 + '#lesson/' + i)
      await click('#complete')
      await has('取消标记')
      if (i === 1) continue
      await click('[data-answer="' + (i === 2 ? 1 : 0) + '"]')
      await has('回答正确')
    }
    await click('#readerNav a[href="#courses/tasks"]')
    await has('100%')
    await click('[data-filter=todo]')
    await has('本课任务均已完成。')
    await click('a[href="#courses/records"]')
    await has('已答 2 次，最近正确')
    await click('#hamburger')
    await click('nav a[href="#tools"]')
    await click('main a[href="#tool/0"]')
    await has('20 GB')
    await page.locator('.calc input').first().fill('16')
    await has('28 GB')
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
