export function uid(prefix = 'a') {
  return `${prefix}_${Date.now().toString(36)}${Math.random().toString(36).slice(2, 8)}`
}

export function formatBytes(n) {
  if (!n && n !== 0) return ''
  if (n < 1024) return `${n} B`
  if (n < 1024 * 1024) return `${(n / 1024).toFixed(0)} KB`
  if (n < 1024 * 1024 * 1024) return `${(n / 1024 / 1024).toFixed(1)} MB`
  return `${(n / 1024 / 1024 / 1024).toFixed(2)} GB`
}

export function formatDate(ts) {
  if (!ts) return ''
  const d = new Date(ts)
  const p = (x) => String(x).padStart(2, '0')
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())} ${p(d.getHours())}:${p(d.getMinutes())}`
}

export function formatDay(ts) {
  if (!ts) return ''
  const d = new Date(ts)
  const now = new Date()
  const p = (x) => String(x).padStart(2, '0')
  if (d.toDateString() === now.toDateString()) return `今天 ${p(d.getHours())}:${p(d.getMinutes())}`
  return `${p(d.getMonth() + 1)}-${p(d.getDate())}`
}

export async function copyText(text) {
  try {
    await navigator.clipboard.writeText(text)
    return true
  } catch (_) {
    const ta = document.createElement('textarea')
    ta.value = text
    ta.style.position = 'fixed'
    ta.style.opacity = '0'
    document.body.appendChild(ta)
    ta.select()
    let ok = false
    try {
      ok = document.execCommand('copy')
    } catch (_) {}
    document.body.removeChild(ta)
    return ok
  }
}

export function downloadBlob(blob, filename) {
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = filename
  document.body.appendChild(a)
  a.click()
  setTimeout(() => {
    URL.revokeObjectURL(url)
    a.remove()
  }, 400)
}

export function safeFileName(name, ext) {
  const base = String(name || 'literature-lab')
    .replace(/[\\/:*?"<>|]/g, '_')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 80)
  return `${base}.${ext}`
}

export function cls(...arr) {
  return arr.filter(Boolean).join(' ')
}

/** 把文本拆成 [普通, 数字, 普通...] 便于高亮参数 */
export function splitNumbers(text) {
  if (!text) return []
  const out = []
  const re = /(\d+(?:[.,]\d+)?(?:\s*(?:%|℃|°C|mg\/mL|μg\/mL|µg\/mL|mg|g|μg|µg|mL|μL|µL|L|mM|μM|µM|nM|M|min|h|s|nm|rpm|kDa|Da|U|IU)(?![a-zA-Z]))?)/g
  let last = 0
  let m
  while ((m = re.exec(text))) {
    if (m.index > last) out.push({ t: text.slice(last, m.index), num: false })
    out.push({ t: m[0], num: true })
    last = m.index + m[0].length
  }
  if (last < text.length) out.push({ t: text.slice(last), num: false })
  return out
}

export const UNSPEC = '论文未说明'
export const isUnspec = (v) => !v || /未说明|未提及|not reported|not specified|n\/a/i.test(String(v))
export const dash = (v) => (isUnspec(v) ? UNSPEC : v)

export function pct(a, b) {
  if (!b) return 0
  return Math.round((a / b) * 100)
}

export function groupBy(arr, keyFn) {
  const m = new Map()
  for (const x of arr) {
    const k = keyFn(x)
    if (!m.has(k)) m.set(k, [])
    m.get(k).push(x)
  }
  return m
}

// 判断一段文本是不是「文件名」而不是论文标题。
// PDF 元数据里的 Title 常被写作导出时的文件名（EndNote/Word/期刊系统都会这么干），
// 直接用会把文件名当成论文标题显示。
export function isFileNameLike(text, fileName = '') {
  const s = String(text || '').trim()
  if (!s) return false
  if (/\.(pdf|docx?|tex|indd|rtf|wps)$/i.test(s)) return true
  const base = String(fileName || '')
    .replace(/^.*[\\/]/, '')
    .replace(/\.[a-z0-9]{2,5}$/i, '')
    .trim()
  if (!base) return false
  const norm = (t) => t.toLowerCase().replace(/[\s_\-.,()[\]{}]+/g, '')
  return norm(s) === norm(base)
}

// 取一条分析记录的「论文标题」：只认论文本身，文件名一律视为未识别。
export function paperTitleOf(record) {
  const t = String(record?.meta?.title || '').trim()
  if (!t) return ''
  return isFileNameLike(t, record?.fileName) ? '' : t
}
