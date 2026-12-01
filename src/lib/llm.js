/* ============================================================
   llm.js — 模型连接层
   支持两条路径：① 本地/同源代理 /api/llm（推荐，无 CORS 问题）
                ② 浏览器直连任意 OpenAI 兼容接口
   API Key 只保存在本机 localStorage，不发送到除模型服务外的任何地方。
   ============================================================ */

const CFG_KEY = 'litlab.llm.v1'

export const PRESETS = [
  { id: 'deepseek', name: 'DeepSeek', baseUrl: 'https://api.deepseek.com/v1', model: 'deepseek-chat' },
  { id: 'moonshot', name: 'Kimi / Moonshot', baseUrl: 'https://api.moonshot.cn/v1', model: 'moonshot-v1-32k' },
  { id: 'zhipu', name: '智谱 GLM', baseUrl: 'https://open.bigmodel.cn/api/paas/v4', model: 'glm-4-plus' },
  { id: 'siliconflow', name: '硅基流动', baseUrl: 'https://api.siliconflow.cn/v1', model: 'Qwen/Qwen2.5-72B-Instruct' },
  { id: 'dashscope', name: '阿里通义', baseUrl: 'https://dashscope.aliyuncs.com/compatible-mode/v1', model: 'qwen-plus' },
  { id: 'openai', name: 'OpenAI', baseUrl: 'https://api.openai.com/v1', model: 'gpt-4o-mini' },
]

const DEFAULT_CFG = {
  baseUrl: 'https://api.deepseek.com/v1',
  apiKey: '',
  model: 'deepseek-chat',
  temperature: 0.1,
  preferProxy: true,
}

export function getLLMConfig() {
  try {
    const raw = localStorage.getItem(CFG_KEY)
    if (!raw) return { ...DEFAULT_CFG }
    return { ...DEFAULT_CFG, ...JSON.parse(raw) }
  } catch (_) {
    return { ...DEFAULT_CFG }
  }
}

export function setLLMConfig(patch) {
  const next = { ...getLLMConfig(), ...patch }
  localStorage.setItem(CFG_KEY, JSON.stringify(next))
  return next
}

export function llmReady() {
  const c = getLLMConfig()
  if (!c.model) return false
  return Boolean(c.apiKey || serverKeyReady())
}

let proxyState = 'unknown' // unknown | ok | off
let serverInfo = null // { serverKey, provider, model, baseUrl }

// GitHub Pages 等纯静态托管没有 /api，直接判定为不可用，
// 避免每次进页面都打一次 404（控制台会留下红色报错）。
const STATIC_HOST = typeof location !== 'undefined' && /\.github\.io$/i.test(location.hostname)

export async function probeProxy() {
  if (STATIC_HOST) {
    proxyState = 'off'
    return false
  }
  if (proxyState !== 'unknown') return proxyState === 'ok'
  try {
    const ctrl = new AbortController()
    const t = setTimeout(() => ctrl.abort(), 2500)
    const r = await fetch('/api/health', { signal: ctrl.signal })
    clearTimeout(t)
    if (!r.ok) {
      proxyState = 'off'
      return false
    }
    const j = await r.json()
    serverInfo = j || null
    proxyState = j?.ok ? 'ok' : 'off'
    return proxyState === 'ok'
  } catch (_) {
    proxyState = 'off'
    return false
  }
}

/** 服务端是否已内置密钥（来自 .env.local）；同步读取，需先 probeProxy 一次 */
export function getServerInfo() {
  return serverInfo
}
export function serverKeyReady() {
  return Boolean(serverInfo?.serverKey)
}

/** 当前可用的模型来源描述，用于界面展示 */
export function modelSource() {
  const cfg = getLLMConfig()
  if (cfg.apiKey) return { kind: 'client', label: '本机 Key', model: cfg.model }
  if (serverKeyReady())
    return { kind: 'server', label: `${serverInfo?.provider || '服务端'} · 服务器密钥`, model: serverInfo?.model }
  return { kind: 'none', label: '未配置', model: null }
}

function friendlyError(err) {
  const msg = String(err?.message || err || '')
  if (/failed to fetch|networkerror|load failed/i.test(msg)) {
    return new Error(
      '无法连接模型接口。常见原因：① 浏览器直连被 CORS 拦截（建议用 npm run serve 走本地代理）；② 接口地址或网络不通。'
    )
  }
  if (/401|invalid.*key|authentication/i.test(msg)) return new Error('API Key 无效或已过期，请在设置里重新填写。')
  if (/402|insufficient|quota|余额/i.test(msg)) return new Error('模型账户余额/额度不足。')
  if (/429|rate limit/i.test(msg)) return new Error('请求过于频繁，被模型服务限流，请稍后再试。')
  if (/context|too long|maximum token/i.test(msg)) return new Error('片段超出模型上下文长度，请换用上下文更长的模型。')
  return new Error(msg || '模型调用失败')
}

async function postJSON(url, body, signal, timeoutMs = 240000) {
  const ctrl = new AbortController()
  const timer = setTimeout(() => ctrl.abort(), timeoutMs)
  const onAbort = () => ctrl.abort()
  signal?.addEventListener('abort', onAbort)
  try {
    const r = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
      signal: ctrl.signal,
    })
    const text = await r.text()
    if (!r.ok) {
      let m = text
      try {
        const j = JSON.parse(text)
        m = j?.error?.message || j?.message || text
      } catch (_) {}
      const e = new Error(String(m).slice(0, 500))
      e.status = r.status
      throw e
    }
    return JSON.parse(text)
  } finally {
    clearTimeout(timer)
    signal?.removeEventListener('abort', onAbort)
  }
}

/**
 * 统一调用入口。返回模型输出文本。
 * 代理可用时优先走代理（避免浏览器 CORS 与 Key 暴露在跨域请求头里）。
 */
export async function callLLM({ system, user, temperature, maxTokens, signal, model }) {
  const cfg = getLLMConfig()
  if (!cfg.apiKey && !serverKeyReady()) {
    throw new Error('还没有配置模型 API Key：可以在「设置」里填写，或改用「本地摘录」。')
  }
  const useModel = model || cfg.model

  const body = {
    model: useModel,
    messages: [
      { role: 'system', content: system },
      { role: 'user', content: user },
    ],
    temperature: typeof temperature === 'number' ? temperature : cfg.temperature ?? 0.1,
    max_tokens: maxTokens || 4000,
  }

  const tryProxy = cfg.preferProxy && (await probeProxy())
  if (tryProxy) {
    // 有服务端密钥时：用服务端的接口地址与模型，避免把服务端 Key 发到别的域名
    const srv = serverKeyReady()
    const useServer = srv && !cfg.apiKey
    try {
      const data = await postJSON(
        '/api/llm',
        {
          ...body,
          model: useServer ? serverInfo?.model || useModel : useModel,
          baseUrl: useServer ? serverInfo?.baseUrl || cfg.baseUrl : cfg.baseUrl,
          apiKey: cfg.apiKey || '',
        },
        signal
      )
      if (data?.content !== undefined) return String(data.content)
      if (data?.error) throw new Error(data.error.message)
    } catch (e) {
      if (e?.status === 404 || e?.status === 405) {
        proxyState = 'off'
      } else if (e?.status) {
        throw friendlyError(e)
      }
    }
  }

  if (!cfg.apiKey) {
    throw new Error(
      '服务端已配置模型密钥，但同源代理不可用。请用 npm run serve（或 npm start 提供 /api 代理）后重试，或改用「本地摘录」。'
    )
  }

  const base = String(cfg.baseUrl || '').replace(/\/+$/, '')
  try {
    const data = await postJSON(
      `${base}/chat/completions`,
      { ...body, stream: false },
      signal
    )
    const content = data?.choices?.[0]?.message?.content
    if (typeof content === 'string') return content
    if (Array.isArray(content)) return content.map((c) => c?.text || '').join('')
    return JSON.stringify(content ?? '')
  } catch (e) {
    throw friendlyError(e)
  }
}

export async function testConnection({ baseUrl, apiKey, model } = {}) {
  const cfg = { ...getLLMConfig(), ...(baseUrl ? { baseUrl, apiKey, model } : {}) }
  await probeProxy()
  if (!cfg.apiKey && !serverKeyReady()) {
    return { ok: false, message: '请先填写 API Key（或在项目根目录 .env.local 里配置 DEEPSEEK_API_KEY 后重启服务）' }
  }
  const started = Date.now()
  const text = await callLLM({
    system: '你是一个连接测试助手，只回复两个字。',
    user: '请回复：连接成功',
    temperature: 0,
    maxTokens: 16,
    model: cfg.model,
  })
  const src = cfg.apiKey ? '本机 Key' : '服务器密钥'
  return { ok: true, message: `连接正常（${Date.now() - started} ms，${src}）：${String(text).trim().slice(0, 40)}` }
}

export async function listModels() {
  const cfg = getLLMConfig()
  await probeProxy()
  if (!cfg.apiKey && !serverKeyReady()) throw new Error('请先填写 API Key')
  if (cfg.preferProxy && proxyState === 'ok') {
    const useServer = !cfg.apiKey && serverKeyReady()
    try {
      const data = await postJSON(
        '/api/models',
        { baseUrl: useServer ? serverInfo?.baseUrl || cfg.baseUrl : cfg.baseUrl, apiKey: cfg.apiKey || '' },
        null,
        30000
      )
      return data?.models || []
    } catch (_) {}
  }
  if (!cfg.apiKey) throw new Error('服务端密钥仅用于页面代理调用，无法在浏览器直连模型列表。')
  const base = String(cfg.baseUrl || '').replace(/\/+$/, '')
  const r = await fetch(`${base}/models`, { headers: { Authorization: `Bearer ${cfg.apiKey}` } })
  if (!r.ok) throw new Error(`获取模型列表失败（${r.status}）`)
  const j = await r.json()
  return (j?.data || []).map((m) => m.id).filter(Boolean)
}
