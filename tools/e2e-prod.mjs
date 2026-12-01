// 生产构建验收：直接跑 dist + server.mjs（127.0.0.1:8787），用「本地摘录」模式走完整链路，
// 不依赖任何模型接口，验证构建产物的解析、抽取、渲染、导出是否可用。
import { chromium } from 'playwright-core'
import path from 'node:path'
import fs from 'node:fs'

const OUT = path.join(process.cwd(), 'shots', 'prod')
fs.mkdirSync(OUT, { recursive: true })
const SAMPLE = path.join(process.cwd(), 'sample', 'uricase-crowding-sample.pdf')
const BASE = 'http://127.0.0.1:8787'

const browser = await chromium.launch({
  executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe',
  headless: true,
})
const ctx = await browser.newContext({ viewport: { width: 1440, height: 980 } })
const page = await ctx.newPage()
const errors = []
page.on('console', (m) => {
  if (m.type() === 'error') errors.push('CONSOLE ' + m.text())
})
page.on('pageerror', (e) => errors.push('PAGEERROR ' + e.message))

let failed = 0
function check(name, cond, extra = '') {
  console.log((cond ? 'PASS ' : 'FAIL ') + name + (extra ? ' :: ' + extra : ''))
  if (!cond) failed++
}

await page.goto(BASE + '/', { waitUntil: 'networkidle' })
await page.screenshot({ path: path.join(OUT, '01-home.png') })
check('首页渲染', await page.locator('.hero h1').isVisible())

await page.click('.mode-toggle button:has-text("本地摘录")')
await page.setInputFiles('input[type=file]', SAMPLE)
await page.waitForSelector('.picked', { timeout: 20000 })
check('选中文件卡片', await page.locator('.picked').isVisible())
await page.screenshot({ path: path.join(OUT, '02-picked-local.png') })

await page.click('button:has-text("开始分析")')
await page.waitForSelector('.paper-title', { timeout: 120000 })
await page.waitForTimeout(1200)
const title = (await page.locator('.paper-title').innerText()).trim()
check('论文标题识别', /Uricase|Crowding/i.test(title), title)
await page.screenshot({ path: path.join(OUT, '03-analysis.png') })

// 六个分区依次可达
const navs = ['材料与试剂', '实验步骤', '条件与仪器', '数据分析', '补充与核验']
for (const n of navs) {
  await page.click(`.sidenav-item:has-text("${n}")`)
  await page.waitForTimeout(320)
  const active = await page.locator('.sidenav-item.on').innerText()
  check('分区切换 ' + n, active.includes(n))
}
await page.screenshot({ path: path.join(OUT, '04-extra-panel.png') })

// 材料表必须有真实条目
await page.click('.sidenav-item:has-text("材料与试剂")')
await page.waitForTimeout(350)
const rows = await page.locator('.panel table tbody tr').count()
check('试剂表有数据行', rows > 0, 'rows=' + rows)

// 步骤卡片三页签
await page.click('.sidenav-item:has-text("实验步骤")')
await page.waitForTimeout(400)
const cards = await page.locator('.exp-card').count()
check('实验卡片', cards > 0, 'cards=' + cards)
if (cards > 0) {
  for (const t of ['原文', '中文翻译', '整理后步骤']) {
    const tab = page.locator('.exp-card .tab', { hasText: t }).first()
    if (await tab.count()) {
      await tab.click()
      await page.waitForTimeout(250)
    }
  }
  await page.screenshot({ path: path.join(OUT, '05-steps.png') })
}

// 溯源抽屉：点第一条引用的页码
const srcBtn = page.locator('.exp-card .src').first()
if (await srcBtn.count()) {
  await srcBtn.click()
  await page.waitForTimeout(1600)
  const hasCanvas = await page.locator('.pdf-stage canvas').count()
  const hasHl = await page.locator('.pdf-stage .hl').count()
  check('溯源抽屉打开', (await page.locator('.drawer').count()) > 0)
  check('溯源高亮', hasCanvas > 0 && hasHl > 0, `canvas=${hasCanvas} hl=${hasHl}`)
  await page.screenshot({ path: path.join(OUT, '06-drawer.png') })
  await page.keyboard.press('Escape')
  await page.waitForTimeout(500)
}

// 导出（真实下载）：Word 与 Excel
async function doExport(label, file) {
  await page.click('.analysis-actions .btn-primary')
  await page.waitForTimeout(250)
  const [dl] = await Promise.all([
    page.waitForEvent('download', { timeout: 60000 }),
    page.click(`button:has-text("${label}")`),
  ])
  const out = path.join(OUT, file)
  await dl.saveAs(out)
  return fs.statSync(out).size
}
const docxSize = await doExport('Word 文档', 'export.docx')
check('Word 导出', docxSize > 5000, 'bytes=' + docxSize)
const xlsxSize = await doExport('Excel 表格', 'export.xlsx')
check('Excel 导出', xlsxSize > 5000, 'bytes=' + xlsxSize)

// 刷新后记录仍在（IndexedDB 持久化）
await page.goto(BASE + '/', { waitUntil: 'networkidle' })
await page.waitForTimeout(800)
const recentRows = await page.locator('.recent-row').count()
check('历史记录持久化', recentRows > 0, 'rows=' + recentRows)
await page.screenshot({ path: path.join(OUT, '07-recent.png') })

// 移动端布局不横向溢出
const m = await ctx.newPage()
await m.setViewportSize({ width: 390, height: 844 })
m.on('pageerror', (e) => errors.push('M-PAGEERROR ' + e.message))
await m.goto(BASE + '/', { waitUntil: 'networkidle' })
await m.waitForTimeout(600)
const overflow = await m.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)
check('移动端无横向溢出', overflow <= 1, 'overflow=' + overflow)
await m.screenshot({ path: path.join(OUT, '08-mobile.png') })

check('无控制台/页面错误', errors.length === 0, errors.slice(0, 4).join(' | '))
console.log(failed === 0 ? '\nALL PASS' : `\n${failed} CHECK(S) FAILED`)
await browser.close()
process.exit(failed === 0 ? 0 : 1)
