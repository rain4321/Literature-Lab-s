// UI 改版验收：标题来源、分区合并、字号切换、溯源抽屉
import { chromium } from 'playwright-core'
import path from 'node:path'
import fs from 'node:fs'

const OUT = path.join(process.cwd(), 'shots', 'ui')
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
await page.waitForTimeout(1000)

const title = (await page.locator('.paper-title').innerText()).trim()
check('标题来自论文本身', /Macromolecular Crowding|Uricase/i.test(title), title.slice(0, 60))
check('标题不等于文件名', !/uricase-crowding-sample|\.pdf/i.test(title), title.slice(0, 40))
await page.screenshot({ path: path.join(OUT, '01-head.png') })

const navLabels = await page.locator('.sidenav-item').allInnerTexts()
check('分区合并为 6 项', navLabels.length === 6, navLabels.map((s) => s.split('\n')[0]).join(' | '))
check('条件与仪器合并', navLabels.some((s) => s.includes('条件与仪器')))
check('不再有独立仪器分区', !navLabels.some((s) => s.includes('仪器与检测')))

await page.click('.sidenav-item:has-text("条件与仪器")')
await page.waitForTimeout(500)
const tables = await page.locator('.panel table').count()
check('条件与仪器同屏两个表', tables >= 2, 'tables=' + tables)
const hasInstHead = await page.locator('h3:has-text("仪器与检测方法")').count()
check('仪器表带标题', hasInstHead > 0)
await page.screenshot({ path: path.join(OUT, '02-conditions.png') })

// 字号：标准 → 特大，页面元素实际变大
const before = await page.locator('.paper-title').boundingBox()
await page.click('.fs-group button:has-text("特大")')
await page.waitForTimeout(400)
const after = await page.locator('.paper-title').boundingBox()
check('特大字号生效', after.height > before.height * 1.05, `${before.height.toFixed(1)} → ${after.height.toFixed(1)}`)
const zoom = await page.locator('.zoom-area').evaluate((el) => el.style.zoom)
check('缩放值已写入', zoom === '1.16', 'zoom=' + zoom)
const deskOverflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)
check('特大字号下桌面端不横向溢出', deskOverflow <= 1, 'overflow=' + deskOverflow)
await page.screenshot({ path: path.join(OUT, '03-fs-xl.png') })

// 刷新后仍记住
await page.reload({ waitUntil: 'networkidle' })
await page.waitForSelector('.paper-title', { timeout: 30000 })
const zoom2 = await page.locator('.zoom-area').evaluate((el) => el.style.zoom)
check('刷新后字号保持', zoom2 === '1.16', 'zoom=' + zoom2)

// 历史记录自愈：把库里存的标题改成文件名，重开页面应自动恢复成论文标题
const recId = await page.evaluate(() => location.hash.split('/').pop())
await page.evaluate(async (id) => {
  const open = () =>
    new Promise((res, rej) => {
      const r = indexedDB.open('literature-lab')
      r.onsuccess = () => res(r.result)
      r.onerror = () => rej(r.error)
    })
  const db = await open()
  const rec = await new Promise((res, rej) => {
    const g = db.transaction('analyses').objectStore('analyses').get(id)
    g.onsuccess = () => res(g.result)
    g.onerror = () => rej(g.error)
  })
  rec.meta = { ...rec.meta, title: rec.fileName }
  await new Promise((res, rej) => {
    const t = db.transaction('analyses', 'readwrite')
    t.objectStore('analyses').put(rec)
    t.oncomplete = () => res()
    t.onerror = () => rej(t.error)
  })
}, recId)
await page.reload({ waitUntil: 'networkidle' })
await page.waitForSelector('.paper-title', { timeout: 30000 })
await page.waitForTimeout(1800)
const healed = (await page.locator('.paper-title').innerText()).trim()
check('旧记录标题自愈', /Macromolecular/i.test(healed) && !/\.pdf|sample/i.test(healed), healed.slice(0, 42))
await page.click('.fs-group button:has-text("标准")')
await page.waitForTimeout(300)

// 溯源抽屉仍正常（缩放层不应影响 fixed 定位）
await page.click('.sidenav-item:has-text("实验步骤")')
await page.waitForTimeout(500)
const chips = await page.locator('.exp-card .src').count()
check('步骤带出处按钮', chips > 0, 'chips=' + chips)
if (chips > 0) {
  await page.locator('.exp-card .src').first().click()
  await page.waitForSelector('.drawer', { timeout: 15000 })
  await page.waitForTimeout(900)
  const box = await page.locator('.drawer').boundingBox()
  check('抽屉在视口内', box.x >= 0 && box.x + box.width <= 1441, JSON.stringify(box))
  const hl = await page.locator('.hl').count()
  check('原文高亮存在', hl > 0, 'hl=' + hl)
  const metrics = await page.locator('.pdf-stage').evaluate((el) => {
    const c = el.querySelector('canvas')
    const cr = c.getBoundingClientRect()
    const sr = el.getBoundingClientRect()
    return {
      scrollLeft: el.scrollLeft,
      scrollWidth: el.scrollWidth,
      clientWidth: el.clientWidth,
      canvasW: Math.round(cr.width),
      canvasLeft: Math.round(cr.left),
      stageLeft: Math.round(sr.left),
      stageRight: Math.round(sr.right),
      canvasRight: Math.round(cr.right),
    }
  })
  console.log('  pdf-stage metrics:', JSON.stringify(metrics))
  check('画布未被横向裁切', metrics.scrollLeft === 0 && metrics.canvasRight <= metrics.stageRight + 1, 'scrollLeft=' + metrics.scrollLeft)
  await page.screenshot({ path: path.join(OUT, '04-drawer.png') })
  await page.click('.drawer-head .icon-btn')
  await page.waitForTimeout(300)
}

// 仪器表是否真的渲染在同屏下方
await page.click('.sidenav-item:has-text("条件与仪器")')
await page.waitForTimeout(300)
const instRow = page.locator('.panel:has(h3:text("仪器与检测方法")) tbody tr').first()
await instRow.scrollIntoViewIfNeeded()
await page.waitForTimeout(300)
check('仪器表有数据行', (await page.locator('.panel:has(h3:text("仪器与检测方法")) tbody tr').count()) > 0)
await page.screenshot({ path: path.join(OUT, '05-instruments.png') })

// 移动端不横向溢出
await page.setViewportSize({ width: 390, height: 844 })
await page.waitForTimeout(500)
const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)
check('移动端无横向溢出', overflow <= 1, 'overflow=' + overflow)
await page.screenshot({ path: path.join(OUT, '06-mobile.png') })
await page.setViewportSize({ width: 1440, height: 980 })

check('无控制台错误', errors.length === 0, errors.slice(0, 2).join(' | '))
await browser.close()
console.log(failed ? `\n${failed} 项失败` : '\n全部通过')
process.exit(failed ? 1 : 0)
