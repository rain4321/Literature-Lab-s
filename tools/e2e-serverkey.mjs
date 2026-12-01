// 验证「服务端密钥」整条链路：浏览器不填 Key，AI 模式完整跑一次抽取。
// 需要 .env.local 指向 tools/mock-openai.mjs（假接口），仅用于本地验收。
import { chromium } from 'playwright-core'
import path from 'node:path'
import fs from 'node:fs'

const OUT = path.join(process.cwd(), 'shots', 'prod')
fs.mkdirSync(OUT, { recursive: true })
const SAMPLE = path.join(process.cwd(), 'sample', 'uricase-crowding-sample.pdf')

const browser = await chromium.launch({
  executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe',
  headless: true,
})
const ctx = await browser.newContext({ viewport: { width: 1440, height: 1000 } })
const page = await ctx.newPage()
const errors = []
page.on('console', (m) => m.type() === 'error' && errors.push('CONSOLE ' + m.text()))
page.on('pageerror', (e) => errors.push('PAGEERROR ' + e.message))

let failed = 0
const check = (name, cond, extra = '') => {
  console.log((cond ? 'PASS ' : 'FAIL ') + name + (extra ? ' :: ' + extra : ''))
  if (!cond) failed++
}

await page.goto('http://127.0.0.1:8787/', { waitUntil: 'networkidle' })
// 关键：Key 留空，全部依赖服务端密钥
await page.evaluate(() => {
  localStorage.setItem(
    'litlab.llm.v1',
    JSON.stringify({
      baseUrl: 'https://api.deepseek.com/v1',
      apiKey: '',
      model: 'deepseek-chat',
      temperature: 0.1,
      preferProxy: true,
    })
  )
})
await page.reload({ waitUntil: 'networkidle' })
await page.waitForTimeout(900)

const chip = (await page.locator('.status-chip').innerText()).trim()
check('顶栏识别到服务器密钥', /服务器密钥/.test(chip), chip)
const note = await page.locator('.note').first().innerText().catch(() => '')
check('首页提示当前模型', /deepseek-chat/.test(note), note.replace(/\s+/g, ' ').slice(0, 60))

await page.setInputFiles('input[type=file]', SAMPLE)
await page.waitForSelector('.picked')
await page.click('button:has-text("开始分析")')
await page.waitForSelector('.paper-title', { timeout: 180000 })
await page.waitForTimeout(1500)
await page.screenshot({ path: path.join(OUT, 'ai-server-key.png') })

const banner = await page.locator('.integrity, .integrity-banner').first().innerText().catch(() => '')
console.log('完整性提示：', banner.replace(/\s+/g, ' ').slice(0, 160))
check('没有「未能找到」的引用', !/没能在 PDF 中逐字找到/.test(banner), banner.slice(0, 80))


await page.click('.sidenav-item:has-text("实验步骤")')
await page.waitForTimeout(500)
const cardCount = await page.locator('.exp-card').count()
check('抽取出实验卡片', cardCount > 0, 'cards=' + cardCount)
const srcs = await page.locator('.exp-card .src').count()
check('每个关键条目都带出处', srcs > 0, 'src chips=' + srcs)

const tabZh = page.locator('.exp-card .tab', { hasText: '中文翻译' }).first()
if (await tabZh.count()) {
  await tabZh.click()
  await page.waitForTimeout(300)
  const body = await page.locator('.exp-card').first().innerText()
  check('翻译页签有内容', /模拟译文|译文/.test(body))
}
await page.screenshot({ path: path.join(OUT, 'ai-server-key-steps.png') })

check('无控制台/页面错误', errors.length === 0, errors.slice(0, 3).join(' | '))
console.log(failed === 0 ? '\nALL PASS' : `\n${failed} CHECK(S) FAILED`)
await browser.close()
process.exit(failed === 0 ? 0 : 1)
