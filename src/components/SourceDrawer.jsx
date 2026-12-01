import React, { useEffect, useRef, useState } from 'react'
import { Icon, CopyBtn } from './ui.jsx'
import { getFile, getDoc } from '../lib/storage.js'
import { getPdfDocument, renderPageToCanvas } from '../lib/pdf.js'

export function SourceDrawer({ analysis, quote, onClose }) {
  const [pdfDoc, setPdfDoc] = useState(null)
  const [doc, setDoc] = useState(null)
  const [mode, setMode] = useState('loading') // loading | pdf | text | error
  const [page, setPage] = useState(quote?.pages?.[0] || quote?.page || 1)
  const [factor, setFactor] = useState(1)
  const canvasRef = useRef(null)
  const wrapRef = useRef(null)
  const stageRef = useRef(null)
  const [errMsg, setErrMsg] = useState('')

  useEffect(() => {
    let dead = false
    ;(async () => {
      try {
        const d = await getDoc(analysis.id)
        if (!dead) setDoc(d)
        const blob = await getFile(analysis.id)
        if (blob) {
          const bytes = new Uint8Array(await blob.arrayBuffer())
          const p = await getPdfDocument(analysis.id, bytes)
          if (!dead) {
            setPdfDoc(p)
            setMode('pdf')
          }
        } else {
          if (!dead) setMode('text')
        }
      } catch (e) {
        console.error(e)
        if (!dead) {
          setErrMsg(e?.message || '原文件读取失败')
          setMode('text')
        }
      }
    })()
    return () => {
      dead = true
    }
  }, [analysis.id])

  useEffect(() => {
    if (!pdfDoc || mode !== 'pdf') return
    let dead = false
    ;(async () => {
      try {
        const canvas = canvasRef.current
        if (!canvas) return
        const width = Math.max(280, Math.min(520, (wrapRef.current?.clientWidth || 500) - 30))
        const pageObj = await pdfDoc.getPage(page)
        const vp1 = pageObj.getViewport({ scale: 1 })
        const scale = Math.max(0.5, Math.min(2, width / vp1.width))
        await renderPageToCanvas(pdfDoc, page, canvas, scale)
        const displayed = canvas.getBoundingClientRect().width || width
        if (!dead) setFactor(displayed / vp1.width)
      } catch (e) {
        if (!dead) {
          setErrMsg(e?.message || '页面渲染失败')
          setMode('text')
        }
      }
    })()
    return () => {
      dead = true
    }
  }, [pdfDoc, page, mode])

  useEffect(() => {
    const onKey = (e) => {
      if (e.key === 'Escape') onClose()
    }
    window.addEventListener('keydown', onKey)
    document.body.style.overflow = 'hidden'
    return () => {
      window.removeEventListener('keydown', onKey)
      document.body.style.overflow = ''
    }
  }, [onClose])

  const pages = quote?.pages?.length ? quote.pages : quote?.page ? [quote.page] : []
  const idx = pages.indexOf(page)
  const rects = (quote?.rects || []).filter((r) => r.page === page)
  const pageData = doc?.pages?.find((p) => p.page === page)

  // 渲染完成后把视口滚到第一处高亮
  useEffect(() => {
    const stage = stageRef.current
    if (!stage || !rects.length || mode !== 'pdf') return
    const top = rects[0].y * factor
    stage.scrollTop = Math.max(0, top - 48)
  }, [factor, page, mode, quote])

  const textHighlight = (() => {
    if (!pageData?.text || !quote) return null
    const needle = (quote.matched || quote.text || '').slice(0, 160)
    if (!needle) return null
    const at = pageData.text.indexOf(needle)
    if (at < 0) return null
    return { before: pageData.text.slice(Math.max(0, at - 700), at), mark: pageData.text.slice(at, at + needle.length), after: pageData.text.slice(at + needle.length, at + needle.length + 700) }
  })()

  return (
    <>
      <div className="drawer-mask" onClick={onClose} />
      <aside className="drawer" role="dialog" aria-label="原文出处">
        <div className="drawer-head">
          <Icon.link size={15} style={{ color: 'var(--accent)' }} />
          <h3>原文出处</h3>
          <span className="mono tiny muted">p.{page}</span>
          <button className="icon-btn" onClick={onClose} title="关闭（Esc）">
            <Icon.close size={15} />
          </button>
        </div>

        <div className="drawer-meta">
          <span className={`badge ${quote?.status === 'missing' ? 'err' : quote?.status === 'partial' ? 'warn' : 'ok'}`}>
            {quote?.status === 'missing' ? '未能在原文定位' : quote?.status === 'partial' ? '部分匹配' : '逐字匹配'}
          </span>
          <span className="badge info">
            {quote?.source === 'caption' ? '图注' : quote?.source === 'table' ? '表格' : quote?.source === 'si' ? '补充材料' : '正文'}
          </span>
          <span className="tiny muted">PDF 物理页码</span>
        </div>

        {mode === 'pdf' ? (
          <>
            <div className="pdf-toolbar">
              <span>原页高亮</span>
              <div style={{ display: 'flex', gap: 5, alignItems: 'center' }}>
                <button className="pagebtn" disabled={idx <= 0} onClick={() => setPage(pages[idx - 1])}>
                  <Icon.chevron size={11} style={{ transform: 'rotate(180deg)' }} />
                  上一处
                </button>
                <span className="mono" style={{ fontSize: 11 }}>
                  {idx + 1}/{pages.length || 1}
                </span>
                <button className="pagebtn" disabled={idx < 0 || idx >= pages.length - 1} onClick={() => setPage(pages[idx + 1])}>
                  下一处
                  <Icon.chevron size={11} />
                </button>
              </div>
            </div>
            <div
              className="pdf-stage"
              ref={(el) => {
                wrapRef.current = el
                stageRef.current = el
              }}
            >
              <div style={{ position: 'relative', width: 'fit-content', margin: '0 auto' }}>
                <canvas ref={canvasRef} />
                {rects.map((r, i) => (
                  <div
                    key={i}
                    className="hl"
                    style={{ left: r.x * factor, top: r.y * factor, width: r.w * factor, height: r.h * factor }}
                  />
                ))}
              </div>
            </div>
          </>
        ) : (
          <div className="pdf-toolbar">
            <span>{mode === 'loading' ? '正在打开原文件…' : errMsg || '未缓存原文件，显示解析出的文本'}</span>
          </div>
        )}

        <div className="drawer-scroll">
          {!pdfDoc && pageData && (
            <div style={{ padding: '14px 18px', borderBottom: '1px solid var(--line-2)' }}>
              <div className="kicker" style={{ marginBottom: 6 }}>
                该页解析文本
              </div>
              <div style={{ fontFamily: 'var(--serif)', fontSize: 13, lineHeight: 1.8, color: '#2a3138' }}>
                {textHighlight ? (
                  <>
                    …{textHighlight.before}
                    <mark style={{ background: '#fbe6bd' }}>{textHighlight.mark}</mark>
                    {textHighlight.after}…
                  </>
                ) : (
                  <span className="muted">（该页没有可定位的文本，可能是扫描页）</span>
                )}
              </div>
            </div>
          )}

          <div className="drawer-quote">
            <div className="quote-bar" style={{ marginBottom: 8 }}>
              <span className="kicker">English original</span>
              <span style={{ marginLeft: 'auto' }}>
                <CopyBtn text={quote?.text || ''} label="复制原文" />
              </span>
            </div>
            <div style={{ fontFamily: 'var(--serif)', fontSize: 14, lineHeight: 1.85, color: '#1d2328' }}>{quote?.text}</div>
          </div>

          {quote?.translation && (
            <div className="drawer-quote">
              <div className="kicker" style={{ marginBottom: 8 }}>
                中文翻译
              </div>
              <div style={{ fontSize: 13, lineHeight: 1.9, color: 'var(--ink-2)' }}>{quote.translation}</div>
            </div>
          )}

          <div className="drawer-quote" style={{ borderBottom: 'none' }}>
            <div className="note">
              <Icon.shield size={14} />
              <span>
                {quote?.status === 'missing'
                  ? '这段引用没有在 PDF 文本里逐字找到。可能是扫描版、公式符号被拆分，或模型改写了原文。请务必对照上方原页人工核对后再使用。'
                  : '高亮位置由本地文本匹配计算，不采信模型自报的页码。如遇排版误差，以上方原页为准。'}
              </span>
            </div>
          </div>
        </div>

        <div className="drawer-foot">
          <button
            className="btn btn-sm"
            onClick={() => setPage((p) => Math.max(1, p - 1))}
            disabled={mode !== 'pdf' || page <= 1}
          >
            <Icon.chevron size={11} style={{ transform: 'rotate(180deg)' }} />
            上一页
          </button>
          <button
            className="btn btn-sm"
            onClick={() => setPage((p) => p + 1)}
            disabled={mode !== 'pdf' || !analysis.meta?.pages || page >= analysis.meta.pages}
          >
            下一页
            <Icon.chevron size={11} />
          </button>
          <span className="tiny muted" style={{ marginLeft: 'auto' }}>
            共 {analysis.meta?.pages || '?'} 页
          </span>
        </div>
      </aside>
    </>
  )
}
