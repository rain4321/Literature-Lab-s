/* ============================================================
   locate.js — 把 AI 给出的「原文引用」放回 PDF 真实位置
   这是全站可信度的地基：引用必须是 PDF 里逐字存在的字符串，
   页码、坐标、上下文全部由本地文本计算，不采信模型自报。
   ============================================================ */

const CHAR_MAP = {
  '\u2018': "'",
  '\u2019': "'",
  '\u201a': "'",
  '\u201b': "'",
  '\u201c': '"',
  '\u201d': '"',
  '\u201e': '"',
  '\u2013': '-',
  '\u2014': '-',
  '\u2015': '-',
  '\u2212': '-',
  '\u2010': '-',
  '\u2011': '-',
  '\u00ad': '',
  '\ufb01': 'fi',
  '\ufb02': 'fl',
  '\ufb00': 'ff',
  '\ufb03': 'ffi',
  '\ufb04': 'ffl',
  '\u00a0': ' ',
  '\u2009': ' ',
  '\u202f': ' ',
  '\u200b': '',
  '\u00b5': '\u03bc', // micro sign → greek mu
  '\u00d7': 'x',
}

function normChar(ch) {
  const mapped = CHAR_MAP[ch]
  if (mapped !== undefined) return mapped
  return ch.toLowerCase()
}

/** 逐字符归一化，保留「归一化位置 → 原始位置」的映射 */
export function normalizeWithMap(raw) {
  const out = []
  const map = []
  let lastSpace = false
  for (let i = 0; i < raw.length; i++) {
    const ch = raw[i]
    if (/\s/.test(ch)) {
      if (!lastSpace && out.length) {
        out.push(' ')
        map.push(i)
        lastSpace = true
      }
      continue
    }
    const n = normChar(ch)
    if (!n) continue
    for (let k = 0; k < n.length; k++) {
      out.push(n[k])
      map.push(i)
    }
    lastSpace = false
  }
  // 去掉尾随空格
  while (out.length && out[out.length - 1] === ' ') {
    out.pop()
    map.pop()
  }
  return { text: out.join(''), map }
}

export function normText(raw) {
  return normalizeWithMap(raw).text
}

/** 由 pages([{page,text,spans}]) 构建全文索引 */
export function buildIndex(pages) {
  let raw = ''
  const pageStart = []
  for (const p of pages) {
    pageStart.push(raw.length)
    raw += p.text
    raw += '\n'
  }
  const { text, map } = normalizeWithMap(raw)
  return { raw, norm: text, map, pageStart, pages }
}

function pageOfRaw(index, rawPos) {
  let p = 0
  for (let i = 0; i < index.pageStart.length; i++) {
    if (rawPos >= index.pageStart[i]) p = i
    else break
  }
  return p
}

/** 依据字符区间生成高亮矩形（合并同一行的相邻片段） */
function rectsForRawRange(index, from, to) {
  const rects = []
  let cursor = Math.max(0, from)
  const end = Math.min(to, index.raw.length)
  while (cursor < end) {
    const pIdx = pageOfRaw(index, cursor)
    const page = index.pages[pIdx]
    if (!page) break
    const pageFrom = index.pageStart[pIdx]
    const pageTo = pageFrom + page.text.length
    const localFrom = cursor - pageFrom
    const localTo = Math.min(end, pageTo) - pageFrom
    for (const sp of page.spans || []) {
      if (sp.e <= localFrom || sp.s >= localTo) continue
      const s = Math.max(sp.s, localFrom)
      const e = Math.min(sp.e, localTo)
      if (e <= s) continue
      const w = sp.w || 0
      const len = Math.max(1, sp.e - sp.s)
      rects.push({
        page: page.page,
        x: sp.x + (w * (s - sp.s)) / len,
        y: sp.y,
        w: Math.max(2, (w * (e - s)) / len),
        h: sp.h,
      })
    }
    cursor = pageTo + 1
  }
  // 合并同一行相邻矩形
  rects.sort((a, b) => a.page - b.page || a.y - b.y || a.x - b.x)
  const merged = []
  for (const r of rects) {
    const last = merged[merged.length - 1]
    if (
      last &&
      last.page === r.page &&
      Math.abs(last.y - r.y) < 3 &&
      r.x - (last.x + last.w) < 14 &&
      r.x >= last.x
    ) {
      last.w = Math.max(last.w, r.x + r.w - last.x)
    } else {
      merged.push({ ...r })
    }
  }
  return merged
}

/** 在页面集合中定位一段引用。返回页码基于 PDF 物理页码。 */
export function locateQuote(index, quoteRaw) {
  if (!index || !quoteRaw) return { status: 'missing', rects: [], pages: [] }
  const nq = normText(quoteRaw)
  if (nq.length < 8) {
    return { status: 'missing', rects: [], pages: [], reason: 'too-short' }
  }

  let at = index.norm.indexOf(nq)
  let matchedNorm = nq
  let status = 'exact'

  if (at < 0) {
    // 去掉首尾多余标点再试
    const trimmed = nq.replace(/^[^a-z0-9\u4e00-\u9fa5]+|[^a-z0-9\u4e00-\u9fa5]+$/g, '')
    if (trimmed.length > 10) {
      at = index.norm.indexOf(trimmed)
      if (at >= 0) {
        matchedNorm = trimmed
      }
    }
  }

  if (at < 0) {
    // 模糊匹配：取若干等距片段，统计命中比例
    const probeCount = 6
    const probeLen = Math.min(46, Math.max(18, Math.floor(nq.length / 7)))
    const hits = []
    for (let i = 0; i < probeCount; i++) {
      const start = Math.floor(((nq.length - probeLen) * i) / (probeCount - 1 || 1))
      const probe = nq.slice(start, start + probeLen).trim()
      if (probe.length < 12) continue
      const pos = index.norm.indexOf(probe)
      if (pos >= 0) hits.push({ start, probe, pos })
    }
    if (hits.length >= 2) {
      // 用命中最多的连续区间近似
      const first = hits[0]
      const last = hits[hits.length - 1]
      const approxLen = Math.min(
        nq.length,
        last.pos + last.probe.length - first.pos + 120
      )
      at = first.pos
      matchedNorm = index.norm.slice(at, at + Math.max(approxLen, first.probe.length))
      status = 'partial'
    } else {
      return { status: 'missing', rects: [], pages: [], reason: 'not-found' }
    }
  }

  const rawFrom = index.map[at]
  const rawTo = index.map[Math.min(index.map.length - 1, at + matchedNorm.length - 1)] + 1
  const rects = rectsForRawRange(index, rawFrom, rawTo)
  const pages = [...new Set(rects.map((r) => r.page))].sort((a, b) => a - b)
  return {
    status,
    rects,
    pages,
    page: pages[0] || null,
    rawFrom,
    rawTo,
    matched: index.raw.slice(rawFrom, rawTo),
  }
}

/* ---------------- 数值核验 ---------------- */

function cleanNum(s) {
  let t = String(s).replace(/(\d),(?=\d{3}\b)/g, '$1')
  const n = Number(t)
  if (!Number.isFinite(n)) return t
  return String(Number(n.toFixed(6)))
}

export function numbersIn(text) {
  if (!text) return []
  const t = String(text).replace(/(\d),(?=\d{3}\b)/g, '$1')
  const out = []
  const re = /\d+(?:\.\d+)?/g
  let m
  while ((m = re.exec(t))) out.push(m[0])
  return out
}

/**
 * 检查结构化数值里的数字是否都出现在它声明的原文引用中。
 * 返回缺失的数字列表 —— 有值就说明模型很可能改写了数值。
 */
export function missingNumbers(value, sourceText) {
  if (!value || !sourceText) return []
  if (typeof value !== 'string') value = String(value)
  if (/未说明|not (reported|specified|stated)|n\/a/i.test(value)) return []
  const src = new Set(numbersIn(sourceText).map(cleanNum))
  const missing = []
  for (const n of numbersIn(value)) {
    if (!src.has(cleanNum(n))) missing.push(n)
  }
  return [...new Set(missing)]
}

/** 提取引用中的「关键数值 + 单位」，用于条件芯片 */
export function extractParams(text) {
  if (!text) return []
  const out = []
  const push = (k, v) => {
    if (v && !out.some((x) => x.k === k && x.v === v)) out.push({ k, v: v.trim() })
  }
  const T = text
  const temp = T.match(/(-?\d+(?:\.\d+)?)\s*(?:±\s*\d+(?:\.\d+)?\s*)?(?:°|º)?\s*C\b/g)
  if (temp) push('温度', temp[0].replace(/\s+/g, ' '))
  const time = T.match(/\b\d+(?:\.\d+)?\s*(?:s|sec|min|h|hr|hours?|days?)\b/gi)
  if (time) push('时间', time.slice(0, 3).join(' / '))
  const rpm = T.match(/\d[\d,]*\s*(?:×\s*g|rpm|rcf)\b/gi)
  if (rpm) push('离心', rpm[0])
  const ph = T.match(/\bpH\s*[=:]?\s*\d+(?:\.\d+)?/gi)
  if (ph) push('pH', ph[0].replace(/\s+/g, ' '))
  const conc = T.match(
    /\d+(?:\.\d+)?\s*(?:mg\/mL|μg\/mL|µg\/mL|g\/L|mM|μM|µM|nM|M|%|w\/v|v\/v|mg|μg|µg|mL|μL|µL|L)(?![\w\u0370-\u03ff])/g
  )
  if (conc) push('浓度/用量', conc.slice(0, 2).join(' / '))
  const wl = T.match(/\b\d{3}\s*nm\b/g)
  if (wl) push('波长', wl[0])
  return out
}
