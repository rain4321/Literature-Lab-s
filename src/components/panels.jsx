import React, { useMemo, useState } from 'react'
import { Icon, Rich, SourceChip, Unspec, Empty, CopyBtn, AddBtn } from './ui.jsx'
import { isUnspec, UNSPEC, copyText } from '../lib/util.js'
import { tablePayload } from '../lib/notepad.js'

function specRows(rows) {
  return rows
    .filter(([, v]) => v && !isUnspec(v))
    .map(([k, v]) => `${k}：${v}`)
    .join('；')
}

function toTSV(headers, rows) {
  return [headers.join('\t'), ...rows.map((r) => r.map((c) => String(c ?? '').replace(/\t/g, ' ')).join('\t'))].join('\n')
}

/* ---------------- 实验材料与试剂 ---------------- */
export function MaterialsPanel({ materials, onOpenSource, onAdd }) {
  const [q, setQ] = useState('')
  const [onlyGap, setOnlyGap] = useState(false)

  const rows = useMemo(() => {
    return materials.filter((m) => {
      if (onlyGap && !['conc', 'purity', 'vendor', 'catalog', 'amount'].some((k) => isUnspec(m[k]))) return false
      if (!q.trim()) return true
      const t = q.toLowerCase()
      return [m.name_en, m.name_zh, m.abbr, m.full_name, m.vendor, m.catalog].join(' ').toLowerCase().includes(t)
    })
  }, [materials, q, onlyGap])

  const missingCount = materials.filter((m) => ['conc', 'purity', 'vendor', 'catalog'].some((k) => isUnspec(m[k]))).length

  return (
    <div className="panel">
      <div className="panel-head">
        <h3>实验材料与试剂</h3>
        <span className="tiny muted">
          共 {materials.length} 条 · {missingCount} 条有未说明字段
        </span>
        <div className="right">
          <input
            className="input"
            style={{ height: 28, width: 160, fontSize: 12 }}
            placeholder="搜索名称 / 厂家 / 货号"
            value={q}
            onChange={(e) => setQ(e.target.value)}
          />
          <button className={`btn btn-sm ${onlyGap ? 'btn-primary' : ''}`} onClick={() => setOnlyGap((v) => !v)}>
            只看缺失
          </button>
          <CopyBtn
            text={toTSV(
              ['名称(原文)', '中文名', '缩写', '全称', '浓度', '纯度', '厂家', '货号', '用量', '页码'],
              rows.map((m) => [m.name_en, m.name_zh, m.abbr, m.full_name, m.conc, m.purity, m.vendor, m.catalog, m.amount, m.quote?.page])
            )}
            label="复制表格"
          />
        </div>
      </div>
      {rows.length === 0 ? (
        <Empty icon="beaker" title="没有匹配的试剂条目" desc="换个关键词，或取消「只看缺失」" />
      ) : (
        <div className="tbl-scroll">
          <table className="tbl">
            <thead>
              <tr>
                <th style={{ minWidth: 190 }}>名称（原文）</th>
                <th style={{ minWidth: 100 }}>中文名</th>
                <th style={{ minWidth: 120 }}>缩写 / 全称</th>
                <th>浓度</th>
                <th>纯度</th>
                <th style={{ minWidth: 110 }}>厂家</th>
                <th>货号</th>
                <th>用量</th>
                <th>出处</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((m, i) => (
                <tr key={i} className="clickable" onClick={() => m.quote && onOpenSource(m.quote)}>
                  <td>
                    <div className="cell-name">{m.name_en}</div>
                    {m.expTitle && <div className="tiny muted" style={{ marginTop: 1 }}>{m.expTitle}</div>}
                  </td>
                  <td className="cell-zh">{m.name_zh || <Unspec label="" />}</td>
                  <td>
                    <div className="mono" style={{ fontSize: 12 }}>{m.abbr || ''}</div>
                    {m.full_name && <div className="tiny muted">{m.full_name}</div>}
                  </td>
                  <td>{isUnspec(m.conc) ? <Unspec /> : <span className="v">{m.conc}</span>}</td>
                  <td>{isUnspec(m.purity) ? <Unspec /> : m.purity}</td>
                  <td>{isUnspec(m.vendor) ? <Unspec /> : m.vendor}</td>
                  <td className="cell-mono">{isUnspec(m.catalog) ? <Unspec label="未说明" /> : m.catalog}</td>
                  <td>{isUnspec(m.amount) ? <Unspec /> : m.amount}</td>
                  <td>
                    <span className="src-cell">
                      <SourceChip quote={m.quote} onClick={onOpenSource} />
                      <AddBtn
                        payload={tablePayload({
                          kind: 'material',
                          title: m.name_zh || m.name_en,
                          body: specRows([
                            ['英文名', m.name_en],
                            ['中文名', m.name_zh],
                            ['缩写', m.abbr],
                            ['全称', m.full_name],
                            ['浓度', m.conc],
                            ['纯度', m.purity],
                            ['厂家', m.vendor],
                            ['货号', m.catalog],
                            ['用量', m.amount],
                          ]),
                          source: m.quote,
                          meta: m.expTitle,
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
      )}
    </div>
  )
}

/* ---------------- 仪器与检测方法 ---------------- */
export function InstrumentsPanel({ instruments, onOpenSource, onAdd }) {
  if (!instruments.length) return <Empty icon="thermo" title="没有提取到仪器信息" desc="原文可能把仪器写在别处，或未交代型号" />
  return (
    <div className="panel">
      <div className="panel-head">
        <h3>仪器与检测方法</h3>
        <span className="tiny muted">{instruments.length} 项</span>
        <div className="right">
          <CopyBtn
            text={toTSV(
              ['仪器/方法', '中文名', '型号', '关键参数', '页码'],
              instruments.map((i) => [i.name_en, i.name_zh, i.model, i.params, i.quote?.page])
            )}
            label="复制表格"
          />
        </div>
      </div>
      <div className="tbl-scroll">
        <table className="tbl">
          <thead>
            <tr>
              <th style={{ minWidth: 200 }}>仪器 / 检测方法（原文）</th>
              <th>中文名</th>
              <th>型号</th>
              <th style={{ minWidth: 160 }}>关键参数</th>
              <th>出处</th>
            </tr>
          </thead>
          <tbody>
            {instruments.map((it, i) => (
              <tr key={i} className="clickable" onClick={() => it.quote && onOpenSource(it.quote)}>
                <td>
                  <div className="cell-name">{it.name_en}</div>
                  {it.expTitle && <div className="tiny muted">{it.expTitle}</div>}
                </td>
                <td className="cell-zh">{it.name_zh || <Unspec label="" />}</td>
                <td className="cell-mono">{isUnspec(it.model) ? <Unspec label="未说明" /> : it.model}</td>
                <td>{isUnspec(it.params) ? <Unspec /> : <Rich text={it.params} />}</td>
                <td>
                  <span className="src-cell">
                    <SourceChip quote={it.quote} onClick={onOpenSource} />
                    <AddBtn
                      payload={tablePayload({
                        kind: 'instrument',
                        title: it.name_zh || it.name_en,
                        body: specRows([
                          ['英文名', it.name_en],
                          ['中文名', it.name_zh],
                          ['型号', it.model],
                          ['关键参数', it.params],
                        ]),
                        source: it.quote,
                        meta: it.expTitle,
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
  )
}

/* ---------------- 数据分析方法 ---------------- */
export function DataPanel({ dataAnalysis, onOpenSource, onAdd }) {
  if (!dataAnalysis.length)
    return <Empty icon="table" title="没有提取到数据分析方法" desc="原文可能只写了「数据以 mean ± SD 表示」这类简短说明" />
  return (
    <div className="panel">
      <div className="panel-head">
        <h3>数据分析方法</h3>
        <span className="tiny muted">{dataAnalysis.length} 条</span>
        <div className="right">
          <CopyBtn text={dataAnalysis.map((d, i) => `${i + 1}. ${d.raw ? d.zh : d.zh}`).join('\n')} label="复制全部" />
        </div>
      </div>
      <div className="panel-body">
        <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
          {dataAnalysis.map((d, i) => (
            <div key={i} style={{ display: 'flex', gap: 10, alignItems: 'flex-start' }}>
              <span className="mono tiny" style={{ color: 'var(--muted-2)', paddingTop: 3, width: 18, flex: 'none' }}>
                {String(i + 1).padStart(2, '0')}
              </span>
              <div style={{ flex: 1, minWidth: 0 }}>
                <div style={{ fontSize: 13.2, lineHeight: 1.75 }}>{d.zh}</div>
                <div style={{ marginTop: 4, display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                  <span className="tiny muted">{d.expTitle}</span>
                  {d.quote ? <SourceChip quote={d.quote} onClick={onOpenSource} /> : null}
                  <AddBtn
                    payload={tablePayload({
                      kind: 'data',
                      title: '数据处理',
                      body: d.zh,
                      source: d.quote,
                      meta: d.expTitle,
                    })}
                    onAdd={onAdd}
                  />
                </div>
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  )
}

/* ---------------- 补充信息 ---------------- */
export function ExtraPanel({ record, onOpenSource, onOcr, ocrState }) {
  const { result = {}, meta = {} } = record
  const gaps = result.gaps || []
  const unverified = (result.experiments || []).flatMap((e) =>
    (e.quotes || []).filter((q) => q.status === 'missing').map((q) => ({ ...q, exp: e.title_zh || e.title_en }))
  )
  const partial = (result.experiments || []).flatMap((e) =>
    (e.quotes || []).filter((q) => q.status === 'partial').map((q) => ({ ...q, exp: e.title_zh || e.title_en }))
  )

  return (
    <>
      {meta.scannedPages > 0 && (
        <div className="panel">
          <div className="panel-head">
            <h3>扫描页 OCR</h3>
            <span className="badge warn">{meta.scannedPages} 页无可提取文字</span>
          </div>
          <div className="panel-body">
            <p className="small muted" style={{ lineHeight: 1.75, marginBottom: 12 }}>
              这些页面可能是扫描件或图片，PDF 里没有文字层，因此引用无法回查。可以先做 OCR 识别（英文），再重新分析。
              首次使用需要下载识别模型（约 15 MB），耗时与页数成正比。
            </p>
            <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
              <button className="btn btn-sm" onClick={onOcr} disabled={ocrState.running}>
                <Icon.sparkle size={13} />
                {ocrState.running ? `识别中 ${Math.round(ocrState.progress * 100)}%` : '对扫描页做 OCR'}
              </button>
              {ocrState.msg && <span className="tiny muted">{ocrState.msg}</span>}
            </div>
          </div>
        </div>
      )}

      <div className="panel">
        <div className="panel-head">
          <h3>论文未说明的关键参数</h3>
          <span className="tiny muted">{gaps.length} 项</span>
        </div>
        {gaps.length === 0 ? (
          <div className="panel-body">
            <p className="small muted">没有发现明显缺失的关键参数。</p>
          </div>
        ) : (
          <div className="tbl-scroll">
            <table className="tbl">
              <thead>
                <tr>
                  <th style={{ minWidth: 170 }}>实验</th>
                  <th>参数</th>
                  <th>状态</th>
                  <th>判定依据</th>
                </tr>
              </thead>
              <tbody>
                {gaps.map((g, i) => (
                  <tr key={i}>
                    <td className="cell-zh">{g.expTitle}</td>
                    <td className="cell-name">{g.item}</td>
                    <td>
                      <span className="badge warn">{g.status}</span>
                    </td>
                    <td className="tiny muted">{g.source}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {(unverified.length > 0 || partial.length > 0) && (
        <div className="panel">
          <div className="panel-head">
            <h3>需要人工核对的引用</h3>
            <span className="badge err">{unverified.length} 条未定位</span>
            {partial.length > 0 && <span className="badge warn">{partial.length} 条部分匹配</span>}
          </div>
          <div className="gap-list">
            {[...unverified, ...partial].slice(0, 30).map((q, i) => (
              <div className="gap-row" key={i}>
                <span className={`badge ${q.status === 'missing' ? 'err' : 'warn'}`}>
                  {q.status === 'missing' ? '未定位' : '部分匹配'}
                </span>
                <div style={{ flex: 1, minWidth: 0 }}>
                  <div className="tiny muted" style={{ marginBottom: 3 }}>
                    {q.exp}
                  </div>
                  <div style={{ fontFamily: 'var(--serif)', fontSize: 12.8, lineHeight: 1.7 }}>
                    {q.text.length > 220 ? q.text.slice(0, 220) + '…' : q.text}
                  </div>
                </div>
                <SourceChip quote={q} onClick={onOpenSource} />
              </div>
            ))}
          </div>
        </div>
      )}

      <div className="panel">
        <div className="panel-head">
          <h3>章节结构与提取范围</h3>
          <span className="tiny muted">判断依据：标题 + 方法动词密度</span>
        </div>
        <div className="sectionmap">
          {(result.sections || []).map((s, i) => (
            <div className={`sectionmap-row ${s.used ? 'is-method' : ''}`} key={i}>
              <span className={`tag ${s.used ? 'hit' : ''}`}>{s.used ? '✓' : '—'}</span>
              <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{s.title}</span>
              <span className="tiny muted">{s.kind}</span>
              <span className="mono tiny muted" style={{ textAlign: 'right' }}>
                p.{s.pages}
              </span>
            </div>
          ))}
        </div>
      </div>

      {((result.warnings || []).length > 0 || (result.segments || []).length > 0) && (
        <div className="panel">
          <div className="panel-head">
            <h3>运行记录</h3>
          </div>
          <div className="panel-body">
            {result.mode === 'ai' && (
              <p className="tiny muted" style={{ marginBottom: 8 }}>
                共 {result.segments?.length || 0} 个片段送入模型：
                {(result.segments || []).map((s) => `p.${s.pages}(${s.chars}字)`).join('、')}
              </p>
            )}
            {(result.warnings || []).map((w, i) => (
              <div key={i} className="gap-row" style={{ padding: '7px 0', border: 'none' }}>
                <span className="badge warn">提示</span>
                <span className="small">{w}</span>
              </div>
            ))}
            {result.mode === 'local' && (
              <p className="small muted" style={{ lineHeight: 1.7 }}>
                本次使用本地规则模式：只做逐字摘录与正则抓取，未调用模型，因此没有中文翻译与步骤重组。
              </p>
            )}
          </div>
        </div>
      )}
    </>
  )
}
