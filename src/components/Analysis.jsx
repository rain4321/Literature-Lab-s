import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useApp } from './App.jsx'
import { Icon, Rich, SourceChip, Unspec, Empty, Badge, PanelTitle, CopyBtn, AddBtn } from './ui.jsx'
import { ExperimentCard } from './Steps.jsx'
import { MaterialsPanel, InstrumentsPanel, DataPanel, ExtraPanel } from './panels.jsx'
import { SourceDrawer } from './SourceDrawer.jsx'
import { Notepad } from './Notepad.jsx'
import { getAnalysis, saveAnalysis, getFile, getDoc, saveDoc } from '../lib/storage.js'
import { isUnspec, pct, formatDate, formatBytes, isFileNameLike, paperTitleOf } from '../lib/util.js'
import { normalizePayload, itemKey, tablePayload } from '../lib/notepad.js'

const SECTIONS = [
  { id: 'meta', label: '论文信息', icon: 'book' },
  { id: 'materials', label: '材料与试剂', icon: 'beaker' },
  { id: 'steps', label: '实验步骤', icon: 'layers' },
  { id: 'conditions', label: '条件与仪器', icon: 'thermo' },
  { id: 'analysis', label: '数据分析', icon: 'table' },
  { id: 'extra', label: '补充与核验', icon: 'file' },
]

const EMPTY_ITEMS = []

export function AnalysisPage({ id }) {
  const { navigate, toast, startAnalysis, analyses } = useApp()
  const [record, setRecord] = useState(null)
  const [loading, setLoading] = useState(true)
  const [section, setSection] = useState('meta')
  const [quote, setQuote] = useState(null)
  const [exportOpen, setExportOpen] = useState(false)
  const [editable, setEditable] = useState(false)
  const [busy, setBusy] = useState('')
  const [reOpen, setReOpen] = useState(false)
  const [ocrState, setOcrState] = useState({ running: false, progress: 0, msg: '' })
  // 编辑台：右侧浮动面板，可把步骤/译文/表格行拖进去改写，内容随记录存在本机
  const [notepadOpen, setNotepadOpen] = useState(() => {
    try {
      return localStorage.getItem('litlab.np.open') === '1'
    } catch (_) {
      return false
    }
  })
  const [dragActive, setDragActive] = useState(false)
  const [saveState, setSaveState] = useState('')
  const recordRef = useRef(null)
  const saveSeq = useRef(0)
  const notepadItems = Array.isArray(record?.notepad?.items) ? record.notepad.items : EMPTY_ITEMS
  const itemsRef = useRef(notepadItems)
  recordRef.current = record
  itemsRef.current = notepadItems

  // 手机上编辑台是底部抽屉，提示条要上移，避免盖住保存栏
  useEffect(() => {
    document.body.classList.toggle('np-open', notepadOpen)
    return () => document.body.classList.remove('np-open')
  }, [notepadOpen])
  // 字号偏好：页面整体缩放，正文、表格、步骤一起变大（存本机）
  const [fs, setFs] = useState(() => {
    const v = Number(localStorage.getItem('litlab.fs') || '1')
    return [1, 1.08, 1.16].includes(v) ? v : 1
  })
  const changeFs = (v) => {
    setFs(v)
    try {
      localStorage.setItem('litlab.fs', String(v))
    } catch (_) {
      /* 隐私模式下写不进去也无所谓 */
    }
  }

  useEffect(() => {
    let dead = false
    setLoading(true)
    getAnalysis(id)
      .then((r) => {
        if (!dead) {
          setRecord(r)
          setLoading(false)
        }
      })
      .catch(() => !dead && setLoading(false))
    return () => {
      dead = true
    }
  }, [id])

  const result = record?.result
  const meta = record?.meta
  const stats = result?.stats || {}
  // 标题只认论文本身；历史记录里如果存的是文件名，这里也按"未识别"处理
  const paperTitle = paperTitleOf(record)

  // 历史记录自愈：旧版本可能把文件名存成了标题。用本机缓存的版面数据重新识别一次，
  // 不需要重新分析，也不会改动任何抽取结果。
  useEffect(() => {
    if (!record) return
    if (record.meta?.title && !isFileNameLike(record.meta.title, record.fileName)) return
    let dead = false
    ;(async () => {
      try {
        const doc = await getDoc(record.id)
        if (!doc?.pages?.length) return
        const { extractPaperMeta } = await import('../lib/pdf.js')
        const fresh = extractPaperMeta(doc.pages, {}, record.fileName || '')
        if (dead || !fresh?.title) return
        const next = { ...record, meta: { ...record.meta, title: fresh.title } }
        setRecord(next)
        await saveAnalysis(next)
      } catch (_) {
        /* 识别不出来就保持"未识别"，不影响其它内容 */
      }
    })()
    return () => {
      dead = true
    }
  }, [record?.id])

  const counts = useMemo(
    () => ({
      meta: 0,
      materials: result?.materials?.length || 0,
      steps: result?.stats?.experiments || 0,
      conditions: (result?.conditions?.length || 0) + (result?.instruments?.length || 0),
      analysis: result?.dataAnalysis?.length || 0,
      extra: result?.gaps?.length || 0,
    }),
    [result]
  )

  const onOpenSource = useCallback((q) => {
    if (!q) return
    setQuote(q)
  }, [])

  const setNpOpen = useCallback((v) => {
    setNotepadOpen(v)
    try {
      localStorage.setItem('litlab.np.open', v ? '1' : '0')
    } catch (_) {
      /* 隐私模式忽略 */
    }
  }, [])

  const saveNotepad = useCallback(async () => {
    const r = recordRef.current
    if (!r) return
    const seq = ++saveSeq.current
    setSaveState('saving')
    try {
      await saveAnalysis(r)
      if (saveSeq.current !== seq) return
      setSaveState('saved')
      setTimeout(() => {
        // 只有"最后一次保存"的提示才允许被清掉，避免早先的定时器把新状态抹掉
        if (saveSeq.current === seq) setSaveState('')
      }, 2200)
    } catch (e) {
      if (saveSeq.current === seq) setSaveState('')
      toast('编辑台保存失败：' + (e?.message || e), 'error')
    }
  }, [toast])

  // 编辑台内容 650ms 防抖自动保存；面板上也有手动「保存」与 Ctrl+S
  useEffect(() => {
    if (!record?.notepad?.updatedAt) return
    const t = setTimeout(() => saveNotepad(), 650)
    return () => clearTimeout(t)
  }, [record?.notepad?.updatedAt, saveNotepad])

  const changeNotepad = useCallback((nextItems) => {
    setSaveState('dirty')
    setRecord((r) => {
      if (!r) return r
      const stamp = Math.max(Date.now(), (r.notepad?.updatedAt || 0) + 1)
      return { ...r, notepad: { items: nextItems, updatedAt: stamp } }
    })
  }, [])

  const addToNotepad = useCallback(
    (payload) => {
      const item = normalizePayload(payload)
      if (!item) return
      setNpOpen(true)
      const list = itemsRef.current || []
      const dup = list.find((it) => itemKey(it) === itemKey(item))
      if (dup) {
        toast('这条已经在编辑台里了')
        return
      }
      const next = [...list, item]
      itemsRef.current = next
      setSaveState('dirty')
      setRecord((r) => {
        if (!r) return r
        const stamp = Math.max(Date.now(), (r.notepad?.updatedAt || 0) + 1)
        return { ...r, notepad: { items: next, updatedAt: stamp } }
      })
      // 面板打开后把新条目滚进视野（列表很长时不至于"加了却看不到"）
      setTimeout(() => {
        document.getElementById(`np-item-${item.id}`)?.scrollIntoView({ block: 'nearest', behavior: 'smooth' })
      }, 180)
      toast('已加入编辑台')
    },
    [setNpOpen, toast]
  )

  const startDrag = useCallback(() => setDragActive(true), [])
  const endDrag = useCallback(() => setDragActive(false), [])

  // 拖拽结束（无论在哪儿松手）都要收掉右侧投放提示
  useEffect(() => {
    if (!dragActive) return
    const end = () => setDragActive(false)
    window.addEventListener('dragend', end)
    window.addEventListener('drop', end)
    return () => {
      window.removeEventListener('dragend', end)
      window.removeEventListener('drop', end)
    }
  }, [dragActive])

  const onEditStep = useCallback(
    (expId, stepIdx, text) => {
      const r = recordRef.current
      if (!r) return
      const next = {
        ...r,
        result: {
          ...r.result,
          experiments: r.result.experiments.map((e) =>
            e.id === expId
              ? { ...e, steps: e.steps.map((s, i) => (i === stepIdx ? { ...s, zh: text, text, edited: true } : s)) }
              : e
          ),
        },
      }
      recordRef.current = next
      setRecord(next)
      saveAnalysis(next).catch((e) => toast('修改未能保存到本机：' + (e?.message || e), 'error'))
      toast('已保存修改（本机）')
    },
    [toast]
  )

  const doExport = async (kind) => {
    if (!record) return
    setExportOpen(false)
    setBusy(kind)
    try {
      if (kind === 'docx') {
        const { exportDocx } = await import('../lib/exporters.js')
        await exportDocx(record)
        toast('DOCX 已生成')
      } else if (kind === 'xlsx') {
        const { exportXlsx } = await import('../lib/exporters.js')
        await exportXlsx(record)
        toast('XLSX 已生成')
      } else {
        const { exportPdf } = await import('../lib/exporters.js')
        exportPdf(record)
        toast('已打开打印窗口，选择「另存为 PDF」')
      }
    } catch (e) {
      console.error(e)
      toast('导出失败：' + (e?.message || e), 'error')
    } finally {
      setBusy('')
    }
  }

  const reAnalyze = async (mode) => {
    setReOpen(false)
    try {
      const blob = await getFile(record.id)
      if (!blob) {
        toast('本机没有缓存原 PDF，请重新上传', 'error')
        return
      }
      const file = new File([blob], record.fileName, { type: 'application/pdf' })
      navigate('/')
      setTimeout(() => startAnalysis(file, mode), 120)
    } catch (e) {
      toast('无法读取原文件：' + (e?.message || e), 'error')
    }
  }

  const runOcr = async () => {
    setOcrState({ running: true, progress: 0, msg: '准备中…' })
    try {
      const { ocrPage } = await import('../lib/pdf.js')
      const blob = await getFile(record.id)
      const doc = await getDoc(record.id)
      if (!blob || !doc) throw new Error('本机没有缓存原 PDF')
      const bytes = new Uint8Array(await blob.arrayBuffer())
      const targets = doc.pages.filter((p) => p.empty)
      for (let i = 0; i < targets.length; i++) {
        const p = targets[i]
        setOcrState({ running: true, progress: i / targets.length, msg: `识别第 ${p.page} 页（${i + 1}/${targets.length}）` })
        const text = await ocrPage(bytes, p.page, (pr) =>
          setOcrState((s) => ({ ...s, progress: (i + pr) / targets.length }))
        )
        p.text = text
        p.paragraphs = text.split(/\n{2,}/).map((t) => t.replace(/\s+/g, ' ').trim()).filter(Boolean)
        p.spans = []
        p.empty = text.replace(/\s/g, '').length < 40
      }
      await saveDoc(record.id, { pages: doc.pages })
      const left = doc.pages.filter((p) => p.empty).length
      setOcrState({ running: false, progress: 1, msg: left ? `仍有 ${left} 页无法识别` : 'OCR 完成' })
      toast('OCR 完成，建议重新分析以更新引用位置')
    } catch (e) {
      console.error(e)
      setOcrState({ running: false, progress: 0, msg: '识别失败：' + (e?.message || e) })
      toast('OCR 失败：' + (e?.message || e), 'error')
    }
  }

  if (loading) {
    return (
      <div className="wrap">
        <div className="empty" style={{ paddingTop: 80 }}>
          <span>正在读取分析结果…</span>
        </div>
      </div>
    )
  }

  if (!record) {
    return (
      <div className="wrap">
        <Empty icon="file" title="找不到这条分析记录" desc="可能在清理浏览器数据时被删除了" />
        <div style={{ textAlign: 'center', marginTop: 16 }}>
          <button className="btn" onClick={() => navigate('/')}>
            回到工作台
          </button>
        </div>
      </div>
    )
  }

  const integrityWarn = stats.missing > 0 || stats.numberIssues > 0
  const integrityDesc = (() => {
    const parts = []
    if (stats.missing > 0) parts.push(`${stats.missing} 条引用没能在 PDF 中逐字找到`)
    if (stats.partial > 0) parts.push(`${stats.partial} 条只匹配到部分片段`)
    if (stats.numberIssues > 0) parts.push(`${stats.numberIssues} 处结构化数值与引用原文不一致`)
    if (!parts.length)
      return '每条原文引用都通过了逐字回查，结构化数值也已与引用文本比对。页码由本地文本计算，不采信模型自报。'
    return `${parts.join('，')}。这些条目已经标红，没有被静默修正。`
  })()

  return (
    <div className={`wrap ${notepadOpen ? 'with-notepad' : ''}`}>
      {/* 缩放层：只包内容区，抽屉/弹窗留在外面，避免 fixed 定位被 zoom 影响 */}
      <div className="zoom-area" style={{ zoom: String(fs) }}>
      <div className="analysis-head">
        <div className="crumb">
          <a onClick={() => navigate('/')}>工作台</a>
          <Icon.chevron size={11} />
          <span>分析结果</span>
          <span className="mono tiny" style={{ marginLeft: 4 }}>
            {record.id.slice(-6)}
          </span>
        </div>
        <h1 className={`paper-title ${paperTitle ? '' : 'is-unknown'}`}>{paperTitle || '原文标题未能识别'}</h1>
        <div className="paper-meta">
          {meta?.authors && <span>{meta.authors}</span>}
          {meta?.journal && (
            <>
              {meta.authors && <span className="sep" />}
              <span>{meta.journal}</span>
            </>
          )}
          {meta?.year && (
            <>
              <span className="sep" />
              <span className="mono">{meta.year}</span>
            </>
          )}
          {meta?.doi && (
            <>
              <span className="sep" />
              <span className="mono">DOI {meta.doi}</span>
            </>
          )}
          <span className="sep" />
          <span>{meta?.pages} 页</span>
          <span className="sep" />
          <span>{record.mode === 'local' ? '本地规则摘录' : 'AI 抽取'}</span>
          {!paperTitle && (
            <>
              <span className="sep" />
              <span className="mono" title={record.fileName}>
                上传文件：{record.fileName}
              </span>
            </>
          )}
        </div>

        <div className="analysis-actions">
          <div className="fs-group" title="正文字号">
            {[
              [1, '标准'],
              [1.08, '大'],
              [1.16, '特大'],
            ].map(([v, label]) => (
              <button key={v} className={fs === v ? 'on' : ''} onClick={() => changeFs(v)}>
                {label}
              </button>
            ))}
          </div>
          <button className="btn btn-sm" onClick={() => setReOpen(true)}>
            <Icon.refresh size={13} />
            重新分析
          </button>
          <button
            className={`btn btn-sm ${notepadOpen ? 'btn-primary' : ''}`}
            onClick={() => setNpOpen(!notepadOpen)}
            title="打开右侧编辑台：把步骤拖进去改写、保存"
          >
            <Icon.pen size={13} />
            编辑台{notepadItems.length > 0 ? ` ${notepadItems.length}` : ''}
          </button>
          <div style={{ position: 'relative' }}>
            <button className="btn btn-sm btn-primary" onClick={() => setExportOpen((v) => !v)} disabled={!!busy}>
              <Icon.download size={13} />
              {busy ? '生成中…' : '导出'}
              <Icon.down size={12} />
            </button>
            {exportOpen && (
              <>
                <div style={{ position: 'fixed', inset: 0, zIndex: 20 }} onClick={() => setExportOpen(false)} />
                <div
                  style={{
                    position: 'absolute',
                    top: 38,
                    left: 0,
                    zIndex: 21,
                    background: '#fff',
                    border: '1px solid var(--line)',
                    borderRadius: 6,
                    boxShadow: 'var(--shadow-md)',
                    padding: 4,
                    minWidth: 190,
                  }}
                >
                  {[
                    ['docx', 'Word 文档（.docx）', '规范排版，可直接打印'],
                    ['xlsx', 'Excel 表格（.xlsx）', '试剂 / 条件 / 步骤 / 原文四表'],
                    ['pdf', 'PDF（浏览器打印）', '另存为 PDF，保留版式'],
                  ].map(([k, label, sub]) => (
                    <button
                      key={k}
                      onClick={() => doExport(k)}
                      style={{ display: 'block', width: '100%', textAlign: 'left', padding: '7px 10px', borderRadius: 4 }}
                      onMouseEnter={(e) => (e.currentTarget.style.background = '#f7f6f1')}
                      onMouseLeave={(e) => (e.currentTarget.style.background = 'transparent')}
                    >
                      <div style={{ fontSize: 12.8, fontWeight: 550 }}>{label}</div>
                      <div className="tiny muted">{sub}</div>
                    </button>
                  ))}
                </div>
              </>
            )}
          </div>
          <button className={`btn btn-sm ${editable ? 'btn-primary' : ''}`} onClick={() => setEditable((v) => !v)}>
            {editable ? '编辑中（点击步骤可改）' : '编辑结果'}
          </button>
        </div>
      </div>

      <div className={`integrity ${integrityWarn ? 'warn' : ''}`}>
        <div className="integrity-icon">{integrityWarn ? <Icon.warn size={18} /> : <Icon.shield size={18} />}</div>
        <div className="integrity-main">
          <div className="integrity-title">
            {integrityWarn ? '有需要人工核对的条目' : '所有引用均已在原文中定位'}
            {record.mode === 'local' && <Badge tone="gray">本地规则模式</Badge>}
          </div>
          <div className="integrity-desc">{integrityDesc}</div>
        </div>
        <div className="integrity-stats">
          <div className="istat">
            <b>{stats.experiments || 0}</b>
            <span>实验</span>
          </div>
          <div className="istat">
            <b>{stats.steps || 0}</b>
            <span>步骤</span>
          </div>
          <div className="istat">
            <b style={{ color: stats.missing ? 'var(--amber)' : 'var(--accent)' }}>{stats.verifiedRate ?? 0}%</b>
            <span>引用核验</span>
          </div>
          <div className="istat">
            <b style={{ color: stats.numberIssues ? 'var(--red)' : 'var(--accent)' }}>{stats.numberIssues || 0}</b>
            <span>数值待核</span>
          </div>
        </div>
      </div>

      <div className="analysis-layout">
        <aside className="sidenav">
          <div className="sidenav-list">
            {SECTIONS.map((s, i) => (
              <button
                key={s.id}
                className={`sidenav-item ${section === s.id ? 'on' : ''}`}
                onClick={() => setSection(s.id)}
              >
                <span className="idx">{String(i + 1).padStart(2, '0')}</span>
                {s.label}
                {counts[s.id] > 0 && <span className="n">{counts[s.id]}</span>}
              </button>
            ))}
          </div>
          <div className="sidenav-sep" />
          <div className="sidenav-actions">
            <button className="btn" onClick={() => navigate('/compare')}>
              <Icon.compare size={13} />
              加入多篇对比
            </button>
          </div>
          <div className="sidenav-sep" />
          <div className="sidenav-meta tiny muted" style={{ padding: '0 10px', lineHeight: 1.7 }}>
            {formatDate(record.createdAt)}
            <br />
            {formatBytes(record.fileSize)} · {record.fileName.slice(0, 24)}
          </div>
        </aside>

        <div style={{ minWidth: 0 }}>
          {section === 'meta' && (
            <>
              <PanelTitle title="论文基本信息" desc="标题、作者与 DOI 由 PDF 元数据和首页版面推断，可能需人工校正" />
              <div className="meta-grid">
                <div className="meta-cell wide">
                  <div className="meta-k">Title</div>
                  <div className="meta-v" style={{ fontFamily: 'var(--serif)', fontSize: 16, lineHeight: 1.5 }}>
                    {paperTitle || <span className="muted">PDF 中未识别到标题</span>}
                  </div>
                </div>
                <div className="meta-cell wide">
                  <div className="meta-k">Authors</div>
                  <div className="meta-v small">{meta?.authors || <Unspec />}</div>
                </div>
                <div className="meta-cell">
                  <div className="meta-k">Journal / Source</div>
                  <div className="meta-v">{meta?.journal || <Unspec />}</div>
                </div>
                <div className="meta-cell">
                  <div className="meta-k">Year</div>
                  <div className="meta-v mono">{meta?.year || <Unspec />}</div>
                </div>
                <div className="meta-cell">
                  <div className="meta-k">DOI</div>
                  <div className="meta-v mono small">{meta?.doi || <Unspec />}</div>
                </div>
                <div className="meta-cell">
                  <div className="meta-k">提取方式 / 时间</div>
                  <div className="meta-v small">
                    {record.mode === 'local' ? '本地规则摘录' : 'AI 抽取 + 原文回查'} · {formatDate(record.createdAt)}
                  </div>
                </div>
              </div>

              {meta?.abstract && (
                <div className="panel" style={{ marginTop: 18 }}>
                  <div className="panel-head">
                    <h3>摘要（原文）</h3>
                    <div className="right">
                      <CopyBtn text={meta.abstract} label="复制" />
                    </div>
                  </div>
                  <div className="panel-body">
                    <div className="abstract-text">{meta.abstract}</div>
                  </div>
                </div>
              )}

              <div className="panel" style={{ marginTop: 18 }}>
                <div className="panel-head">
                  <h3>提取覆盖范围</h3>
                  <span className="tiny muted">识别到 {result?.sections?.length || 0} 个章节</span>
                </div>
                <div className="panel-body">
                  <div style={{ display: 'flex', gap: 24, flexWrap: 'wrap' }}>
                    {[
                      ['用于提取的章节', (result?.sections || []).filter((s) => s.used).length],
                      ['送入模型的片段', result?.segments?.length || 0],
                      ['实验条目', stats.experiments || 0],
                      ['原文引用', stats.quotes || 0],
                    ].map(([k, v]) => (
                      <div key={k}>
                        <div className="mono" style={{ fontSize: 20, fontWeight: 600 }}>
                          {v}
                        </div>
                        <div className="tiny muted">{k}</div>
                      </div>
                    ))}
                  </div>
                  <p className="tiny muted" style={{ marginTop: 14, lineHeight: 1.7 }}>
                    章节判断基于标题与段落中的方法动词密度。若论文把操作写在图注、表格脚注或补充材料里，
                    这些段落也会一并送入模型；在「补充信息 → 章节结构」里可以看到每一章的取舍。
                  </p>
                </div>
              </div>
            </>
          )}

          {section === 'materials' && (
            <>
              <PanelTitle title="实验材料与试剂" desc="只保留原文明确提供的信息，缺失字段统一标注「论文未说明」" />
              <MaterialsPanel materials={result?.materials || []} onOpenSource={onOpenSource} onAdd={addToNotepad} />
            </>
          )}

          {section === 'conditions' && (
            <>
              <PanelTitle
                title="实验条件与仪器"
                desc="上半部分是各实验的温度、时间、浓度等条件，下半部分是仪器型号与检测参数；点任一数值可回到原文"
                right={
                  <CopyBtn
                    text={[
                      ...(result?.conditions || []).map((c) => `${c.expTitle}\t${c.k}\t${c.v}\tp.${c.quote?.page ?? ''}`),
                      ...(result?.instruments || []).map((i) => `${i.expTitle || ''}\t${i.name_en}\t${i.model}\tp.${i.quote?.page ?? ''}`),
                    ].join('\n')}
                    label="复制全部"
                  />
                }
              />
              <ConditionsPanel result={result} onOpenSource={onOpenSource} onAdd={addToNotepad} />
              <div style={{ height: 20 }} />
              <InstrumentsPanel instruments={result?.instruments || []} onOpenSource={onOpenSource} onAdd={addToNotepad} />
            </>
          )}

          {section === 'steps' && (
            <>
              <PanelTitle
                title="实验步骤"
                desc={`${stats.experiments || 0} 项实验 · ${stats.steps || 0} 个整理步骤 · 每个步骤都可回到原文核对`}
                right={
                  <>
                    <span className={`badge ${stats.missing ? 'warn' : 'ok'}`}>
                      <Icon.shield size={11} />
                      引用核验 {stats.verifiedRate ?? 0}%
                    </span>
                  </>
                }
              />
              {(result?.experiments || []).length === 0 ? (
                <Empty icon="layers" title="没有生成实验条目" desc="可以尝试重新分析，或换用上下文更长的模型" />
              ) : (
                result.experiments.map((exp) => (
                  <ExperimentCard
                    key={exp.id}
                    exp={exp}
                    onOpenSource={onOpenSource}
                    onEditStep={onEditStep}
                    editable={editable}
                    onAdd={addToNotepad}
                    onStartDrag={startDrag}
                    onEndDrag={endDrag}
                  />
                ))
              )}
            </>
          )}

          {section === 'analysis' && (
            <>
              <PanelTitle title="数据分析方法" desc="统计方法、软件与拟合方式" />
              <DataPanel dataAnalysis={result?.dataAnalysis || []} onOpenSource={onOpenSource} onAdd={addToNotepad} />
            </>
          )}

          {section === 'extra' && (
            <>
              <PanelTitle title="补充信息" desc="未说明参数、待核对引用、章节结构与运行记录" />
              <ExtraPanel record={record} onOpenSource={onOpenSource} onOcr={runOcr} ocrState={ocrState} />
            </>
          )}
        </div>
      </div>
      </div>

      <Notepad
        open={notepadOpen}
        items={notepadItems}
        dragActive={dragActive}
        saveState={saveState}
        paperTitle={paperTitle}
        onOpen={() => setNpOpen(true)}
        onClose={() => {
          setNpOpen(false)
          saveNotepad()
        }}
        onChange={changeNotepad}
        onSave={saveNotepad}
        onOpenSource={onOpenSource}
      />

      {quote && <SourceDrawer analysis={record} quote={quote} onClose={() => setQuote(null)} />}

      {reOpen && (
        <div className="modal-mask" onClick={() => setReOpen(false)}>
          <div className="modal" style={{ width: 'min(480px, 100%)' }} onClick={(e) => e.stopPropagation()}>
            <div className="modal-head">
              <Icon.refresh size={18} style={{ marginTop: 2, color: 'var(--accent)' }} />
              <div>
                <h3>重新分析这篇论文</h3>
                <p>会生成一条新记录，当前结果保留，方便对照。</p>
              </div>
            </div>
            <div className="modal-body">
              <button
                className="btn"
                style={{ width: '100%', height: 56, justifyContent: 'flex-start', marginBottom: 8 }}
                onClick={() => reAnalyze('ai')}
              >
                <div style={{ textAlign: 'left' }}>
                  <div style={{ fontWeight: 600, fontSize: 13 }}>AI 抽取</div>
                  <div className="tiny muted">重新调用模型，生成翻译与整理步骤</div>
                </div>
              </button>
              <button className="btn" style={{ width: '100%', height: 56, justifyContent: 'flex-start' }} onClick={() => reAnalyze('local')}>
                <div style={{ textAlign: 'left' }}>
                  <div style={{ fontWeight: 600, fontSize: 13 }}>本地规则摘录</div>
                  <div className="tiny muted">不调用模型，只逐字摘录原文条款</div>
                </div>
              </button>
            </div>
            <div className="modal-foot">
              <button className="btn btn-ghost" onClick={() => setReOpen(false)}>
                取消
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}

/* ---------------- 实验条件 ---------------- */
function ConditionsPanel({ result, onOpenSource, onAdd }) {
  const experiments = result?.experiments || []
  const conditions = result?.conditions || []

  const grouped = experiments
    .map((e) => ({ exp: e, items: conditions.filter((c) => c.expId === e.id) }))
    .filter((g) => g.items.length > 0)

  const KEY_ORDER = ['温度', '时间', 'pH', '浓度', '离心', '转速', '波长']
  const quick = []
  for (const c of conditions) {
    const key = KEY_ORDER.find((k) => c.k.includes(k))
    if (key && !quick.some((q) => q.k === key)) quick.push({ k: key, v: c.v, quote: c.quote, exp: c.expTitle })
  }

  if (!grouped.length) {
    return (
      <Empty
        icon="thermo"
        title="没有提取到结构化条件"
        desc="原文的条件可能写在步骤句子里，可在「实验步骤」中查看参数标签"
      />
    )
  }

  return (
    <>
      {quick.length > 0 && (
        <div className="panel" style={{ marginBottom: 18 }}>
          <div className="panel-head">
            <h3>关键条件速览</h3>
            <span className="tiny muted">各实验首条同类型条件</span>
          </div>
          <div className="panel-body">
            <div className="cond-chips">
              {quick.map((q, i) => (
                <button className="cond-chip" key={i} onClick={() => onOpenSource(q.quote)} title={q.exp}>
                  <span className="k">{q.k}</span>
                  <span className={`v ${isUnspec(q.v) ? 'na' : ''}`}>{isUnspec(q.v) ? '未说明' : q.v}</span>
                  <span className="mono tiny" style={{ color: 'var(--blue)' }}>
                    p.{q.quote?.page ?? '?'}
                  </span>
                </button>
              ))}
            </div>
          </div>
        </div>
      )}

      <div className="panel">
        <div className="panel-head">
          <h3>按实验分组的条件表</h3>
          <span className="tiny muted">{conditions.length} 条</span>
        </div>
        <div className="panel-body">
          {grouped.map((g, gi) => (
            <div className="cond-group" key={g.exp.id}>
              <div className="cond-group-head">
                <span className="mono tiny" style={{ color: 'var(--muted-2)' }}>
                  {String(gi + 1).padStart(2, '0')}
                </span>
                <h4>{g.exp.title_zh || g.exp.title_en}</h4>
                <span className="cat gray">{g.exp.category}</span>
              </div>
              <div className="tbl-scroll" style={{ border: '1px solid var(--line)', borderRadius: 5 }}>
                <table className="tbl">
                  <thead>
                    <tr>
                      <th style={{ width: '30%' }}>条件</th>
                      <th>数值（原文）</th>
                      <th style={{ width: 90 }}>出处</th>
                    </tr>
                  </thead>
                  <tbody>
                    {g.items.map((c, i) => (
                      <tr key={i} className="clickable" onClick={() => onOpenSource(c.quote)}>
                        <td className="cell-zh">{c.k}</td>
                        <td>
                          {isUnspec(c.v) ? (
                            <Unspec />
                          ) : (
                            <>
                              <Rich text={c.v} />
                              {c.missing?.length > 0 && (
                                <span className="badge err" style={{ marginLeft: 6 }} title={`原文引用中找不到：${c.missing.join(', ')}`}>
                                  数值不符
                                </span>
                              )}
                            </>
                          )}
                        </td>
                        <td>
                          <span className="src-cell">
                            <SourceChip quote={c.quote} onClick={onOpenSource} />
                            <AddBtn
                              payload={tablePayload({
                                kind: 'condition',
                                title: c.k,
                                body: `${c.k}：${c.v}`,
                                source: c.quote,
                                meta: c.expTitle,
                              })}
                              onAdd={onAdd}
                            />
                          </span>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          ))}
        </div>
      </div>
    </>
  )
}
