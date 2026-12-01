import { chromium } from 'playwright-core'
import path from 'node:path'
import fs from 'node:fs'

const OUT = path.join(process.cwd(), 'shots')
const DL = path.join(process.cwd(), 'shots', 'downloads')
fs.mkdirSync(DL, { recursive: true })
const SAMPLE = path.join(process.cwd(), 'sample', 'uricase-crowding-sample.pdf')

const browser = await chromium.launch({
  executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe',
  headless: true,
})
const ctx = await browser.newContext({ viewport: { width: 1440, height: 980 }, acceptDownloads: true })
const page = await ctx.newPage()
const errors = []
page.on('pageerror', (e) => errors.push('PAGEERROR ' + e.message))
page.on('console', (m) => m.type() === 'error' && errors.push('CONSOLE ' + m.text()))

await page.goto('http://127.0.0.1:5173/', { waitUntil: 'networkidle' })
await page.evaluate(() => {
  localStorage.setItem(
    'litlab.llm.v1',
    JSON.stringify({ baseUrl: 'https://api.deepseek.com/v1', apiKey: 'sk-mock', model: 'mock', preferProxy: true })
  )
})
await page.reload({ waitUntil: 'networkidle' })

// ---- 本地模式 ----
await page.click('.mode-toggle button:has-text("本地摘录")')
await page.setInputFiles('input[type=file]', SAMPLE)
await page.waitForTimeout(350)
await page.click('button:has-text("开始分析")')
await page.waitForSelector('.paper-title', { timeout: 90000 })
await page.waitForTimeout(1200)
await page.screenshot({ path: path.join(OUT, '20-local-meta.png') })
await page.click('.sidenav-item:has-text("实验步骤")')
await page.waitForTimeout(500)
await page.screenshot({ path: path.join(OUT, '21-local-steps.png') })
await page.click('.sidenav-item:has-text("材料与试剂")')
await page.waitForTimeout(400)
await page.screenshot({ path: path.join(OUT, '22-local-materials.png') })
await page.click('.sidenav-item:has-text("补充与核验")')
await page.waitForTimeout(400)
await page.screenshot({ path: path.join(OUT, '23-local-extra.png') })

// ---- 导出 ----
async function doExport(label, file) {
  await page.click('.analysis-actions .btn-primary')
  await page.waitForTimeout(250)
  const [dl] = await Promise.all([
    page.waitForEvent('download', { timeout: 60000 }),
    page.click(`button:has-text("${label}")`),
  ])
  const p = path.join(DL, file)
  await dl.saveAs(p)
  console.log('downloaded', file, fs.statSync(p).size)
}

await doExport('Word 文档', 'report.docx')
await doExport('Excel 表格', 'report.xlsx')

const htmlLen = await page.evaluate(async () => {
  const mod = await import('/src/lib/exporters.js')
  const rec = await new Promise((resolve) => {
    const req = indexedDB.open('literature-lab')
    req.onsuccess = () => {
      const db = req.result
      const t = db.transaction('analyses', 'readonly')
      const g = t.objectStore('analyses').getAll()
      g.onsuccess = () => resolve(g.result[0])
    }
  })
  const html = mod.buildPrintHtml(rec)
  return { len: html.length, hasTable: html.includes('<table'), title: rec.meta.title.slice(0, 40) }
})
console.log('print html', htmlLen)

// 打印预览（保存一份 HTML 便于检查）
const html = await page.evaluate(async () => {
  const mod = await import('/src/lib/exporters.js')
  const rec = await new Promise((resolve) => {
    const req = indexedDB.open('literature-lab')
    req.onsuccess = () => {
      const db = req.result
      const t = db.transaction('analyses', 'readonly')
      const g = t.objectStore('analyses').getAll()
      g.onsuccess = () => resolve(g.result[0])
    }
  })
  return mod.buildPrintHtml(rec)
})
fs.writeFileSync(path.join(OUT, 'report.html'), html)

// 用 Chromium 渲染成 PDF，检查打印版式
const printPage = await ctx.newPage()
await printPage.goto('file:///' + path.join(OUT, 'report.html').replace(/\\/g, '/'), { waitUntil: 'load' })
await printPage.pdf({ path: path.join(OUT, 'report-print.pdf'), format: 'A4', printBackground: true })
await printPage.screenshot({ path: path.join(OUT, '26-print-preview.png'), fullPage: false })
console.log('print pdf ok')

// ---- 移动端分析页 ----
const mob = await ctx.newPage()
await mob.setViewportSize({ width: 390, height: 844 })
await mob.goto(page.url(), { waitUntil: 'networkidle' })
await mob.waitForTimeout(900)
await mob.screenshot({ path: path.join(OUT, '24-mobile-analysis.png') })
await mob.evaluate(() => window.scrollTo(0, 620))
await mob.waitForTimeout(300)
await mob.screenshot({ path: path.join(OUT, '25-mobile-analysis-2.png') })

console.log('ERRORS:', JSON.stringify(errors.slice(0, 10), null, 2))
await browser.close()
