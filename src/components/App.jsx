import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react'
import { Icon, ToastHost } from './ui.jsx'
import { Home } from './Home.jsx'
import { AnalysisPage } from './Analysis.jsx'
import { ComparePage } from './Compare.jsx'
import { SettingsPage } from './Settings.jsx'
import { parsePdf } from '../lib/pdf.js'
import { runExtraction } from '../lib/extract.js'
import { runLocalExtraction } from '../lib/local.js'
import { llmReady, probeProxy, modelSource } from '../lib/llm.js'
import { saveAnalysis, saveDoc, saveFile, listAnalyses } from '../lib/storage.js'
import { uid, formatBytes, isFileNameLike } from '../lib/util.js'

const AppCtx = createContext(null)
export const useApp = () => useContext(AppCtx)

function parseHash() {
  const h = (location.hash || '#/').replace(/^#/, '')
  if (h.startsWith('/a/')) return { name: 'analysis', id: h.slice(3) }
  if (h === '/compare') return { name: 'compare' }
  if (h === '/settings') return { name: 'settings' }
  return { name: 'home' }
}

const AI_STAGES = [
  { id: 'parse', label: '解析 PDF（本地）' },
  { id: 'sections', label: '识别章节结构' },
  { id: 'extract', label: '抽取实验方法与参数' },
  { id: 'verify', label: '回查原文、核验数值' },
  { id: 'save', label: '保存结果' },
]
const LOCAL_STAGES = [
  { id: 'parse', label: '解析 PDF（本地）' },
  { id: 'sections', label: '识别章节结构' },
  { id: 'extract', label: '逐字摘录原文条款' },
  { id: 'verify', label: '回查引用位置' },
  { id: 'save', label: '保存结果' },
]

export function App() {
  const [route, setRoute] = useState(parseHash())
  const [toasts, setToasts] = useState([])
  const [analyses, setAnalyses] = useState([])
  const [job, setJob] = useState(null)
  const [cfgTick, setCfgTick] = useState(0)
  const jobRef = useRef(null)
  const abortRef = useRef(null)

  useEffect(() => {
    const onHash = () => {
      setRoute(parseHash())
      window.scrollTo({ top: 0 })
    }
    window.addEventListener('hashchange', onHash)
    return () => window.removeEventListener('hashchange', onHash)
  }, [])

  // 启动时探测一次同源代理与「服务器是否已内置密钥」，用于顶栏状态
  useEffect(() => {
    probeProxy().then(() => setCfgTick((t) => t + 1))
  }, [])

  const refresh = useCallback(async () => {
    try {
      setAnalyses(await listAnalyses())
    } catch (e) {
      console.error(e)
    }
  }, [])

  useEffect(() => {
    refresh()
  }, [refresh, route.name === 'home'])

  const toast = useCallback((msg, type = 'ok') => {
    const id = uid('t')
    setToasts((t) => [...t, { id, msg, type }])
    setTimeout(() => setToasts((t) => t.filter((x) => x.id !== id)), type === 'error' ? 5200 : 2600)
  }, [])

  const navigate = useCallback((path) => {
    if (location.hash === `#${path}`) setRoute(parseHash())
    else location.hash = path
  }, [])

  const updateJob = (patch) =>
    setJob((j) => {
      const next = { ...j, ...patch }
      jobRef.current = next
      return next
    })

  const markStage = (id) =>
    setJob((j) => {
      if (!j) return j
      const stages = j.stages.map((s) =>
        s.id === id ? { ...s, status: 'active' } : s.status === 'active' ? { ...s, status: 'done' } : s
      )
      const next = { ...j, stages, stageId: id }
      jobRef.current = next
      return next
    })

  const startAnalysis = useCallback(
    async (file, mode = 'ai', opts = {}) => {
      if (jobRef.current && !jobRef.current.done) {
        toast('已有分析正在进行，请等它结束', 'error')
        return
      }
      if (!file) return
      if (!/\.pdf$/i.test(file.name) && file.type !== 'application/pdf') {
        toast('请上传 PDF 文件', 'error')
        return
      }
      if (file.size > 80 * 1024 * 1024) {
        toast('文件超过 80 MB，请先拆分或压缩', 'error')
        return
      }
      if (mode === 'ai') {
        // 首次点击可能还没探测过服务端是否内置了密钥
        await probeProxy()
        if (!llmReady()) {
          toast('还没有可用的模型：在「设置」里填 Key，或在 .env.local 配置 DEEPSEEK_API_KEY；也可以先用「本地摘录」', 'error')
          navigate('/settings')
          return
        }
      }
      const id = opts.id || uid('an')
      const controller = new AbortController()
      abortRef.current = controller
      const stages = (mode === 'ai' ? AI_STAGES : LOCAL_STAGES).map((s, i) => ({
        ...s,
        status: i === 0 ? 'active' : 'idle',
      }))
      const initial = {
        id,
        mode,
        file,
        fileName: file.name,
        fileSize: file.size,
        progress: 0.02,
        stageId: 'parse',
        stageMsg: '读取文件…',
        stages,
        log: [],
        error: null,
        done: false,
        startedAt: Date.now(),
      }
      jobRef.current = initial
      setJob(initial)

      const pushLog = (msg) =>
        setJob((j) => {
          if (!j) return j
          const next = { ...j, log: [...j.log.slice(-40), `${new Date().toLocaleTimeString('zh-CN')}  ${msg}`] }
          jobRef.current = next
          return next
        })

      try {
        const parsed = await parsePdf(file, (i, n) => {
          setJob((j) => {
            if (!j) return j
            const next = { ...j, progress: 0.03 + (i / n) * 0.26, stageMsg: `解析第 ${i}/${n} 页` }
            jobRef.current = next
            return next
          })
        })
        const emptyPages = parsed.pages.filter((p) => p.empty).length
        pushLog(`解析完成：${parsed.numPages} 页，${parsed.pages.reduce((a, p) => a + p.text.length, 0).toLocaleString()} 字符`)
        if (emptyPages) pushLog(`检测到 ${emptyPages} 页几乎没有可提取文字（可能是扫描页）`)

        markStage('sections')
        updateJob({ progress: 0.32 })

        markStage('extract')
        const onStage = (s) => {
          if (s.id === 'sections') return
          if (s.msg) pushLog(s.msg)
          setJob((j) => {
            if (!j) return j
            const next = { ...j, stageMsg: s.msg || j.stageMsg, progress: 0.34 + (s.progress || 0) * 0.5 }
            jobRef.current = next
            return next
          })
        }

        const result =
          mode === 'ai'
            ? await runExtraction({ pages: parsed.pages, pdfMeta: parsed.pdfMeta, onStage, signal: controller.signal })
            : await runLocalExtraction({ pages: parsed.pages, pdfMeta: parsed.pdfMeta, onStage })

        markStage('verify')
        updateJob({ progress: 0.9, stageMsg: '整理核验统计' })

        const { index, ...slim } = result
        const now = Date.now()
        const record = {
          id,
          createdAt: opts.createdAt || now,
          updatedAt: now,
          fileName: file.name,
          fileSize: file.size,
          mode: result.mode,
          meta: {
            ...parsed.pdfMeta,
            // 标题只认论文本身：元数据/版面识别如果拿到的其实是文件名，直接置空，
            // 由界面显示「原文标题未能识别」，绝不拿上传文件名冒充题目。
            title: isFileNameLike(parsed.pdfMeta?.title, file.name) ? '' : parsed.pdfMeta?.title || '',
            pages: parsed.numPages,
            scannedPages: emptyPages,
          },
          result: slim,
          schema: 1,
        }
        markStage('save')
        await saveAnalysis(record)
        await saveDoc(id, { pages: parsed.pages })
        try {
          await saveFile(id, file)
        } catch (e) {
          pushLog('原文件缓存失败（可能超出存储配额），溯源将只显示文本')
        }
        setJob((j) => {
          const next = { ...j, progress: 1, done: true, stageMsg: '完成' }
          jobRef.current = next
          return next
        })
        await refresh()
        setTimeout(() => {
          setJob(null)
          jobRef.current = null
          navigate(`/a/${id}`)
        }, 420)
      } catch (e) {
        console.error(e)
        if (e?.name === 'AbortError') {
          pushLog('已取消')
        } else {
          pushLog(`失败：${e?.message || e}`)
        }
        setJob((j) => (j ? { ...j, error: e?.name === 'AbortError' ? '已取消分析' : e?.message || String(e), done: true } : j))
        jobRef.current = null
      }
    },
    [navigate, refresh, toast]
  )

  const value = useMemo(
    () => ({
      route,
      navigate,
      toast,
      analyses,
      refresh,
      startAnalysis,
      cfgTick,
      bumpConfig: () => setCfgTick((x) => x + 1),
    }),
    [route, navigate, toast, analyses, refresh, startAnalysis, cfgTick]
  )

  return (
    <AppCtx.Provider value={value}>
      <div className="app">
        <TopBar />
        <main className="main">
          {route.name === 'home' && <Home />}
          {route.name === 'analysis' && <AnalysisPage key={route.id} id={route.id} />}
          {route.name === 'compare' && <ComparePage />}
          {route.name === 'settings' && <SettingsPage />}
        </main>
        <Footer />
      </div>
      {job && (
        <JobOverlay
          job={job}
          onCancel={() => {
            abortRef.current?.abort()
            jobRef.current = null
            setJob(null)
          }}
        />
      )}
      <ToastHost toasts={toasts} />
    </AppCtx.Provider>
  )
}

function TopBar() {
  const { route, navigate, cfgTick } = useApp()
  const src = useMemo(() => modelSource(), [cfgTick, route.name])
  const llmOk = src.kind !== 'none'

  return (
    <header className="topbar">
      <div className="wrap topbar-inner">
        <div className="brand" onClick={() => navigate('/')}>
          <BrandMark />
          <span className="brand-name">Literature Lab</span>
          <span className="brand-sub">文献实验台</span>
        </div>
        <nav className="topnav">
          <a className={route.name === 'home' || route.name === 'analysis' ? 'on' : ''} onClick={() => navigate('/')}>
            工作台
          </a>
          <a className={route.name === 'compare' ? 'on' : ''} onClick={() => navigate('/compare')}>
            多篇对比
          </a>
          <a className={route.name === 'settings' ? 'on' : ''} onClick={() => navigate('/settings')}>
            设置
          </a>
        </nav>
        <div className="topbar-right">
          <button className="status-chip" onClick={() => navigate('/settings')} title="模型连接状态">
            <span className={`dot ${llmOk ? 'ok' : 'warn'}`} />
            {llmOk ? (src.kind === 'server' ? `${src.label}` : '模型已连接') : '未配置模型'}
          </button>
        </div>
      </div>
    </header>
  )
}

function BrandMark() {
  return (
    <svg className="brand-mark" viewBox="0 0 32 32" fill="none" aria-hidden>
      <rect width="32" height="32" rx="7" fill="#0E6A5F" />
      <path
        d="M12.4 8h7.2M13.3 8v6.4L9.6 21.6A2.3 2.3 0 0 0 11.6 25h8.8a2.3 2.3 0 0 0 2-3.4L18.7 14.4V8"
        stroke="#fff"
        strokeWidth="1.6"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <path d="M11.3 19.2h9.4" stroke="#fff" strokeWidth="1.6" strokeLinecap="round" />
      <circle cx="14.2" cy="21.6" r="1" fill="#fff" />
      <circle cx="17.6" cy="22.4" r="0.8" fill="#fff" opacity=".7" />
    </svg>
  )
}

function Footer() {
  return (
    <footer style={{ borderTop: '1px solid var(--line)', padding: '22px 0 34px', background: '#f7f6f1' }}>
      <div className="wrap" style={{ display: 'flex', gap: 18, flexWrap: 'wrap', alignItems: 'center' }}>
        <span className="kicker">Literature Lab</span>
        <span className="tiny muted" style={{ maxWidth: 640, lineHeight: 1.6 }}>
          PDF 在本机解析，论文原文与结果只保存在当前浏览器；仅将实验相关片段发送给你配置的模型服务。
          所有引用均会回查原文，找不到来源的内容会被标记而不是隐藏。结果需结合原文核对后用于实验。
        </span>
        <span className="tiny muted" style={{ marginLeft: 'auto' }}>
          v1.0 · 本地优先
        </span>
      </div>
    </footer>
  )
}

function JobOverlay({ job, onCancel }) {
  const { navigate } = useApp()
  const [minimized, setMinimized] = useState(false)
  if (job.error) {
    return (
      <div className="modal-mask">
        <div className="modal" style={{ width: 'min(520px, 100%)' }}>
          <div className="modal-head">
            <Icon.warn size={20} style={{ color: 'var(--red)', marginTop: 2 }} />
            <div>
              <h3>分析没有完成</h3>
              <p style={{ lineHeight: 1.6 }}>{job.error}</p>
            </div>
          </div>
          <div className="modal-body">
            {job.log.length > 0 && (
              <div className="log" style={{ marginTop: 0 }}>
                {job.log.slice(-8).map((l, i) => (
                  <div key={i}>{l}</div>
                ))}
              </div>
            )}
          </div>
          <div className="modal-foot">
            <button className="btn" onClick={onCancel}>
              关闭
            </button>
            <button className="btn btn-primary" onClick={() => navigate('/settings')}>
              检查模型设置
            </button>
          </div>
        </div>
      </div>
    )
  }

  if (minimized) {
    return (
      <button
        className="status-chip"
        style={{ position: 'fixed', bottom: 22, right: 22, zIndex: 110, boxShadow: 'var(--shadow-md)', height: 40 }}
        onClick={() => setMinimized(false)}
      >
        <span className="dot ok" />
        分析中 {Math.round((job.progress || 0) * 100)}%
      </button>
    )
  }

  return (
    <div className="modal-mask">
      <div className="modal" style={{ width: 'min(560px, 100%)' }}>
        <div className="modal-head">
          <div
            style={{
              width: 34,
              height: 34,
              borderRadius: 8,
              background: 'var(--accent-soft)',
              color: 'var(--accent)',
              display: 'grid',
              placeItems: 'center',
              flex: 'none',
            }}
          >
            <Icon.sparkle size={18} />
          </div>
          <div style={{ flex: 1, minWidth: 0 }}>
            <h3 style={{ fontSize: 15 }}>{job.done ? '分析完成' : job.mode === 'ai' ? '正在用 AI 阅读论文' : '正在摘录原文'}</h3>
            <p style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
              {job.fileName} · {formatBytes(job.fileSize)}
            </p>
          </div>
        </div>
        <div className="modal-body">
          <div className="pbar">
            <div className="pbar-fill" style={{ width: `${Math.round((job.progress || 0) * 100)}%` }} />
          </div>
          <div style={{ display: 'flex', justifyContent: 'space-between', marginTop: 6 }}>
            <span className="tiny muted">{job.stageMsg}</span>
            <span className="tiny mono muted">{Math.round((job.progress || 0) * 100)}%</span>
          </div>
          <div className="stages">
            {job.stages.map((s) => (
              <div key={s.id} className={`stage ${s.status}`}>
                <span className="stage-dot">{s.status === 'done' ? '✓' : ''}</span>
                <span>{s.label}</span>
              </div>
            ))}
          </div>
          {job.log.length > 0 && (
            <div className="log">
              {job.log.slice(-5).map((l, i) => (
                <div key={i}>{l}</div>
              ))}
            </div>
          )}
        </div>
        <div className="modal-foot">
          <button className="btn btn-ghost" onClick={() => setMinimized(true)}>
            后台运行
          </button>
          <button className="btn" onClick={onCancel}>
            取消
          </button>
        </div>
      </div>
    </div>
  )
}
