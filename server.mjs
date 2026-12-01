// Literature Lab — 本地/单端口服务：静态资源 + 模型代理
// 两种取 Key 的方式：
//   ① 服务端密钥：写在 .env.local 的 DEEPSEEK_API_KEY（推荐，浏览器完全不接触 Key）
//   ② 调用方自带：前端设置里填的 Key，代理只做单次转发，不落盘、不记录
import http from 'node:http'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const DIST = path.join(__dirname, 'dist')
const PORT = Number(process.env.PORT || 8787)

/* ---------- 读取 .env.local / .env（不覆盖已有环境变量） ---------- */
function loadEnvFile(file) {
  let txt
  try {
    txt = fs.readFileSync(file, 'utf8')
  } catch (_) {
    return
  }
  for (const raw of txt.split(/\r?\n/)) {
    const line = raw.trim()
    if (!line || line.startsWith('#')) continue
    const eq = line.indexOf('=')
    if (eq < 1) continue
    const k = line.slice(0, eq).trim()
    let v = line.slice(eq + 1).trim()
    if ((v.startsWith('"') && v.endsWith('"')) || (v.startsWith("'") && v.endsWith("'"))) v = v.slice(1, -1)
    if (process.env[k] === undefined) process.env[k] = v
  }
}
loadEnvFile(path.join(__dirname, '.env.local'))
loadEnvFile(path.join(__dirname, '.env'))

/* ---------- 服务端密钥（可选） ---------- */
const SERVER_KEY = (process.env.DEEPSEEK_API_KEY || process.env.LLM_API_KEY || '').trim()
const SERVER_BASE = (process.env.LLM_BASE_URL || 'https://api.deepseek.com/v1').trim().replace(/\/+$/, '')
const SERVER_MODEL = (process.env.LLM_MODEL || 'deepseek-chat').trim()
const SERVER_PROVIDER = /deepseek/i.test(SERVER_BASE) ? 'DeepSeek' : '自定义'
const HAS_SERVER_KEY = SERVER_KEY.length > 8

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.woff2': 'font/woff2',
  '.wasm': 'application/wasm',
  '.pdf': 'application/pdf',
  '.map': 'application/json',
}

function json(res, code, obj) {
  const body = JSON.stringify(obj)
  res.writeHead(code, {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
  })
  res.end(body)
}

function readBody(req, limit = 32 * 1024 * 1024) {
  return new Promise((resolve, reject) => {
    let size = 0
    const chunks = []
    req.on('data', (c) => {
      size += c.length
      if (size > limit) {
        reject(new Error('请求体过大'))
        req.destroy()
        return
      }
      chunks.push(c)
    })
    req.on('end', () => resolve(Buffer.concat(chunks).toString('utf8')))
    req.on('error', reject)
  })
}

function normalizeBase(baseUrl) {
  const b = String(baseUrl || '').trim().replace(/\/+$/, '')
  if (!/^https?:\/\//i.test(b)) throw new Error('接口地址必须以 http:// 或 https:// 开头')
  // 只允许公网地址，避免被当作内网探测代理
  let u
  try {
    u = new URL(b)
  } catch (_) {
    throw new Error('接口地址格式不正确')
  }
  const host = u.hostname.toLowerCase()
  const isPrivate =
    host === 'localhost' ||
    host === '::1' ||
    /^127\./.test(host) ||
    /^10\./.test(host) ||
    /^192\.168\./.test(host) ||
    /^169\.254\./.test(host) ||
    /^172\.(1[6-9]|2\d|3[01])\./.test(host) ||
    host.endsWith('.local') ||
    host.endsWith('.internal')
  if (isPrivate) {
    // 允许本机调试用的回环地址，但需要显式声明
    if (!/^(127\.0\.0\.1|localhost)$/.test(host)) throw new Error('不允许代理到内网地址')
  }
  return b
}

async function proxyLLM(req, res) {
  let payload
  try {
    payload = JSON.parse(await readBody(req))
  } catch (e) {
    return json(res, 400, { error: { message: '请求体不是合法 JSON' } })
  }
  const { baseUrl, apiKey, model, messages, temperature, responseFormat, maxTokens } = payload || {}
  const useOwnKey = Boolean(apiKey)
  if (!useOwnKey && !HAS_SERVER_KEY) {
    return json(res, 400, {
      error: { message: '缺少 API Key：请在「设置」里填写，或在项目根目录的 .env.local 里配置 DEEPSEEK_API_KEY 后重启服务。' },
    })
  }
  const effModel = model || SERVER_MODEL
  if (!effModel) return json(res, 400, { error: { message: '缺少模型名称' } })
  if (!Array.isArray(messages) || !messages.length) return json(res, 400, { error: { message: '缺少 messages' } })

  let base
  try {
    base = normalizeBase(baseUrl || SERVER_BASE)
  } catch (e) {
    return json(res, 400, { error: { message: e.message } })
  }
  // 服务端密钥只用于 .env.local 里配置的那个接口，防止被同源页面拿去转发到别处
  if (!useOwnKey && base !== SERVER_BASE) {
    return json(res, 400, {
      error: {
        message: `服务端密钥只允许调用 ${SERVER_BASE}。如需换接口，请修改 .env.local 里的 LLM_BASE_URL（并配套更换密钥）。`,
      },
    })
  }
  const key = useOwnKey ? apiKey : SERVER_KEY

  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), 240000)
  try {
    const upstream = await fetch(`${base}/chat/completions`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${key}`,
      },
      body: JSON.stringify({
        model: effModel,
        messages,
        temperature: typeof temperature === 'number' ? temperature : 0.1,
        stream: false,
        ...(responseFormat ? { response_format: responseFormat } : {}),
        ...(maxTokens ? { max_tokens: maxTokens } : {}),
      }),
      signal: controller.signal,
    })
    const text = await upstream.text()
    if (!upstream.ok) {
      let msg = text
      try {
        const j = JSON.parse(text)
        msg = j?.error?.message || j?.message || text
      } catch (_) {}
      return json(res, upstream.status, { error: { message: String(msg).slice(0, 800), code: String(upstream.status) } })
    }
    let data
    try {
      data = JSON.parse(text)
    } catch (_) {
      return json(res, 502, { error: { message: '上游返回内容无法解析' } })
    }
    const content = data?.choices?.[0]?.message?.content
    return json(res, 200, {
      content: typeof content === 'string' ? content : JSON.stringify(content ?? ''),
      usage: data?.usage || null,
      model: data?.model || effModel,
      keySource: useOwnKey ? 'client' : 'server',
    })
  } catch (e) {
    const msg = e?.name === 'AbortError' ? '模型请求超时（240s）' : e?.message || '网络请求失败'
    return json(res, 504, { error: { message: msg } })
  } finally {
    clearTimeout(timer)
  }
}

async function proxyModels(req, res) {
  let payload
  try {
    payload = JSON.parse(await readBody(req))
  } catch (e) {
    return json(res, 400, { error: { message: '请求体不是合法 JSON' } })
  }
  const { baseUrl, apiKey } = payload || {}
  const useOwnKey = Boolean(apiKey)
  if (!useOwnKey && !HAS_SERVER_KEY) return json(res, 400, { error: { message: '缺少 API Key' } })
  let base
  try {
    base = normalizeBase(baseUrl || (useOwnKey ? '' : SERVER_BASE))
  } catch (e) {
    return json(res, 400, { error: { message: e.message } })
  }
  const key = useOwnKey ? apiKey : SERVER_KEY
  try {
    const r = await fetch(`${base}/models`, { headers: { Authorization: `Bearer ${key}` } })
    const text = await r.text()
    if (!r.ok) return json(res, r.status, { error: { message: text.slice(0, 600) } })
    const data = JSON.parse(text)
    return json(res, 200, { models: (data?.data || []).map((m) => m.id).filter(Boolean) })
  } catch (e) {
    return json(res, 502, { error: { message: e.message || '无法获取模型列表' } })
  }
}

function serveStatic(req, res) {
  if (!fs.existsSync(DIST)) {
    res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' })
    res.end('<h1>Literature Lab</h1><p>尚未构建前端。请运行 <code>npm run build</code>，或使用 <code>npm run dev</code> 开发模式。</p>')
    return
  }
  const urlPath = decodeURIComponent((req.url || '/').split('?')[0])
  let filePath = path.join(DIST, urlPath)
  if (!filePath.startsWith(DIST)) {
    res.writeHead(403).end('Forbidden')
    return
  }
  if (!fs.existsSync(filePath) || fs.statSync(filePath).isDirectory()) {
    filePath = path.join(DIST, 'index.html')
  }
  const ext = path.extname(filePath).toLowerCase()
  res.writeHead(200, {
    'Content-Type': MIME[ext] || 'application/octet-stream',
    'Cache-Control': ext === '.html' ? 'no-cache' : 'public, max-age=31536000, immutable',
  })
  fs.createReadStream(filePath).pipe(res)
}

const server = http.createServer(async (req, res) => {
  const url = (req.url || '/').split('?')[0]
  if (req.method === 'POST' && url === '/api/llm') return proxyLLM(req, res)
  if (req.method === 'POST' && url === '/api/models') return proxyModels(req, res)
  if (url === '/api/health')
    return json(res, 200, {
      ok: true,
      proxy: true,
      serverKey: HAS_SERVER_KEY,
      provider: HAS_SERVER_KEY ? SERVER_PROVIDER : null,
      baseUrl: HAS_SERVER_KEY ? SERVER_BASE : null,
      model: HAS_SERVER_KEY ? SERVER_MODEL : null,
    })
  if (req.method !== 'GET' && req.method !== 'HEAD') return json(res, 405, { error: { message: '方法不允许' } })
  return serveStatic(req, res)
})

// 端口被占用 = 已有实例在跑，安静退出（不要抛栈、不要留进程）。
server.on('error', (err) => {
  if (err && err.code === 'EADDRINUSE') {
    console.log(`[${new Date().toISOString()}] 端口 ${PORT} 已被占用：已有实例在运行，本进程退出。`)
    process.exit(3)
  }
  console.error(`[${new Date().toISOString()}] 服务启动失败:`, err)
  process.exit(1)
})

// 只监听回环地址：同一局域网的其他设备无法访问本机论文与代理。
// exclusive 在 Windows 上启用 SO_EXCLUSIVEADDRUSE，从系统层面禁止重复监听同一端口。
server.listen({ port: PORT, host: '127.0.0.1', exclusive: true }, () => {
  console.log(`Literature Lab server → http://127.0.0.1:${PORT}`)
  console.log(
    HAS_SERVER_KEY
      ? `模型：${SERVER_PROVIDER} · ${SERVER_MODEL} · 使用 .env.local 中的服务端密钥（浏览器无需填写 Key）`
      : `模型：未配置服务端密钥。可在 .env.local 写 DEEPSEEK_API_KEY=sk-... 后重启，或在前端「设置」里填 Key。`
  )
})
