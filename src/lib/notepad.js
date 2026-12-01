/* ============================================================
   notepad.js — 编辑台：拖拽载荷与条目整理
   条目只保存"页面上看到的内容 + 出处"，不改动任何抽取结果。
   ============================================================ */
import { guessStepLabel, cleanLabel } from './labels.js'

export const DRAG_MIME = 'application/x-litlab-item'

let seq = 0
function newId() {
  seq = (seq + 1) % 10000
  return `n${Date.now().toString(36)}${seq.toString(36)}`
}

export function pickQuote(q) {
  if (!q) return null
  return {
    text: q.text || '',
    translation: q.translation || '',
    page: q.page ?? null,
    pages: q.pages || (q.page ? [q.page] : []),
    rects: q.rects || [],
    status: q.status || '',
    matched: q.matched || '',
    source: q.source || 'body',
  }
}

export function quotePayload(exp, q, label) {
  return {
    kind: 'quote',
    title: label || '',
    body: q.translation || q.text || '',
    en: q.translation ? q.text || '' : '',
    source: pickQuote(q),
    meta: exp?.title_zh || exp?.title_en || '',
  }
}

export function stepPayload(exp, s, label) {
  const body = s.zh || s.text || ''
  return {
    kind: 'step',
    title: label || '',
    body,
    en: s.text && s.text !== body ? s.text : '',
    params: (s.params || []).filter((p) => p.k).map((p) => ({ k: p.k, v: p.v })),
    source: s.quote ? pickQuote(s.quote) : null,
    meta: exp?.title_zh || exp?.title_en || '',
  }
}

export function tablePayload({ kind, title, body, source, meta }) {
  return { kind, title: title || '', body: body || '', source: pickQuote(source), meta: meta || '' }
}

export function normalizePayload(p) {
  if (!p || typeof p !== 'object') return null
  const body = String(p.body || p.text || '').trim().slice(0, 6000)
  if (!body && !p.title) return null
  const title = cleanLabel(p.title) || guessStepLabel(body, 2)
  return {
    id: newId(),
    kind: p.kind || 'text',
    title,
    body,
    en: String(p.en || '').trim().slice(0, 4000),
    params: Array.isArray(p.params) ? p.params.filter((x) => x && x.k).slice(0, 12) : [],
    source: p.source && (p.source.page || p.source.text) ? p.source : null,
    meta: String(p.meta || '').slice(0, 120),
    addedAt: Date.now(),
  }
}

export function itemKey(item) {
  if (!item) return ''
  const page = item.source?.page ?? ''
  return `${page}|${String(item.body || '').replace(/\s+/g, '').slice(0, 60)}`
}

/** 空白条目：让用户可以完全自己写一条 */
export function blankItem() {
  return {
    id: newId(),
    kind: 'note',
    title: '',
    body: '',
    en: '',
    params: [],
    source: null,
    meta: '',
    addedAt: Date.now(),
  }
}

export function setDragPayload(e, payload) {
  try {
    const data = JSON.stringify(payload)
    e.dataTransfer.setData(DRAG_MIME, data)
    e.dataTransfer.setData('text/plain', payload.body || '')
    e.dataTransfer.effectAllowed = 'copy'
  } catch (_) {
    /* 某些浏览器限制自定义 MIME，退回纯文本 */
  }
}

export function hasDragPayload(e) {
  const types = e.dataTransfer?.types
  if (!types) return false
  return Array.from(types).includes(DRAG_MIME)
}

export function readDropPayload(e) {
  const dt = e.dataTransfer
  if (!dt) return null
  try {
    const raw = dt.getData(DRAG_MIME)
    if (raw) {
      const p = JSON.parse(raw)
      return normalizePayload(p)
    }
  } catch (_) {
    /* 继续尝试纯文本 */
  }
  try {
    const text = dt.getData('text/plain')
    if (text && text.trim()) return normalizePayload({ kind: 'text', body: text })
  } catch (_) {}
  return null
}

export function notepadText(items) {
  return (items || [])
    .map((it, i) => {
      const params = (it.params || []).map((p) => `${p.k}：${p.v}`).join('；')
      const src = it.source?.page ? `  [p.${it.source.page}]` : ''
      return `${i + 1}. ${it.title ? it.title + '　' : ''}${it.body}${params ? `（${params}）` : ''}${src}`
    })
    .join('\n\n')
}
