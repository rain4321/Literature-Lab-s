import React from 'react'
import { splitNumbers, isUnspec, UNSPEC } from '../lib/util.js'

/* ---------------- 图标（线性、16px、stroke 1.6） ---------------- */
const I = ({ children, size = 16, ...rest }) => (
  <svg
    width={size}
    height={size}
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    strokeWidth="1.7"
    strokeLinecap="round"
    strokeLinejoin="round"
    {...rest}
  >
    {children}
  </svg>
)

export const Icon = {
  flask: (p) => (
    <I {...p}>
      <path d="M9 3h6M10 3v6.5L5.6 19a2 2 0 0 0 1.8 3h9.2a2 2 0 0 0 1.8-3L14 9.5V3" />
      <path d="M7.6 16h8.8" />
    </I>
  ),
  upload: (p) => (
    <I {...p}>
      <path d="M12 15V4m0 0L8 8m4-4 4 4" />
      <path d="M4 16v2.5A1.5 1.5 0 0 0 5.5 20h13a1.5 1.5 0 0 0 1.5-1.5V16" />
    </I>
  ),
  file: (p) => (
    <I {...p}>
      <path d="M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8z" />
      <path d="M14 3v5h5" />
    </I>
  ),
  check: (p) => (
    <I {...p}>
      <path d="m4.5 12.5 5 5L19.5 7" />
    </I>
  ),
  shield: (p) => (
    <I {...p}>
      <path d="M12 3 5 6v6c0 4.2 3 7.7 7 9 4-1.3 7-4.8 7-9V6z" />
      <path d="m9 12 2 2 4-4" />
    </I>
  ),
  warn: (p) => (
    <I {...p}>
      <path d="M12 4 2.8 20h18.4z" />
      <path d="M12 10v4.5M12 17.4v.2" />
    </I>
  ),
  close: (p) => (
    <I {...p}>
      <path d="M6 6l12 12M18 6 6 18" />
    </I>
  ),
  chevron: (p) => (
    <I {...p}>
      <path d="m9 5 7 7-7 7" />
    </I>
  ),
  down: (p) => (
    <I {...p}>
      <path d="m5 9 7 7 7-7" />
    </I>
  ),
  copy: (p) => (
    <I {...p}>
      <rect x="8.5" y="8.5" width="11" height="11" rx="1.6" />
      <path d="M15.5 5.5v-1a1 1 0 0 0-1-1h-9a1 1 0 0 0-1 1v9a1 1 0 0 0 1 1h1" />
    </I>
  ),
  download: (p) => (
    <I {...p}>
      <path d="M12 4v11m0 0 4-4m-4 4-4-4" />
      <path d="M4 17v2a1 1 0 0 0 1 1h14a1 1 0 0 0 1-1v-2" />
    </I>
  ),
  refresh: (p) => (
    <I {...p}>
      <path d="M20 12a8 8 0 1 1-2.6-5.9" />
      <path d="M20 4v4.5h-4.6" />
    </I>
  ),
  trash: (p) => (
    <I {...p}>
      <path d="M4 7h16M9 7V5h6v2M6.5 7l.8 12a1.5 1.5 0 0 0 1.5 1.4h6.4a1.5 1.5 0 0 0 1.5-1.4L17.5 7" />
    </I>
  ),
  layers: (p) => (
    <I {...p}>
      <path d="m12 3 9 5-9 5-9-5z" />
      <path d="m3 13 9 5 9-5" />
    </I>
  ),
  beaker: (p) => (
    <I {...p}>
      <path d="M6 4h12v13a3 3 0 0 1-3 3H9a3 3 0 0 1-3-3z" />
      <path d="M6 11h12" />
    </I>
  ),
  thermo: (p) => (
    <I {...p}>
      <path d="M10 13V5a2 2 0 1 1 4 0v8a4 4 0 1 1-4 0z" />
      <path d="M12 9v6" />
    </I>
  ),
  clock: (p) => (
    <I {...p}>
      <circle cx="12" cy="12" r="8.5" />
      <path d="M12 7.5V12l3 1.8" />
    </I>
  ),
  link: (p) => (
    <I {...p}>
      <path d="M10 13.5a3.5 3.5 0 0 0 5 0l2.5-2.5a3.5 3.5 0 0 0-5-5L11 7.5" />
      <path d="M14 10.5a3.5 3.5 0 0 0-5 0L6.5 13a3.5 3.5 0 0 0 5 5l1.5-1.5" />
    </I>
  ),
  print: (p) => (
    <I {...p}>
      <path d="M7 9V4h10v5" />
      <path d="M7 17H5a1 1 0 0 1-1-1v-6a1 1 0 0 1 1-1h14a1 1 0 0 1 1 1v6a1 1 0 0 1-1 1h-2" />
      <path d="M7 14h10v6H7z" />
    </I>
  ),
  settings: (p) => (
    <I {...p}>
      <circle cx="12" cy="12" r="3" />
      <path d="M19.4 15a1.7 1.7 0 0 0 .3 1.9l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-2.9 1.2v.2a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-2.9-1.2l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1A1.7 1.7 0 0 0 3 15a2 2 0 0 1 0-4h.2A1.7 1.7 0 0 0 4.4 8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1A1.7 1.7 0 0 0 10 4.2V4a2 2 0 1 1 4 0v.2a1.7 1.7 0 0 0 2.9 1.2l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1A1.7 1.7 0 0 0 21 11a2 2 0 0 1 0 4z" />
    </I>
  ),
  sparkle: (p) => (
    <I {...p}>
      <path d="M12 3.5 13.8 9l5.5 1.8-5.5 1.8L12 18l-1.8-5.4L4.7 10.8 10.2 9z" />
    </I>
  ),
  compare: (p) => (
    <I {...p}>
      <path d="M4 6h7M4 12h7M4 18h7M17 6h3M17 12h3M17 18h3" />
    </I>
  ),
  book: (p) => (
    <I {...p}>
      <path d="M4 5.5A2.5 2.5 0 0 1 6.5 3H20v16H6.5A2.5 2.5 0 0 0 4 21.5z" />
      <path d="M4 19.5V5.5" />
    </I>
  ),
  table: (p) => (
    <I {...p}>
      <rect x="3.5" y="5" width="17" height="14" rx="1.5" />
      <path d="M3.5 10h17M9.5 10v9" />
    </I>
  ),
  flow: (p) => (
    <I {...p}>
      <rect x="4" y="3" width="9" height="6" rx="1.2" />
      <rect x="11" y="15" width="9" height="6" rx="1.2" />
      <path d="M8.5 9v3.5a2 2 0 0 0 2 2h.5M11 14.5 9 12.5M11 14.5 9 16.5" />
    </I>
  ),
  grip: (p) => (
    <I {...p}>
      <circle cx="9" cy="6" r="1.1" fill="currentColor" stroke="none" />
      <circle cx="15" cy="6" r="1.1" fill="currentColor" stroke="none" />
      <circle cx="9" cy="12" r="1.1" fill="currentColor" stroke="none" />
      <circle cx="15" cy="12" r="1.1" fill="currentColor" stroke="none" />
      <circle cx="9" cy="18" r="1.1" fill="currentColor" stroke="none" />
      <circle cx="15" cy="18" r="1.1" fill="currentColor" stroke="none" />
    </I>
  ),
  plus: (p) => (
    <I {...p}>
      <path d="M12 5v14M5 12h14" />
    </I>
  ),
  pen: (p) => (
    <I {...p}>
      <path d="m14.5 5.5 4 4L8 20H4v-4z" />
      <path d="m12.8 7.2 4 4" />
    </I>
  ),
  panel: (p) => (
    <I {...p}>
      <rect x="3.5" y="4.5" width="17" height="15" rx="2" />
      <path d="M14.5 4.5v15" />
    </I>
  ),
  arrowUp: (p) => (
    <I {...p}>
      <path d="M12 19V5M6 11l6-6 6 6" />
    </I>
  ),
  arrowDown: (p) => (
    <I {...p}>
      <path d="M12 5v14M6 13l6 6 6-6" />
    </I>
  ),
}

/* ---------------- 文本 ---------------- */

/** 高亮文本中的数值与单位 */
export function Rich({ text, className }) {
  if (!text) return null
  return (
    <span className={className}>
      {splitNumbers(text).map((seg, i) =>
        seg.num ? <mark key={i}>{seg.t}</mark> : <React.Fragment key={i}>{seg.t}</React.Fragment>
      )}
    </span>
  )
}

export function Unspec({ label = UNSPEC }) {
  return <span className="unspec">{label}</span>
}

export function Value({ v, mono = true }) {
  if (isUnspec(v)) return <Unspec />
  return <span className={mono ? 'v' : undefined}>{v}</span>
}

/* ---------------- 小部件 ---------------- */

export function Badge({ tone = 'gray', children }) {
  return <span className={`badge ${tone}`}>{children}</span>
}

export function SourceChip({ quote, onClick, label, prefix = 'p.' }) {
  if (!quote) return <span className="src src-static unverified">无出处</span>
  const unverified = quote.status === 'missing'
  const text = label || `${prefix}${quote.page ?? '?'}`
  return (
    <button
      type="button"
      className={`src ${unverified ? 'unverified' : ''}`}
      onClick={(e) => {
        e.stopPropagation()
        onClick?.(quote)
      }}
      title={unverified ? '这条引用没能在 PDF 原文中逐字找到，建议人工核对' : '查看原文与页码'}
    >
      <Icon.link size={10} />
      {text}
      {unverified ? ' ⚠' : ''}
    </button>
  )
}

export function Empty({ title, desc, icon = 'file' }) {
  const C = Icon[icon] || Icon.file
  return (
    <div className="empty">
      <C size={26} />
      <b>{title}</b>
      {desc && <span>{desc}</span>}
    </div>
  )
}

export function PanelTitle({ title, desc, right }) {
  return (
    <div className="panel-title-row">
      <h2>{title}</h2>
      {desc && <span className="desc">{desc}</span>}
      {right && <div className="right">{right}</div>}
    </div>
  )
}

export function CopyBtn({ text, label = '复制' }) {
  const [ok, setOk] = React.useState(false)
  return (
    <button
      type="button"
      className="copy-mini"
      onClick={async (e) => {
        e.stopPropagation()
        const { copyText } = await import('../lib/util.js')
        if (await copyText(text)) {
          setOk(true)
          setTimeout(() => setOk(false), 1500)
        }
      }}
    >
      {ok ? '已复制' : label}
    </button>
  )
}

/** 加入编辑台的「＋」小按钮，payload 由调用方按当前条目组装 */
export function AddBtn({ payload, onAdd, title = '加入编辑台' }) {
  return (
    <button
      type="button"
      className="add-mini"
      title={title}
      aria-label={title}
      onClick={(e) => {
        e.stopPropagation()
        onAdd?.(payload)
      }}
    >
      <Icon.plus size={12} />
    </button>
  )
}

export function ToastHost({ toasts }) {
  return (
    <div className="toast-wrap">
      {toasts.map((t) => (
        <div key={t.id} className={`toast ${t.type === 'error' ? 'err' : ''}`}>
          {t.type === 'error' ? <Icon.warn size={14} /> : <Icon.check size={14} />}
          <span>{t.msg}</span>
        </div>
      ))}
    </div>
  )
}
