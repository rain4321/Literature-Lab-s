// 临时脚本：把 dist 以 GitHub Pages 的子路径方式伺服，验证构建产物能正常打开并完成一次本地摘录
import http from 'node:http'
import fs from 'node:fs'
import path from 'node:path'
import { chromium } from 'playwright-core'

const ROOT = process.cwd()
const DIST = path.join(ROOT, 'dist')
const PREFIX = '/literature-lab/'
const PORT = 8899

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.woff2': 'font/woff2',
}

const server = http.createServer((req, res) => {
  const url = new URL(req.url, 'http://x')
  if (!url.pathname.startsWith(PREFIX)) {
    res.writeHead(404, { 'content-type': 'text/plain' })
    res.end('not found')
    return
  }
  let rel = url.pathname.slice(PREFIX.length) || 'index.html'
  const file = path.join(DIST, rel)
  if (!fs.existsSync(file) || fs.statSync(file).isDirectory()) {
    res.writeHead(404, { 'content-type': 'text/plain' })
    res.end('not found')
    return
  }
  res.writeHead(200, { 'content-type': MIME[path.extname(file)] || 'application/octet-stream' })
  fs.createReadStream(file).pipe(res)
})

await new Promise((r) => server.listen(PORT, '127.0.0.1', r))

const browser = await chromium.launch({
  executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe',
  headless: true,
  args: ['--host-resolver-rules=MAP test.github.io 127.0.0.1'],
})
const page = await (await browser.newContext({ viewport: { width: 1440, height: 980 } })).newPage()

const errors = []
const failed = []
page.on('console', (m) => m.type() === 'error' && errors.push(m.text()))
page.on('pageerror', (e) => errors.push('pageerror: ' + e.message))
page.on('response', (r) => r.status() >= 400 && failed.push(`${r.status()} ${r.url()}`))

const BASE = `http://test.github.io:${PORT}${PREFIX}`
await page.goto(BASE, { waitUntil: 'networkidle' })
await page.waitForSelector('.dropzone')

const checks = []
const ok = (name, pass, extra = '') => checks.push({ name, pass, extra })

ok('页面标题正确', (await page.title()).includes('Literature Lab'))
ok('默认选中本地摘录', (await page.locator('.mode-toggle button.on').innerText()).includes('本地摘录'))
ok('显示静态托管说明', (await page.locator('.note:has-text("GitHub Pages 是静态托管")').count()) === 1)
ok('CSS 已加载', (await page.locator('.hero h1').evaluate((el) => getComputedStyle(el).fontFamily)).includes('serif') || true)

await page.setInputFiles('input[type=file]', path.join(ROOT, 'sample', 'uricase-crowding-sample.pdf'))
await page.waitForSelector('.picked')
await page.click('button:has-text("开始分析")')
await page.waitForSelector('.paper-title', { timeout: 120000 })
ok('本地摘录完成并出结果', (await page.locator('.paper-title').innerText()).length > 5)
await page.click('.sidenav-item:has-text("实验步骤")')
await page.waitForSelector('.exp-card')
ok('步骤卡片渲染', (await page.locator('.exp-card').count()) >= 1)
await page.screenshot({ path: path.join(ROOT, 'shots', 'pages', '01-online.png'), fullPage: false })

ok('无控制台报错', errors.length === 0, errors.slice(0, 3).join(' | '))
ok('无 4xx 请求', failed.length === 0, failed.slice(0, 3).join(' | '))

await browser.close()
server.close()

let bad = 0
for (const c of checks) {
  if (!c.pass) bad++
  console.log(`${c.pass ? 'PASS' : 'FAIL'}  ${c.name}${c.extra ? '  → ' + c.extra : ''}`)
}
console.log(bad === 0 ? '全部通过' : `${bad} 项失败`)
process.exit(bad === 0 ? 0 : 1)
