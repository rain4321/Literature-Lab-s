import React, { useRef, useState } from 'react'
import { useApp } from './App.jsx'
import { Icon, Empty } from './ui.jsx'
import { formatBytes, formatDay, paperTitleOf } from '../lib/util.js'
import { deleteAnalysis } from '../lib/storage.js'
import { modelSource } from '../lib/llm.js'

// GitHub Pages 是纯静态托管，没有 /api 代理，AI 抽取不可用；
// 默认切到本地摘录，并说明原因，避免用户以为功能坏了。
const isStaticHost = typeof location !== 'undefined' && /\.github\.io$/i.test(location.hostname)

export function Home() {
  const { analyses, startAnalysis, navigate, refresh, toast } = useApp()
  const [mode, setMode] = useState(isStaticHost ? 'local' : 'ai')
  const [over, setOver] = useState(false)
  const [picked, setPicked] = useState(null)
  const [confirmDel, setConfirmDel] = useState(null)
  const inputRef = useRef(null)

  const model = modelSource()
  const llmOk = model.kind !== 'none'

  const onFiles = (files) => {
    const f = files?.[0]
    if (!f) return
    if (!/\.pdf$/i.test(f.name)) {
      toast('目前只支持 PDF 文件', 'error')
      return
    }
    if (f.size > 80 * 1024 * 1024) {
      toast('文件超过 80 MB，请先拆分或压缩', 'error')
      return
    }
    setPicked(f)
  }

  const del = async (rec) => {
    await deleteAnalysis(rec.id)
    setConfirmDel(null)
    await refresh()
    toast('已删除该分析记录')
  }

  return (
    <>
      <section className="hero">
        <div className="hero-grid" />
        <div className="wrap hero-inner">
          <div>
            <div className="kicker" style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
              <span style={{ width: 18, height: 1, background: 'var(--accent)', display: 'inline-block' }} />
              科研文献实验方法提取
            </div>
            <h1 style={{ marginTop: 14 }}>
              把论文里的实验方法，
              <br />
              还原成<em>能照着做</em>的步骤
            </h1>
            <p className="hero-lead">
              上传一篇论文 PDF，逐段提取试剂、仪器、温度、时间、浓度与操作顺序。
              每一条结论都带着原文和页码——找不到出处的，会明确标出来，而不是编一个看起来合理的数值。
            </p>
            <div className="hero-meta">
              <div className="hero-meta-item">
                <b>逐字回查</b>
                <span>引用必须能在 PDF 里找到</span>
              </div>
              <div className="hero-meta-item">
                <b>页码级溯源</b>
                <span>点参数即回到原文页</span>
              </div>
              <div className="hero-meta-item">
                <b>DOCX · XLSX · PDF</b>
                <span>导出可直接打印的方案</span>
              </div>
            </div>
          </div>

          <div className="hero-figure">
            <div className="upload-card">
              <div className="upload-head">
                <span className="kicker">新建分析</span>
                <div className="mode-toggle" title="AI 需要模型 Key；本地规则不需要">
                  <button className={mode === 'ai' ? 'on' : ''} onClick={() => setMode('ai')}>
                    AI 抽取
                  </button>
                  <button className={mode === 'local' ? 'on' : ''} onClick={() => setMode('local')}>
                    本地摘录
                  </button>
                </div>
              </div>
              <div className="upload-body">
                {picked ? (
                  <div className="picked">
                    <div className="picked-file">
                      <span className="picked-icon">
                        <Icon.file size={17} />
                      </span>
                      <div style={{ minWidth: 0 }}>
                        <div className="picked-name" title={picked.name}>
                          {picked.name}
                        </div>
                        <div className="tiny muted">
                          {formatBytes(picked.size)} · {mode === 'ai' ? 'AI 抽取' : '本地规则摘录'}
                        </div>
                      </div>
                    </div>
                    <div className="picked-actions">
                      <button className="btn btn-sm" onClick={() => setPicked(null)}>
                        换一个
                      </button>
                      <button
                        className="btn btn-primary"
                        style={{ flex: 1 }}
                        onClick={() => startAnalysis(picked, mode)}
                      >
                        <Icon.sparkle size={13} />
                        开始分析
                      </button>
                    </div>
                  </div>
                ) : (
                  <div
                    className={`dropzone ${over ? 'over' : ''}`}
                    onDragOver={(e) => {
                      e.preventDefault()
                      setOver(true)
                    }}
                    onDragLeave={() => setOver(false)}
                    onDrop={(e) => {
                      e.preventDefault()
                      setOver(false)
                      onFiles(e.dataTransfer.files)
                    }}
                    onClick={() => inputRef.current?.click()}
                  >
                    <div className="dropzone-icon">
                      <Icon.upload size={18} />
                    </div>
                    <b>拖入 PDF，或点击选择文件</b>
                    <span>支持中英文论文 · 单篇 ≤ 80 MB</span>
                    <input
                      ref={inputRef}
                      type="file"
                      accept="application/pdf,.pdf"
                      hidden
                      onChange={(e) => {
                        onFiles(e.target.files)
                        e.target.value = ''
                      }}
                    />
                  </div>
                )}
                {isStaticHost && (
                  <div className="note" style={{ marginTop: 12 }}>
                    <Icon.warn size={14} />
                    <span>
                      GitHub Pages 是静态托管，没有服务端代理：<b>本地摘录</b>可完整使用（解析、核验、导出都在浏览器里完成）；
                      AI 抽取需在本机运行 <code className="mono" style={{ margin: '0 4px' }}>npm run serve</code>
                      后访问 127.0.0.1:8787。
                    </span>
                  </div>
                )}
                {mode === 'ai' && !llmOk && !isStaticHost && (
                  <div className="note" style={{ marginTop: 12 }}>
                    <Icon.warn size={14} />
                    <span>
                      还没有可用的模型：在「设置」里填 API Key，或在项目根目录的 .env.local 写
                      <code className="mono" style={{ margin: '0 4px' }}>DEEPSEEK_API_KEY</code>
                      后重启服务。
                      <a
                        onClick={(e) => {
                          e.stopPropagation()
                          navigate('/settings')
                        }}
                        style={{ color: 'var(--accent)', textDecoration: 'underline', cursor: 'pointer' }}
                      >
                        去设置
                      </a>
                      ，也可以先切到「本地摘录」核对原文。
                    </span>
                  </div>
                )}
                {mode === 'ai' && llmOk && (
                  <div className="note" style={{ marginTop: 12 }}>
                    <Icon.shield size={14} style={{ color: 'var(--accent)' }} />
                    <span>
                      当前模型 <b className="mono" style={{ fontSize: 12 }}>{model.model}</b>
                      （{model.label}）
                      {model.kind === 'server' ? '，密钥保存在本机服务端，浏览器不接触 Key' : ''}
                    </span>
                  </div>
                )}
                <div className="upload-foot">
                  <Icon.shield size={13} style={{ flex: 'none', color: 'var(--accent)' }} />
                  <span>PDF 只在你的浏览器里解析；只把实验相关片段发送给你自己的模型服务，不上传到本工具服务器。</span>
                </div>
              </div>
            </div>
          </div>
        </div>
      </section>

      <div className="wrap">
        <div className="feature-strip">
          <div className="feature">
            <span className="feature-idx">01</span>
            <div>
              <h4>引用核验，不靠自觉</h4>
              <p>模型给出的每条原文都会由代码在 PDF 里逐字回查。定位不到、或数值与原文不一致的条目会被标红，交给你判断。</p>
            </div>
          </div>
          <div className="feature">
            <span className="feature-idx">02</span>
            <div>
              <h4>原文 / 翻译 / 步骤 三栏对照</h4>
              <p>整理后的步骤逐条挂回原文句子。点任意参数，右侧直接打开 PDF 原页并高亮对应段落。</p>
            </div>
          </div>
          <div className="feature">
            <span className="feature-idx">03</span>
            <div>
              <h4>缺什么就写「未说明」</h4>
              <p>浓度、纯度、厂家、离心转速没写，就明确标成「论文未说明」，并汇总成一张待补参数表。</p>
            </div>
          </div>
        </div>

        <div className="section-head">
          <h3>
            最近分析
            {analyses.length > 0 && <span className="count">{analyses.length}</span>}
          </h3>
          <button className="btn btn-sm" onClick={() => navigate('/compare')}>
            <Icon.compare size={13} />
            多篇对比
          </button>
        </div>

        {analyses.length === 0 ? (
          <div className="recent-list">
            <Empty
              icon="book"
              title="还没有分析记录"
              desc="上传第一篇论文，几秒钟后这里会出现它的实验方法卡片"
            />
          </div>
        ) : (
          <div className="recent-list">
            <div className="recent-head">
              <span>论文</span>
              <span>页数</span>
              <span>实验 / 步骤</span>
              <span>引用核验</span>
              <span>时间</span>
            </div>
            {analyses.map((a) => {
              const st = a.result?.stats || {}
              const rate = st.quotes ? Math.round(((st.exact || 0) + (st.partial || 0) * 0.6) / st.quotes * 100) : 0
              return (
                <div key={a.id} className="recent-row" onClick={() => navigate(`/a/${a.id}`)}>
                  <div style={{ minWidth: 0 }}>
                    <div className="recent-title">{paperTitleOf(a) || '（未识别标题）'}</div>
                    <div className="recent-sub">
                      {[
                        !paperTitleOf(a) ? a.fileName : null,
                        a.meta?.authors?.split(',')[0],
                        a.meta?.year,
                        a.mode === 'local' ? '本地摘录' : 'AI 抽取',
                      ]
                        .filter(Boolean)
                        .join(' · ')}
                    </div>
                  </div>
                  <div className="recent-cell c2 num">{a.meta?.pages || '—'}</div>
                  <div className="recent-cell c3 num">
                    {st.experiments || 0} / {st.steps || 0}
                  </div>
                  <div className="recent-cell c4">
                    <span className={`badge ${rate >= 90 ? 'ok' : rate >= 60 ? 'warn' : 'err'}`}>
                      {st.verifiedRate ?? rate}%
                    </span>
                  </div>
                  <div className="recent-cell" style={{ display: 'flex', alignItems: 'center', gap: 4 }}>
                    <span className="tiny">{formatDay(a.createdAt)}</span>
                    <button
                      className="icon-btn"
                      style={{ width: 24, height: 24, marginLeft: 'auto' }}
                      title="删除"
                      onClick={(e) => {
                        e.stopPropagation()
                        setConfirmDel(a)
                      }}
                    >
                      <Icon.trash size={13} />
                    </button>
                  </div>
                </div>
              )
            })}
          </div>
        )}

        <div style={{ marginTop: 22 }} className="note">
          <Icon.shield size={14} />
          <span>
            所有记录保存在本机浏览器（IndexedDB），清除浏览器数据会一并删除。如果论文尚未发表，请避免在公共电脑上分析。
          </span>
        </div>
      </div>

      {confirmDel && (
        <div className="modal-mask" onClick={() => setConfirmDel(null)}>
          <div className="modal" style={{ width: 'min(420px, 100%)' }} onClick={(e) => e.stopPropagation()}>
            <div className="modal-head">
              <Icon.trash size={18} style={{ color: 'var(--red)', marginTop: 2 }} />
              <div>
                <h3>删除这条分析？</h3>
                <p>「{confirmDel.meta?.title || confirmDel.fileName}」的提取结果、缓存的 PDF 都会从本机删除，无法恢复。</p>
              </div>
            </div>
            <div className="modal-foot">
              <button className="btn" onClick={() => setConfirmDel(null)}>
                取消
              </button>
              <button className="btn btn-danger" onClick={() => del(confirmDel)}>
                删除
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  )
}
