import React, { useEffect, useState } from 'react'
import { useApp } from './App.jsx'
import { Icon } from './ui.jsx'
import { PRESETS, getLLMConfig, setLLMConfig, testConnection, listModels, probeProxy, getServerInfo } from '../lib/llm.js'
import { storageEstimate, listAnalyses, deleteAnalysis } from '../lib/storage.js'
import { formatBytes } from '../lib/util.js'

export function SettingsPage() {
  const { toast, bumpConfig, refresh, navigate } = useApp()
  const [cfg, setCfg] = useState(getLLMConfig())
  const [showKey, setShowKey] = useState(false)
  const [testing, setTesting] = useState(false)
  const [models, setModels] = useState([])
  const [proxy, setProxy] = useState(null)
  const [srv, setSrv] = useState(null)
  const [est, setEst] = useState(null)
  const [count, setCount] = useState(0)

  useEffect(() => {
    probeProxy().then((ok) => {
      setProxy(ok)
      setSrv(getServerInfo())
    })
    storageEstimate().then(setEst)
    listAnalyses().then((r) => setCount(r.length))
  }, [])

  const hasKey = Boolean(cfg.apiKey) || Boolean(srv?.serverKey)

  const update = (patch) => setCfg((c) => ({ ...c, ...patch }))

  const save = () => {
    setLLMConfig(cfg)
    bumpConfig()
    toast('设置已保存到本机')
  }

  const applyPreset = (p) => {
    update({ baseUrl: p.baseUrl, model: p.model })
  }

  const doTest = async () => {
    setTesting(true)
    try {
      setLLMConfig(cfg)
      bumpConfig()
      const r = await testConnection({ baseUrl: cfg.baseUrl, apiKey: cfg.apiKey, model: cfg.model })
      toast(r.message)
    } catch (e) {
      toast(e?.message || '连接失败', 'error')
    } finally {
      setTesting(false)
    }
  }

  const doModels = async () => {
    try {
      setLLMConfig(cfg)
      const list = await listModels()
      setModels(list)
      toast(list.length ? `获取到 ${list.length} 个模型` : '接口没有返回模型列表，可手动填写')
    } catch (e) {
      toast(e?.message || '获取失败', 'error')
    }
  }

  const clearAll = async () => {
    if (!confirm(`将删除本机全部 ${count} 条分析记录（含缓存的 PDF），无法恢复。继续？`)) return
    const rows = await listAnalyses()
    for (const r of rows) await deleteAnalysis(r.id)
    setCount(0)
    await refresh()
    toast('已清空本机数据')
  }

  return (
    <div className="wrap">
      <div className="settings">
        <div className="analysis-head" style={{ marginBottom: 20 }}>
        <div className="crumb">
          <a onClick={() => navigate('/')}>工作台</a>
          <Icon.chevron size={11} />
          <span>设置</span>
        </div>
        <h1 className="paper-title" style={{ fontSize: 26 }}>
          模型与数据
        </h1>
        <div className="paper-meta">
          <span>
            {srv?.serverKey
              ? `已接入 ${srv.provider}，密钥保存在本机服务端（.env.local），浏览器不接触 Key。`
              : '还没有接入模型：可在项目根目录 .env.local 写 DEEPSEEK_API_KEY，或在下面填写任意 OpenAI 兼容接口的 Key。'}
          </span>
        </div>
      </div>

      <div className="form-card">
        <h3>模型接口</h3>
        <p className="sub">
          支持 DeepSeek、Kimi、智谱、通义、硅基流动、OpenAI 以及任何兼容 <code className="mono">/chat/completions</code> 的服务。
          抽取质量与模型能力直接相关，建议选择上下文 ≥ 32K 的模型。
        </p>

        {srv?.serverKey && (
          <div className="note ok" style={{ marginBottom: 16 }}>
            <Icon.shield size={14} />
            <span>
              已由服务器接入 <b>{srv.provider}</b>（<span className="mono">{srv.model}</span>），密钥来自项目根目录的{' '}
              <code className="mono">.env.local</code>，浏览器不接触 Key。下面的 API Key <b>留空即可</b>；
              只有想临时改用别的账号或别的服务商时才需要填。
            </span>
          </div>
        )}

          <div className="field">
            <label>快速选择</label>
            <div className="preset-row">
              {PRESETS.map((p) => (
                <button
                  key={p.id}
                  className={`preset ${cfg.baseUrl === p.baseUrl ? 'on' : ''}`}
                  onClick={() => applyPreset(p)}
                >
                  {p.name}
                </button>
              ))}
            </div>
          </div>

          <div className="field">
            <label>接口地址（Base URL）</label>
            <input className="input" value={cfg.baseUrl} onChange={(e) => update({ baseUrl: e.target.value })} placeholder="https://api.deepseek.com/v1" />
            <div className="field-hint">
              末尾不要带 /chat/completions，只写到 /v1 或 /v4 这一级。
              {srv?.serverKey && !cfg.apiKey ? ' 当前用服务器密钥，实际调用地址以 .env.local 里的 LLM_BASE_URL 为准；填了自己的 Key 才按这里调用。' : ''}
            </div>
          </div>

          <div className="field">
            <label>
              API Key
              {srv?.serverKey && <span className="tiny muted" style={{ fontWeight: 400, marginLeft: 8 }}>可选 · 服务器已提供</span>}
            </label>
            <div style={{ display: 'flex', gap: 8 }}>
              <input
                className="input"
                type={showKey ? 'text' : 'password'}
                value={cfg.apiKey}
                onChange={(e) => update({ apiKey: e.target.value })}
                placeholder={srv?.serverKey ? '留空即用服务器密钥' : 'sk-...'}
                autoComplete="off"
              />
              <button className="btn" onClick={() => setShowKey((v) => !v)} style={{ flex: 'none' }}>
                {showKey ? '隐藏' : '显示'}
              </button>
            </div>
            <div className="field-hint">
              {srv?.serverKey
                ? '这里的 Key 只保存在本机浏览器，优先级高于服务器密钥；填了就用它，不填用 .env.local 里的 DeepSeek 密钥。'
                : '仅写入 localStorage。通过本地代理调用时，Key 只在单次请求中转发，不写入日志。'}
            </div>
          </div>

          <div className="row2">
            <div className="field">
              <label>模型名称</label>
              <input className="input" value={cfg.model} onChange={(e) => update({ model: e.target.value })} list="model-list" />
              <datalist id="model-list">
                {models.map((m) => (
                  <option key={m} value={m} />
                ))}
              </datalist>
            </div>
            <div className="field">
              <label>温度（越低越保守）</label>
              <input
                className="input"
                type="number"
                step="0.1"
                min="0"
                max="1"
                value={cfg.temperature}
                onChange={(e) => update({ temperature: Number(e.target.value) })}
              />
            </div>
          </div>

          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginTop: 4 }}>
            <button className="btn btn-primary" onClick={save}>
              保存设置
            </button>
            <button className="btn" onClick={doTest} disabled={testing || !hasKey}>
              {testing ? '测试中…' : '测试连接'}
            </button>
            <button className="btn" onClick={doModels} disabled={!hasKey}>
              拉取模型列表
            </button>
          </div>

          <div className="field-hint" style={{ marginTop: 12, display: 'flex', gap: 6, alignItems: 'center' }}>
            <span className={`dot ${hasKey ? 'ok' : 'warn'}`} />
            {proxy === null
              ? '正在检测调用方式…'
              : srv?.serverKey && !cfg.apiKey
              ? `将通过同源代理 /api/llm 调用，密钥由服务端注入（${srv.provider} · ${srv.model}）`
              : proxy
              ? '将通过同源代理 /api/llm 调用（推荐，无跨域问题）'
              : '当前为静态页面，将由浏览器直连模型接口；若被 CORS 拦截，请用 npm run serve 启动本地代理'}
          </div>
        </div>

        <div className="form-card">
          <h3>数据与隐私</h3>
          <p className="sub">
            论文原文、解析文本、提取结果全部保存在浏览器 IndexedDB。不会上传到本工具的服务器，也不会用于训练。
            分析时只会把「实验方法相关片段」发送给你自己配置的模型服务。
          </p>
          <div className="kv-list">
            <div className="kv">
              <dt>本机记录</dt>
              <dd>
                {count} 条分析
                {est ? ` · 已用 ${formatBytes(est.usage)} / 可用 ${formatBytes(est.quota)}` : ''}
              </dd>
            </div>
            <div className="kv">
              <dt>缓存内容</dt>
              <dd>PDF 原文件、逐页文本与坐标、抽取结果（用于原页高亮溯源）</dd>
            </div>
            <div className="kv">
              <dt>不会做的事</dt>
              <dd>不把整篇 PDF 上传到第三方、不把数据用于训练、不在日志里记录你的 Key</dd>
            </div>
          </div>
          <div style={{ display: 'flex', gap: 8, marginTop: 14 }}>
            <button className="btn btn-danger" onClick={clearAll} disabled={!count}>
              <Icon.trash size={13} />
              清空本机全部数据
            </button>
          </div>
        </div>

        <div className="form-card">
          <h3>命令行运行</h3>
          <p className="sub">接入 DeepSeek 最省事的方式：把密钥写进项目根目录的 .env.local，然后起服务。浏览器端不需要任何配置。</p>
          <pre
            className="mono"
            style={{ background: '#f7f6f1', border: '1px solid var(--line)', borderRadius: 5, padding: '12px 14px', fontSize: 12, lineHeight: 1.7, overflow: 'auto' }}
          >{`# .env.local
DEEPSEEK_API_KEY=sk-你的密钥
# 可选：换服务商 / 换模型
# LLM_BASE_URL=https://api.deepseek.com/v1
# LLM_MODEL=deepseek-chat

npm install
npm run serve      # 构建并启动 http://127.0.0.1:8787
npm run dev        # 开发模式，另开 npm start 提供代理`}</pre>
          <p className="sub" style={{ marginTop: 10 }}>
            .env.local 只在启动时读取，改完要重启服务。该文件已列入 .gitignore，不会被提交。
          </p>
        </div>
      </div>
    </div>
  )
}
