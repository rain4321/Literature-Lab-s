import { chromium } from 'playwright-core'
import path from 'node:path'
import fs from 'node:fs'

const OUT = path.join(process.cwd(), 'shots')
fs.mkdirSync(OUT, { recursive: true })
const SAMPLE = path.join(process.cwd(), 'sample', 'uricase-crowding-sample.pdf')

const browser = await chromium.launch({
  executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe',
  headless: true,
})
const ctx = await browser.newContext({ viewport: { width: 1440, height: 980 }, deviceScaleFactor: 1 })
const page = await ctx.newPage()
const errors = []
page.on('console', (m) => {
  if (m.type() === 'error') errors.push('CONSOLE ' + m.text())
})
page.on('pageerror', (e) => errors.push('PAGEERROR ' + e.message))

async function shot(name) {
  await page.screenshot({ path: path.join(OUT, name + '.png'), fullPage: false })
  console.log('shot', name)
}

await page.goto('http://127.0.0.1:5173/', { waitUntil: 'networkidle' })
await page.evaluate(() => {
  localStorage.setItem(
    'litlab.llm.v1',
    JSON.stringify({
      baseUrl: 'https://api.deepseek.com/v1',
      apiKey: 'sk-mock-key-for-test',
      model: 'mock-model',
      temperature: 0.1,
      preferProxy: true,
    })
  )
})
await page.reload({ waitUntil: 'networkidle' })
await page.waitForTimeout(500)
await shot('01-home')

// 上传第一篇
await page.setInputFiles('input[type=file]', SAMPLE)
await page.waitForTimeout(350)
await page.click('button:has-text("开始分析")')
await page.waitForTimeout(1200)
await shot('02-progress')
await page.waitForSelector('.paper-title', { timeout: 90000 })
await page.waitForTimeout(1200)
await shot('03-analysis-steps')

// 各分区
const navs = ['材料与试剂', '实验步骤', '条件与仪器', '数据分析', '补充与核验']
for (let i = 0; i < navs.length; i++) {
  await page.click(`.sidenav-item:has-text("${navs[i]}")`)
  await page.waitForTimeout(450)
  await shot(`04-panel-${i}-${['materials', 'conditions', 'instruments', 'data', 'extra'][i]}`)
}

// 回到步骤，点第一条原文出处
await page.click('.sidenav-item:has-text("实验步骤")')
await page.waitForTimeout(400)
await shot('05-steps')
await page.click('.src')
await page.waitForTimeout(1800)
await shot('06-drawer')
await page.keyboard.press('Escape')

// 流程图
await page.click('button:has-text("流程图")')
await page.waitForTimeout(400)
await shot('07-flowchart')

// 中文翻译 tab
await page.click('button:has-text("流程图")')
await page.click('.exp-card .tab:has-text("中文翻译")')
await page.waitForTimeout(300)
await shot('08-translation')

// 导出
const dl = await Promise.all([
  page.waitForEvent('download', { timeout: 40000 }).catch(() => null),
  page.click('.analysis-actions .btn-primary'),
]).then(async () => {
  await page.waitForTimeout(300)
  await page.click('button:has-text("Word 文档")')
  return null
})
await page.waitForTimeout(6000)
await shot('09-after-export')

// 第二篇（用于对比）
await page.goto('http://127.0.0.1:5173/#/', { waitUntil: 'networkidle' })
await page.setInputFiles('input[type=file]', SAMPLE)
await page.waitForTimeout(350)
await page.click('button:has-text("开始分析")')
await page.waitForSelector('.paper-title', { timeout: 90000 })
await page.waitForTimeout(800)
await page.goto('http://127.0.0.1:5173/#/compare', { waitUntil: 'networkidle' })
await page.waitForTimeout(600)
await shot('10-compare-picker')
const picks = await page.$$('.cmp-pick')
if (picks.length >= 2) {
  await picks[0].click()
  await picks[1].click()
  await page.waitForTimeout(600)
  await shot('11-compare-table')
}

await page.goto('http://127.0.0.1:5173/#/settings', { waitUntil: 'networkidle' })
await page.waitForTimeout(400)
await shot('12-settings')

// 移动端
const mob = await ctx.newPage()
await mob.setViewportSize({ width: 390, height: 844 })
await mob.goto('http://127.0.0.1:5173/#/', { waitUntil: 'networkidle' })
await mob.waitForTimeout(500)
await mob.screenshot({ path: path.join(OUT, '13-mobile-home.png') })
await mob.goto(page.url().replace('/#/settings', '/#/'), { waitUntil: 'networkidle' })

console.log('ERRORS:', JSON.stringify(errors.slice(0, 20), null, 2))
await browser.close()
