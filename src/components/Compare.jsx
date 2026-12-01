import React, { useMemo, useState } from 'react'
import { useApp } from './App.jsx'
import { Icon, Empty, CopyBtn } from './ui.jsx'
import { COMPARE_ROWS, buildProfile } from '../lib/compare.js'
import { SourceDrawer } from './SourceDrawer.jsx'
import { formatDay, paperTitleOf } from '../lib/util.js'

export function ComparePage() {
  const { analyses, navigate } = useApp()
  const [picked, setPicked] = useState([])
  const [drawer, setDrawer] = useState(null)

  const toggle = (id) => {
    setPicked((p) => (p.includes(id) ? p.filter((x) => x !== id) : p.length >= 5 ? p : [...p, id]))
  }

  const selected = picked.map((id) => analyses.find((a) => a.id === id)).filter(Boolean)
  const profiles = useMemo(() => selected.map((a) => ({ a, p: buildProfile(a) })), [picked, analyses])

  const tsv = useMemo(() => {
    if (!profiles.length) return ''
    const head = ['对比项', ...profiles.map(({ a }) => paperTitleOf(a) || '（未识别标题）')]
    const rows = COMPARE_ROWS.map((r) => [
      r.label,
      ...profiles.map(({ p }) => (p[r.key] ? p[r.key].v : '未提及')),
    ])
    return [head, ...rows].map((r) => r.map((c) => String(c).replace(/\t/g, ' ')).join('\t')).join('\n')
  }, [profiles])

  return (
    <div className="wrap">
      <div className="analysis-head">
        <div className="crumb">
          <a onClick={() => navigate('/')}>工作台</a>
          <Icon.chevron size={11} />
          <span>多篇对比</span>
        </div>
        <h1 className="paper-title" style={{ fontSize: 26 }}>
          多篇文献实验条件对比
        </h1>
        <div className="paper-meta">
          <span>选择 2–5 篇已分析的论文，按同一组维度对齐关键条件。所有单元格都能点回各自论文的原文页。</span>
        </div>
      </div>

      {analyses.length === 0 ? (
        <Empty icon="compare" title="还没有可对比的论文" desc="先回到工作台，上传并分析至少两篇论文" />
      ) : (
        <>
          <div className="panel">
            <div className="panel-head">
              <h3>选择论文</h3>
              <span className="tiny muted">已选 {picked.length} / 5</span>
              <div className="right">
                {picked.length > 0 && (
                  <button className="btn btn-sm btn-ghost" onClick={() => setPicked([])}>
                    清空
                  </button>
                )}
              </div>
            </div>
            <div className="panel-body">
              <div className="cmp-picker">
                {analyses.map((a) => {
                  const on = picked.includes(a.id)
                  const disabled = !on && picked.length >= 5
                  return (
                    <div
                      key={a.id}
                      className={`cmp-pick ${on ? 'on' : ''}`}
                      style={disabled ? { opacity: 0.45, cursor: 'not-allowed' } : undefined}
                      onClick={() => !disabled && toggle(a.id)}
                    >
                      <span className="cb">{on ? '✓' : ''}</span>
                      <div style={{ minWidth: 0 }}>
                        <div className="t">{paperTitleOf(a) || '（未识别标题）'}</div>
                        <div className="s">
                          {[a.meta?.year, a.meta?.journal, `${a.result?.stats?.experiments || 0} 项实验`, formatDay(a.createdAt)]
                            .filter(Boolean)
                            .join(' · ')}
                        </div>
                      </div>
                    </div>
                  )
                })}
              </div>
            </div>
          </div>

          {profiles.length < 2 ? (
            <div style={{ marginTop: 18 }}>
              <Empty icon="table" title="再选一篇就能生成对比表" desc="对比只对齐已提取的条目，不做跨文献推断" />
            </div>
          ) : (
            <>
              <div className="section-head">
                <h3>
                  对比表
                  <span className="count">{profiles.length}</span>
                </h3>
                <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
                  <CopyBtn text={tsv} label="复制为 TSV" />
                  <span className="tiny muted">空值 = 该论文未提取到对应条件</span>
                </div>
              </div>
              <div className="cmp-table-wrap">
                <table className="cmp-table">
                  <thead>
                    <tr>
                      <th>对比项</th>
                      {profiles.map(({ a }) => (
                        <th key={a.id}>
                          <div style={{ textTransform: 'none', letterSpacing: 0, fontSize: 12, color: 'var(--ink)', fontWeight: 600, lineHeight: 1.4 }}>
                            {paperTitleOf(a) || '（未识别标题）'}
                          </div>
                          <div style={{ textTransform: 'none', fontWeight: 400, letterSpacing: 0, color: 'var(--muted-2)', marginTop: 3 }}>
                            {[a.meta?.year, a.meta?.journal].filter(Boolean).join(' · ') || '—'}
                          </div>
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {COMPARE_ROWS.map((row) => (
                      <tr key={row.key}>
                        <td>{row.label}</td>
                        {profiles.map(({ a, p }) => {
                          const cell = p[row.key]
                          return (
                            <td key={a.id}>
                              {cell ? (
                                <>
                                  <div style={{ fontSize: 12.8, lineHeight: 1.6 }}>{cell.v}</div>
                                  {cell.sub && <div className="tiny muted" style={{ marginTop: 2 }}>{cell.sub}</div>}
                                  {cell.quote && (
                                    <div className="cmp-ref">
                                      <button
                                        className="src"
                                        onClick={() => setDrawer({ analysis: a, quote: cell.quote })}
                                      >
                                        <Icon.link size={10} />p.{cell.quote.page ?? '?'}
                                      </button>
                                    </div>
                                  )}
                                </>
                              ) : (
                                <span className="unspec">未提及</span>
                              )}
                            </td>
                          )
                        })}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <div className="note" style={{ marginTop: 14 }}>
                <Icon.warn size={14} />
                <span>
                  对比表只做「对齐」：把各篇论文里类型相同的条目放到同一行，不会替你把缺失项补成常见值。
                  若某篇论文写的是「室温」，这里就显示「室温」，不会换算成 25 ℃。
                </span>
              </div>
            </>
          )}
        </>
      )}

      {drawer && <SourceDrawer analysis={drawer.analysis} quote={drawer.quote} onClose={() => setDrawer(null)} />}
    </div>
  )
}
