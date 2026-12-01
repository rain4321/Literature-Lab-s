import React, { useMemo, useState } from 'react'
import { Icon, Rich, SourceChip, Unspec, CopyBtn, AddBtn } from './ui.jsx'
import { isUnspec, UNSPEC, pct } from '../lib/util.js'
import { guessStepLabel, cleanLabel } from '../lib/labels.js'
import { quotePayload, stepPayload, setDragPayload } from '../lib/notepad.js'

function statusOf(exp) {
  const total = exp.quotes?.length || 0
  const ok = (exp.quotes || []).filter((q) => q.status !== 'missing').length
  return { total, ok, rate: pct(ok, total) }
}

/** 小标题只来自：模型给的 label → 对应 step 的 label → 本地动作归纳 */
function labelOfQuote(exp, q) {
  const own = cleanLabel(q?.label)
  if (own) return own
  const st = (exp.steps || []).find(
    (s) => s.quote && (s.quote.id === q.id || (s.quote.text && s.quote.text === q.text))
  )
  if (st) return cleanLabel(st.label) || guessStepLabel(st.zh || st.text)
  return guessStepLabel(q.translation || q.text)
}

function labelOfStep(s) {
  return cleanLabel(s?.label) || guessStepLabel(s?.zh || s?.text)
}

function DragGrip({ payload, onStartDrag, onEndDrag }) {
  if (!payload) return null
  return (
    <span
      className="drag-grip"
      draggable
      title="按住拖到右侧「编辑台」"
      onDragStart={(e) => {
        setDragPayload(e, payload)
        onStartDrag?.()
      }}
      onDragEnd={() => onEndDrag?.()}
    >
      <Icon.grip size={14} />
    </span>
  )
}

function AddMini({ payload, onAdd, title = '加入编辑台' }) {
  return <AddBtn payload={payload} onAdd={onAdd} title={title} />
}

function QuoteList({ exp, onOpenSource, onAdd, onStartDrag, onEndDrag }) {
  if (!exp.quotes?.length) return <div className="quote-block muted">没有可展示的原文片段。</div>
  return (
    <>
      {exp.quotes.map((q, i) => {
        const label = labelOfQuote(exp, q)
        const payload = quotePayload(exp, q, label)
        return (
          <div className="quote-block" key={q.id || i}>
            <div className="quote-bar">
              <DragGrip payload={payload} onStartDrag={onStartDrag} onEndDrag={onEndDrag} />
              <span className="quote-idx">{String(i + 1).padStart(2, '0')}</span>
              {label && <span className="step-label">{label}</span>}
              {q.status !== 'exact' && (
                <span className={`badge ${q.status === 'missing' ? 'err' : 'warn'}`}>
                  {q.status === 'missing' ? '未定位' : '部分匹配'}
                </span>
              )}
              <span className="tiny muted quote-kind">
                {q.source === 'caption' ? '图注' : q.source === 'table' ? '表格' : q.source === 'si' ? '补充材料' : '正文'}
              </span>
              <span className="quote-tools">
                <AddMini payload={payload} onAdd={onAdd} />
                <CopyBtn text={q.text} label="复制原文" />
                <SourceChip quote={q} onClick={onOpenSource} />
              </span>
            </div>
            <Rich text={q.text} className="quote-en" />
          </div>
        )
      })}
    </>
  )
}

function TranslationList({ exp, onOpenSource, onAdd, onStartDrag, onEndDrag }) {
  if (!exp.quotes?.length) return null
  const noTranslation = exp.quotes.every((q) => !q.translation)
  return (
    <>
      {noTranslation && (
        <div className="quote-block">
          <div className="note" style={{ marginBottom: 4 }}>
            <Icon.warn size={14} />
            <span>
              {exp.local
                ? '本地规则模式不生成翻译。配置模型后可获得逐段中文翻译。'
                : '本次没有生成中文翻译，可点「重新分析」再试一次。'}
            </span>
          </div>
        </div>
      )}
      {exp.quotes.map((q, i) => {
        const label = labelOfQuote(exp, q)
        const payload = quotePayload(exp, q, label)
        return (
          <div className="quote-block" key={q.id || i}>
            <div className="quote-bar">
              <DragGrip payload={payload} onStartDrag={onStartDrag} onEndDrag={onEndDrag} />
              <span className="quote-idx">{String(i + 1).padStart(2, '0')}</span>
              {label && <span className="step-label">{label}</span>}
              <span className="quote-tools">
                <AddMini payload={payload} onAdd={onAdd} />
                <CopyBtn text={q.translation || ''} label="复制译文" />
                <SourceChip quote={q} onClick={onOpenSource} />
              </span>
            </div>
            {q.translation ? <Rich text={q.translation} className="quote-zh" /> : <div className="quote-empty">未翻译</div>}
            <div
              className="tiny muted"
              style={{ marginTop: 7, paddingTop: 7, borderTop: '1px dashed var(--line-2)', lineHeight: 1.55 }}
            >
              <span className="mono" style={{ color: 'var(--muted-2)' }}>
                EN
              </span>{' '}
              {q.text.length > 180 ? q.text.slice(0, 180) + '…' : q.text}
            </div>
          </div>
        )
      })}
    </>
  )
}

function ProtocolList({ exp, onOpenSource, onEditStep, editable, onAdd, onStartDrag, onEndDrag }) {
  if (!exp.steps?.length) {
    return (
      <div className="protocol">
        <div className="note">
          <Icon.warn size={14} />
          <span>
            {exp.local
              ? '本地规则模式不做步骤重组，请在「原文」标签里逐条核对。'
              : '这条实验没有生成可执行的整理步骤，可能原文描述过于笼统。'}
          </span>
        </div>
      </div>
    )
  }
  return (
    <div className="protocol">
      {exp.local && (
        <div className="note" style={{ marginBottom: 16 }}>
          <Icon.warn size={14} />
          <span>以下为原文条款的原始顺序，未翻译、未重组（本地规则模式）。</span>
        </div>
      )}
      {exp.steps.map((s, i) => {
        const label = labelOfStep(s)
        const payload = stepPayload(exp, s, label)
        return (
          <div className="step" key={i}>
            <div className="step-n">{i + 1}</div>
            <div className="step-body">
              <div className="step-head">
                {label && <span className="step-label">{label}</span>}
                <span className="step-head-tools">
                  <AddMini payload={payload} onAdd={onAdd} />
                  <DragGrip payload={payload} onStartDrag={onStartDrag} onEndDrag={onEndDrag} />
                </span>
              </div>
              <div
                className="step-text"
                contentEditable={editable}
                suppressContentEditableWarning
                onBlur={(e) => {
                  const t = e.currentTarget.innerText.trim()
                  if (editable && t && t !== (s.zh || s.text)) onEditStep?.(exp.id, i, t)
                }}
              >
                {s.zh || s.text}
                {s.edited && (
                  <span className="inline-tag" style={{ marginLeft: 8, verticalAlign: 1 }}>
                    已人工修改
                  </span>
                )}
              </div>
              {(s.params || []).filter((p) => p.k).length > 0 && (
                <div className="step-params">
                  {s.params
                    .filter((p) => p.k)
                    .map((p, k) => (
                      <span className={`param ${isUnspec(p.v) ? 'na' : ''}`} key={k}>
                        <span className="pk">{p.k}</span>
                        <span className="pv">{isUnspec(p.v) ? '未说明' : p.v}</span>
                        {p.missing?.length > 0 && (
                          <span title={`这些数字在原文引用中找不到：${p.missing.join(', ')}`} style={{ color: 'var(--red)' }}>
                            ⚠
                          </span>
                        )}
                      </span>
                    ))}
                </div>
              )}
              <div className="step-foot">
                {s.quote ? <SourceChip quote={s.quote} onClick={onOpenSource} /> : <span className="tiny muted">未关联原文</span>}
                {s.note && <span className="step-note">{s.note}</span>}
                {s.quote?.status === 'missing' && <span className="step-flag">此步骤的原文引用未能在 PDF 中定位</span>}
                {s.params?.some((p) => p.missing?.length) && <span className="step-flag">数值与原文不一致，请核对</span>}
              </div>
            </div>
          </div>
        )
      })}
    </div>
  )
}

/** HTML 版流程图：只映射原文步骤，不增加节点 */
function FlowView({ exp, onOpenSource }) {
  if (!exp.steps?.length) return <div className="flow-wrap muted small">没有可绘制的步骤。</div>
  return (
    <div className="flow-wrap">
      <div style={{ display: 'flex', flexDirection: 'column', gap: 0, maxWidth: 620, margin: '0 auto' }}>
        {exp.steps.map((s, i) => {
          const params = (s.params || []).filter((p) => p.k && !isUnspec(p.v))
          return (
            <React.Fragment key={i}>
              {i > 0 && (
                <div style={{ display: 'grid', placeItems: 'center', height: 26 }}>
                  <svg width="14" height="26" viewBox="0 0 14 26" fill="none">
                    <path d="M7 0v19" stroke="var(--accent-line)" strokeWidth="1.5" />
                    <path d="m3.5 18 3.5 4.5L10.5 18" stroke="var(--accent)" strokeWidth="1.5" fill="none" strokeLinecap="round" strokeLinejoin="round" />
                  </svg>
                </div>
              )}
              <div
                onClick={() => s.quote && onOpenSource?.(s.quote)}
                style={{
                  border: '1px solid var(--line)',
                  borderLeft: `3px solid ${s.quote?.status === 'missing' ? 'var(--red)' : 'var(--accent)'}`,
                  borderRadius: 6,
                  background: '#fff',
                  padding: '11px 14px',
                  cursor: s.quote ? 'pointer' : 'default',
                  boxShadow: 'var(--shadow-sm)',
                }}
                className="flow-node"
              >
                <div style={{ display: 'flex', gap: 9, alignItems: 'baseline', flexWrap: 'wrap' }}>
                  <span className="mono tiny" style={{ color: 'var(--accent)', fontWeight: 700 }}>
                    第 {i + 1} 步
                  </span>
                  {labelOfStep(s) && <span className="step-label">{labelOfStep(s)}</span>}
                  <span style={{ fontSize: 13.2, lineHeight: 1.6, color: 'var(--ink)' }}>{s.zh || s.text}</span>
                </div>
                {params.length > 0 && (
                  <div className="step-params" style={{ marginTop: 6 }}>
                    {params.map((p, k) => (
                      <span className="param" key={k}>
                        <span className="pk">{p.k}</span>
                        <span className="pv">{p.v}</span>
                      </span>
                    ))}
                  </div>
                )}
                {s.quote && (
                  <div className="tiny mono" style={{ color: 'var(--blue)', marginTop: 5 }}>
                    p.{s.quote.page ?? '?'} · 点击查看原文
                  </div>
                )}
              </div>
            </React.Fragment>
          )
        })}
      </div>
    </div>
  )
}

export const ExperimentCard = React.memo(function ExperimentCard({
  exp,
  onOpenSource,
  onEditStep,
  editable,
  onAdd,
  onStartDrag,
  onEndDrag,
}) {
  const [tab, setTab] = useState('original')
  const [flow, setFlow] = useState(false)
  const st = statusOf(exp)
  const tabs = [
    { id: 'original', label: 'Original Text', sub: '论文原文', n: exp.quotes?.length || 0 },
    { id: 'zh', label: '中文翻译', n: exp.quotes?.filter((q) => q.translation).length || 0 },
    { id: 'protocol', label: '整理步骤', sub: 'Organized Protocol', n: exp.steps?.length || 0 },
  ]

  const copyAll = useMemo(() => {
    const lines = [`${exp.title_zh || exp.title_en}`, '']
    ;(exp.steps || []).forEach((s, i) => {
      const params = (s.params || []).filter((p) => p.k).map((p) => `${p.k}：${p.v}`)
      const label = labelOfStep(s)
      lines.push(
        `${i + 1}. ${label ? `【${label}】` : ''}${s.zh || s.text}${params.length ? `（${params.join('；')}）` : ''}${
          s.quote ? `  [p.${s.quote.page}]` : ''
        }`
      )
    })
    return lines.join('\n')
  }, [exp])

  return (
    <article className="exp-card">
      <div className="exp-head">
        <div className="exp-tags">
          <span className="cat">{exp.category || '实验'}</span>
          {exp.group && <span className="cat gray">{exp.group}</span>}
          <span className={`badge ${st.rate === 100 ? 'ok' : st.rate >= 60 ? 'warn' : 'err'}`}>
            引用 {st.ok}/{st.total}
          </span>
          {exp.objective_zh && !isUnspec(exp.objective_zh) && <span className="tiny muted">{exp.objective_zh}</span>}
        </div>
        <div className="exp-title">{exp.title_zh || exp.title_en}</div>
        {exp.title_en &&
          exp.title_zh &&
          exp.title_en.trim().toLowerCase() !== exp.title_zh.trim().toLowerCase() && (
            <div className="exp-title-zh">{exp.title_en}</div>
          )}
      </div>
      <div className="exp-body">
        <div className="tabs">
          {tabs.map((t) => (
            <button key={t.id} className={`tab ${tab === t.id && !flow ? 'on' : ''}`} onClick={() => { setTab(t.id); setFlow(false) }}>
              {t.label}
              <span className="tab-n">{t.n}</span>
            </button>
          ))}
          <div style={{ marginLeft: 'auto', display: 'flex', alignItems: 'center', gap: 6, padding: '6px 0' }}>
            <CopyBtn text={copyAll} label="复制步骤" />
            <button
              className={`btn btn-sm ${flow ? 'btn-primary' : ''}`}
              style={{ height: 26, fontSize: 11.5 }}
              onClick={() => setFlow((f) => !f)}
              title="把步骤画成流程图"
            >
              <Icon.flow size={12} />
              流程图
            </button>
          </div>
        </div>

        {flow ? (
          <FlowView exp={exp} onOpenSource={onOpenSource} />
        ) : tab === 'original' ? (
          <QuoteList exp={exp} onOpenSource={onOpenSource} onAdd={onAdd} onStartDrag={onStartDrag} onEndDrag={onEndDrag} />
        ) : tab === 'zh' ? (
          <TranslationList exp={exp} onOpenSource={onOpenSource} onAdd={onAdd} onStartDrag={onStartDrag} onEndDrag={onEndDrag} />
        ) : (
          <ProtocolList
            exp={exp}
            onOpenSource={onOpenSource}
            onEditStep={onEditStep}
            editable={editable}
            onAdd={onAdd}
            onStartDrag={onStartDrag}
            onEndDrag={onEndDrag}
          />
        )}
      </div>
    </article>
  )
})
