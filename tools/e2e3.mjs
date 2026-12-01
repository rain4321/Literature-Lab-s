import { chromium } from 'playwright-core'
import path from 'node:path'

const SAMPLE = path.join(process.cwd(), 'sample', 'uricase-crowding-sample.pdf')
const browser = await chromium.launch({
  executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe',
  headless: true,
})
const ctx = await browser.newContext({ viewport: { width: 1280, height: 900 } })
const page = await ctx.newPage()
const errors = []
page.on('pageerror', (e) => errors.push('PAGEERROR ' + e.message))

await page.goto('http://127.0.0.1:5173/', { waitUntil: 'networkidle' })
await page.evaluate(() => localStorage.clear())
await page.reload({ waitUntil: 'networkidle' })
await page.waitForTimeout(300)
await page.screenshot({ path: 'shots/30-first-run.png' })

// 1) 无 Key，直接分析 → 应跳转设置并提示
await page.setInputFiles('input[type=file]', SAMPLE)
await page.waitForTimeout(350)
await page.click('button:has-text("开始分析")')
await page.waitForTimeout(900)
console.log('after drop hash =', await page.evaluate(() => location.hash))
console.log('toast =', await page.locator('.toast').innerText().catch(() => 'none'))
await page.screenshot({ path: 'shots/31-no-key.png' })

// 2) 有 Key 但接口不可达 → 应给出连接错误
await page.evaluate(() => {
  localStorage.setItem(
    'litlab.llm.v1',
    JSON.stringify({ baseUrl: 'http://127.0.0.1:9/v1', apiKey: 'sk-x', model: 'mock', preferProxy: false })
  )
})
await page.goto('http://127.0.0.1:5173/#/', { waitUntil: 'networkidle' })
await page.setInputFiles('input[type=file]', SAMPLE)
await page.waitForTimeout(350)
await page.click('button:has-text("开始分析")')
await page.waitForTimeout(4000)
console.log('--- error modal ---')
console.log((await page.locator('.modal').innerText().catch(() => 'no modal')).slice(0, 260))
await page.screenshot({ path: 'shots/32-connect-error.png' })
await page.click('.modal-foot .btn:has-text("关闭")').catch(() => {})

// 3) 正常分析 + 重新分析
await page.evaluate(() => {
  localStorage.setItem(
    'litlab.llm.v1',
    JSON.stringify({ baseUrl: 'https://api.deepseek.com/v1', apiKey: 'sk-x', model: 'mock', preferProxy: true })
  )
})
await page.goto('http://127.0.0.1:5173/#/', { waitUntil: 'networkidle' })
await page.reload({ waitUntil: 'networkidle' })
await page.setInputFiles('input[type=file]', SAMPLE)
await page.waitForTimeout(350)
await page.click('button:has-text("开始分析")')
await page.waitForSelector('.paper-title', { timeout: 90000 })
await page.waitForTimeout(700)
await page.click('.analysis-actions .btn:has-text("重新分析")')
await page.waitForTimeout(400)
await page.screenshot({ path: 'shots/33-reanalyze-modal.png' })
await page.click('.modal .btn:has-text("本地规则摘录")')
await page.waitForTimeout(600)
await page.waitForSelector('.paper-title', { timeout: 90000 })
await page.waitForTimeout(1600)
const count = await page.evaluate(
  () =>
    new Promise((res) => {
      const r = indexedDB.open('literature-lab')
      r.onsuccess = () => {
        const g = r.result.transaction('analyses').objectStore('analyses').getAll()
        g.onsuccess = () => res(g.result.length)
      }
    })
)
console.log('records:', count)
await page.screenshot({ path: 'shots/34-reanalyzed.png' })

await page.goto('http://127.0.0.1:5173/#/', { waitUntil: 'networkidle' })
await page.waitForTimeout(500)
await page.screenshot({ path: 'shots/35-home-with-records.png' })

console.log('ERRORS:', JSON.stringify(errors.slice(0, 6), null, 2))
await browser.close()
