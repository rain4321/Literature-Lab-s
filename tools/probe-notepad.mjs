// 验收：步骤小标题 + 右侧编辑台（拖入 / 编辑 / 保存 / 刷新恢复）
import { chromium } from 'playwright-core'
import path from 'node:path'
import fs from 'node:fs'

const OUT = path.join(process.cwd(), 'shots', 'notepad')
fs.mkdirSync(OUT, { recursive: true })
const SAMPLE = path.join(process.cwd(), 'sample', 'uricase-crowding-sample.pdf')
const BASE = 'http://127.0.0.1:8787'

const browser = await chromium.launch({
  executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe',
  headless: true,
})
const ctx = await browser.newContext({ viewport: { width: 1440, height: 980 }, acceptDownloads: true })
const page = await ctx.newPage()
const errors = []
page.on('console', (m) => m.type() === 'error' && errors.push(m.text()))
page.on('pageerror', (e) => errors.push(e.message))

let failed = 0
const check = (name, ok, extra = '') => {
  console.log((ok ? 'PASS ' : 'FAIL ') + name + (extra ? ' :: ' + extra : ''))
  if (!ok) failed++
}

await page.goto(BASE + '/', { waitUntil: 'networkidle' })
await page.click('.mode-toggle button:has-text("本地摘录")')
await page.setInputFiles('input[type=file]', SAMPLE)
await page.waitForSelector('.picked', { timeout: 20000 })
await page.click('button:has-text("开始分析")')
await page.waitForSelector('.paper-title', { timeout: 120000 })
await page.waitForTimeout(800)
await page.click('.sidenav-item:has-text("实验步骤")')
await page.waitForSelector('.exp-card', { timeout: 15000 })

const first = page.locator('.exp-card').first()

// 1. 原文标签里，每条片段前面是小标题，复制按钮被移到右侧
const quoteLabels = (await first.locator('.quote-bar .step-label').allInnerTexts()).map((s) => s.trim())
check('原文片段带小标题', quoteLabels.length >= 3 && quoteLabels.every(Boolean), quoteLabels.join(' / '))
const barOrder = await first.locator('.quote-bar').first().evaluate((el) => [...el.children].map((c) => c.className))
check(
  '小标题在复制按钮之前',
  barOrder.findIndex((c) => c.includes('step-label')) < barOrder.findIndex((c) => c.includes('quote-tools')),
  barOrder.join(',')
)

// 2. 中文翻译标签：同样是小标题开头（本地模式没有译文，但标题来自原文动作）
await first.locator('.tab:has-text("中文翻译")').click()
await page.waitForTimeout(300)
const zhLabels = (await first.locator('.quote-bar .step-label').allInnerTexts()).map((s) => s.trim())
check('译文片段带小标题', zhLabels.length >= 3 && zhLabels.every(Boolean), zhLabels.join(' / '))
await page.screenshot({ path: path.join(OUT, '01-zh-labels.png') })

// 3. 整理步骤：每一步一个标题
await first.locator('.tab:has-text("整理步骤")').click()
await page.waitForTimeout(300)
const stepCount = await first.locator('.step').count()
const stepLabels = (await first.locator('.step-head .step-label').allInnerTexts()).map((s) => s.trim())
check('整理步骤带小标题', stepLabels.length >= Math.max(2, stepCount - 1), `${stepLabels.length}/${stepCount} :: ${stepLabels.join(' / ')}`)
await page.screenshot({ path: path.join(OUT, '02-protocol-labels.png') })

// 4. 点「＋」加入编辑台
await first.locator('.step-head .add-mini').first().click()
await page.waitForSelector('.notepad', { timeout: 5000 })
check('编辑台被打开', await page.locator('.notepad').isVisible())
check('加入了一条', (await page.locator('.np-item').count()) === 1)
const npTitle = await page.locator('.np-title-input').first().inputValue()
check('加入时带小标题', npTitle.length > 0, npTitle)
check('条目带原文出处', (await page.locator('.np-item .src').count()) >= 1)
// 从编辑台里的页码仍能打开原文抽屉（层级要盖住面板）
await page.locator('.np-item .src').first().click()
await page.waitForSelector('.drawer', { timeout: 15000 })
check('从编辑台可回到原文', await page.locator('.drawer').isVisible())
await page.click('.drawer-head .icon-btn')
await page.waitForTimeout(300)
const layout = await page.evaluate(() => ({
  content: document.querySelector('.analysis-head').getBoundingClientRect().right,
  panel: document.querySelector('.notepad').getBoundingClientRect().left,
  overflow: document.documentElement.scrollWidth - document.documentElement.clientWidth,
}))
check('编辑台不压住正文', layout.content < layout.panel, JSON.stringify(layout))
check('桌面端无横向溢出', layout.overflow <= 1, 'overflow=' + layout.overflow)

// 4.5 特大字号 + 编辑台同开：正文不应钻到面板下面
await page.click('.fs-group button:has-text("特大")')
await page.waitForTimeout(400)
const zoomLayout = await page.evaluate(() => {
  const head = document.querySelector('.analysis-head').getBoundingClientRect()
  const panel = document.querySelector('.notepad').getBoundingClientRect()
  return {
    headRight: Math.round(head.right),
    panelLeft: Math.round(panel.left),
    overflow: document.documentElement.scrollWidth - document.documentElement.clientWidth,
  }
})
check('特大字号下正文不与面板重叠', zoomLayout.headRight < zoomLayout.panelLeft, JSON.stringify(zoomLayout))
check('特大字号 + 编辑台无横向溢出', zoomLayout.overflow <= 1, 'overflow=' + zoomLayout.overflow)
await page.click('.fs-group button:has-text("标准")')
await page.waitForTimeout(300)

// 5. 就地编辑 + 自动保存
await page.locator('.np-title-input').first().fill('我的溶解步骤')
await page.locator('.np-body-input').first().fill('将样品溶于 5 mL 乙醇，室温搅拌 10 min（人工改写）。')
await page.waitForTimeout(250)
const pendingTxt = await page.locator('.np-save').innerText()
check('编辑后先显示待保存', /待保存|保存中/.test(pendingTxt), pendingTxt)
await page
  .waitForFunction(() => document.querySelector('.np-save')?.classList.contains('saved'), { timeout: 5000 })
  .catch(() => {})
const saveTxt = await page.locator('.np-save').innerText()
check('自动保存到本机', /已保存/.test(saveTxt), saveTxt)
await page.screenshot({ path: path.join(OUT, '03-notepad.png') })

// 6. 刷新后内容还在
await page.reload({ waitUntil: 'networkidle' })
await page.waitForSelector('.paper-title', { timeout: 30000 })
await page.waitForSelector('.notepad', { timeout: 10000 })
const keptTitle = await page.locator('.np-title-input').first().inputValue()
const keptBody = await page.locator('.np-body-input').first().inputValue()
check('刷新后标题保留', keptTitle === '我的溶解步骤', keptTitle)
check('刷新后正文保留', /人工改写/.test(keptBody), keptBody.slice(0, 30))

// 7. 关闭后拖拽：先出现右侧投放条，松手后自动打开并新增
await page.click('.np-head .icon-btn')
await page.waitForTimeout(300)
await page.click('.sidenav-item:has-text("实验步骤")')
await page.waitForTimeout(400)
await page.locator('.exp-card').first().locator('.tab:has-text("整理步骤")').click()
await page.waitForTimeout(200)
await page.evaluate(() => {
  const grips = document.querySelectorAll('.exp-card .drag-grip')
  const grip = grips[1] || grips[0]
  const dt = new DataTransfer()
  window.__dt = dt
  grip.dispatchEvent(new DragEvent('dragstart', { bubbles: true, cancelable: true, dataTransfer: dt }))
})
await page.waitForSelector('.np-dock', { timeout: 4000 })
check('拖拽时出现投放条', await page.locator('.np-dock').isVisible())
await page.evaluate(() => {
  const dock = document.querySelector('.np-dock')
  const dt = window.__dt
  dock.dispatchEvent(new DragEvent('dragover', { bubbles: true, cancelable: true, dataTransfer: dt }))
  dock.dispatchEvent(new DragEvent('drop', { bubbles: true, cancelable: true, dataTransfer: dt }))
})
await page.waitForSelector('.notepad', { timeout: 5000 })
await page.waitForTimeout(300)
check('拖入后自动打开编辑台', await page.locator('.notepad').isVisible())
check('拖入新增一条', (await page.locator('.np-item').count()) === 2, 'count=' + (await page.locator('.np-item').count()))
check('投放条已收起', (await page.locator('.np-dock').count()) === 0)

// 8. 重复加入不产生副本
await page.locator('.exp-card').first().locator('.tab:has-text("整理步骤")').click()
await page.locator('.exp-card').first().locator('.step-head .add-mini').nth(1).click()
await page.waitForTimeout(500)
check('重复加入自动去重', (await page.locator('.np-item').count()) === 2)

// 8.5 页面其它地方选中的文字也能拖进来
await page.evaluate(() => {
  const body = document.querySelector('.np-body')
  const dt = new DataTransfer()
  dt.setData('text/plain', '我自己补的一句：所有溶液用 0.22 μm 滤膜过滤。')
  body.dispatchEvent(new DragEvent('dragover', { bubbles: true, cancelable: true, dataTransfer: dt }))
  body.dispatchEvent(new DragEvent('drop', { bubbles: true, cancelable: true, dataTransfer: dt }))
})
await page.waitForTimeout(400)
check('外部文字也能拖入', (await page.locator('.np-item').count()) === 3, 'count=' + (await page.locator('.np-item').count()))
const lastBody = await page.locator('.np-body-input').last().inputValue()
check('外部文字内容完整', lastBody.includes('0.22 μm'), lastBody.slice(0, 30))

// 8.6 拖到一半取消（Esc / dragend）不应留下遮罩
await page.evaluate(() => {
  const grip = document.querySelector('.exp-card .drag-grip')
  const dt = new DataTransfer()
  window.__dt2 = dt
  grip.dispatchEvent(new DragEvent('dragstart', { bubbles: true, cancelable: true, dataTransfer: dt }))
  const body = document.querySelector('.np-body')
  body.dispatchEvent(new DragEvent('dragenter', { bubbles: true, cancelable: true, dataTransfer: dt }))
  body.dispatchEvent(new DragEvent('dragover', { bubbles: true, cancelable: true, dataTransfer: dt }))
})
check('拖拽悬停出现提示', (await page.locator('.np-drop-hint').count()) === 1)
await page.evaluate(() => window.dispatchEvent(new DragEvent('dragend', { bubbles: true })))
await page.waitForTimeout(250)
check('取消拖拽后提示消失', (await page.locator('.np-drop-hint').count()) === 0)

// 9. 导出 DOCX 带上「我的实验笔记」
await page.click('.analysis-actions button:has-text("导出")')
await page.waitForTimeout(300)
const [download] = await Promise.all([
  page.waitForEvent('download', { timeout: 30000 }),
  page.click('button:has-text("Word 文档")'),
])
const dlPath = path.join(OUT, 'report.docx')
await download.saveAs(dlPath)
const size = fs.statSync(dlPath).size
check('DOCX 导出包含笔记', size > 12000, `${Math.round(size / 1024)} KB`)

// 10. 移动端：底部抽屉不溢出
await page.setViewportSize({ width: 390, height: 844 })
await page.waitForTimeout(500)
const npBox = await page.locator('.notepad').boundingBox()
const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)
check('移动端编辑台在视口内', npBox && npBox.x >= 0 && npBox.x + npBox.width <= 391, JSON.stringify(npBox))
check('移动端无横向溢出', overflow <= 1, 'overflow=' + overflow)
await page.screenshot({ path: path.join(OUT, '04-mobile.png') })

// 11. 收起后贴边入口可见，且不会再挡住底部提示
await page.click('.np-head .icon-btn')
await page.waitForTimeout(400)
check('收起后出现贴边入口', await page.locator('.np-tab').isVisible())
check('收起后提示条复位', !(await page.evaluate(() => document.body.classList.contains('np-open'))))
await page.screenshot({ path: path.join(OUT, '05-mobile-tab.png') })

check('无控制台错误', errors.length === 0, errors.slice(0, 3).join(' | '))
await browser.close()
console.log(failed ? `\n${failed} 项失败` : '\n全部通过')
process.exit(failed ? 1 : 0)
