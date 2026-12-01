/* ============================================================
   pdf.js — 本地 PDF 解析（不联网、不上传）
   输出：按栏/行/段重组后的文本 + 每个词在页面上的坐标，
   供后续「引用定位」和「原文高亮」使用。
   ============================================================ */
import * as pdfjsLib from 'pdfjs-dist'
import workerUrl from 'pdfjs-dist/build/pdf.worker.min.mjs?url'
import { isFileNameLike } from './util.js'

pdfjsLib.GlobalWorkerOptions.workerSrc = workerUrl

const docCache = new Map()

function joinLine(items) {
  let out = ''
  let prev = null
  for (const it of items) {
    const s = it.s
    if (!s) continue
    if (!prev) {
      out += s
      prev = it
      continue
    }
    const gap = it.x - (prev.x + prev.w)
    const size = Math.max(it.h || 10, prev.h || 10)
    const needSpace =
      gap > size * 0.16 &&
      !/\s$/.test(out) &&
      !/^\s/.test(s) &&
      !/^[.,;:)\]}%]$/.test(s)
    out += (needSpace ? ' ' : '') + s
    prev = it
  }
  return out.replace(/[ \t]+/g, ' ').trim()
}

function buildLines(items) {
  const sorted = [...items].sort((a, b) => a.y - b.y || a.x - b.x)
  const lines = []
  let cur = null
  for (const it of sorted) {
    const fs = it.fs || 10
    if (!cur || Math.abs(it.y - cur.y) > Math.max(3, fs * 0.6)) {
      cur = { y: it.y, fs, items: [it] }
      lines.push(cur)
    } else {
      cur.items.push(it)
      cur.fs = Math.max(cur.fs, fs)
    }
  }
  for (const ln of lines) {
    ln.items.sort((a, b) => a.x - b.x)
    ln.text = joinLine(ln.items)
    const boldChars = ln.items.reduce((a, i) => a + (i.bold ? i.s.length : 0), 0)
    const totalChars = ln.items.reduce((a, i) => a + i.s.length, 0) || 1
    ln.bold = boldChars / totalChars > 0.55
    ln.h = ln.fs * 1.16
  }
  return lines.filter((l) => l.text.length > 0)
}

const HEAD_LINE =
  /^(?:\d+(?:\.\d+)*\.?\s+)?(Abstract|Keywords?|Introduction|Materials?|Methods?|Experimental|Results?|Discussion|Conclusions?|References|Acknowledg\w*|Supporting|Supplementary|Table|Figure|Scheme)\b/i

function headingish(line) {
  const t = (line.text || '').trim()
  if (t.length > 96) return false
  if (/[.;]$/.test(t)) return false
  return HEAD_LINE.test(t) || /^\d+(?:\.\d+)+\.?\s+\S/.test(t)
}

/** 行 → 段落（字号变化、行距突变、行尾留白、编号标题） */
function groupParagraphs(lines, colWidth) {
  const paras = []
  let cur = null
  let prevDy = null
  const rightMost = lines.reduce((m, l) => {
    const last = l.items[l.items.length - 1]
    return Math.max(m, last ? last.x + last.w : 0)
  }, 0)

  for (let i = 0; i < lines.length; i++) {
    const ln = lines[i]
    const prev = lines[i - 1]
    let isNew = !cur
    if (!isNew) {
      const dy = ln.y - prev.y
      const gap = dy - prev.fs
      const prevLast = prev.items[prev.items.length - 1]
      const shortEnd = prevLast && prevLast.x + prevLast.w < rightMost - colWidth * 0.08 && prev.text.length > 26
      if (Math.abs(ln.fs - prev.fs) > 1.4) isNew = true
      else if (ln.bold !== prev.bold) isNew = true
      else if (prevDy && dy > prevDy * 1.28 && dy - prevDy > 1.4) isNew = true
      else if (gap > prev.fs * 0.62) isNew = true
      else if (shortEnd && /[.!?:。！？]$/.test(prev.text)) isNew = true
      else if (/^(\d+(\.\d+)*\.?\s|Table\s+\d|Figure\s+\d|Fig\.\s*\d|Scheme\s+\d)/i.test(ln.text) && ln.text.length < 110) isNew = true
      // 上一段只有一行、且看起来是小标题 → 不并入下一段
      else if (cur.lines.length === 1 && headingish(cur.lines[0])) isNew = true
      prevDy = isNew ? null : dy
    }
    if (isNew) {
      cur = { lines: [ln] }
      paras.push(cur)
      prevDy = null
    } else {
      cur.lines.push(ln)
      prevDy = ln.y - lines[i - 1].y
    }
  }
  return paras
}

/** 生成段落文本 + 精确的行起始偏移 */
function composeParagraph(lines) {
  let text = ''
  const starts = []
  for (let i = 0; i < lines.length; i++) {
    const ln = lines[i]
    if (i > 0) {
      const prev = lines[i - 1].text
      if (/-$/.test(prev) && /^[a-z]/.test(ln.text)) {
        text = text.slice(0, -1) // 去掉断词连字符
      } else if (!/-$/.test(prev)) {
        text += ' '
      }
    }
    starts.push(text.length)
    text += ln.text
  }
  return { text: text.replace(/\s+/g, ' ').trim(), starts }
}

function collectItems(textContent, viewport) {
  const styles = textContent.styles || {}
  const items = []
  for (const it of textContent.items) {
    if (typeof it.str !== 'string' || !it.str.trim().length) continue
    if (!it.transform) continue
    const tr = pdfjsLib.Util.transform(viewport.transform, it.transform)
    const fh = Math.hypot(tr[2], tr[3]) || 10
    if (fh < 1.2) continue
    const fam = styles[it.fontName]?.fontFamily || ''
    items.push({
      s: it.str,
      x: tr[4],
      y: tr[5] - fh * 0.86,
      w: Math.max(it.width || it.str.length * fh * 0.5, 1),
      h: fh * 1.16,
      fs: fh,
      bold: /bold|black|heavy|semibold|demi/i.test(fam),
    })
  }
  return items
}

async function pageToData(page) {
  const viewport = page.getViewport({ scale: 1 })
  const tc = await page.getTextContent()
  const items = collectItems(tc, viewport)
  const base = {
    page: page.pageNumber,
    text: '',
    paragraphs: [],
    spans: [],
    width: viewport.width,
    height: viewport.height,
    empty: true,
  }
  if (!items.length) return base

  const mid = viewport.width / 2
  const wide = items.filter((i) => i.w > viewport.width * 0.62)
  const crossing = items.filter((i) => i.x < mid - 4 && i.x + i.w > mid + 4).length
  const leftCount = items.filter((i) => i.x + i.w * 0.5 < mid).length
  const rightCount = items.length - leftCount
  const twoColumn =
    crossing / items.length < 0.06 &&
    leftCount > items.length * 0.18 &&
    rightCount > items.length * 0.18 &&
    wide.length < items.length * 0.35

  let groups
  if (twoColumn) {
    const isLeft = (i) => i.x + i.w / 2 < mid || i.w > viewport.width * 0.62
    groups = [buildLines(items.filter(isLeft)), buildLines(items.filter((i) => !isLeft(i)))]
  } else {
    groups = [buildLines(items)]
  }

  const paragraphs = []
  const blocks = []
  const spans = []
  let text = ''

  for (const lines of groups) {
    if (!lines.length) continue
    const paras = groupParagraphs(lines, twoColumn ? viewport.width / 2 : viewport.width)
    for (const para of paras) {
      const { text: pText, starts } = composeParagraph(para.lines)
      if (!pText) continue
      const first = para.lines[0]
      blocks.push({ text: pText, fs: first?.fs || 10, bold: Boolean(first?.bold), y: first?.y || 0 })
      const paraStart = text ? text.length + 2 : 0
      if (text) text += '\n\n'
      text += pText

      para.lines.forEach((ln, li) => {
        const lineStart = paraStart + starts[li]
        const lineText = ln.text
        let cursor = 0
        for (const it of ln.items) {
          const at = lineText.indexOf(it.s, cursor)
          const s = at >= 0 ? at : cursor
          const e = s + it.s.length
          if (s >= 0 && e > s) {
            spans.push({
              s: lineStart + s,
              e: lineStart + e,
              x: it.x,
              y: it.y,
              w: it.w,
              h: it.h,
            })
            cursor = e
          }
        }
      })
      paragraphs.push(pText)
    }
  }

  const visibleChars = text.replace(/\s/g, '').length
  return {
    ...base,
    text,
    paragraphs,
    blocks,
    spans,
    twoColumn,
    empty: visibleChars < 40,
  }
}

/** 解析 PDF 文件 */
export async function parsePdf(file, onProgress = () => {}) {
  const raw = new Uint8Array(await file.arrayBuffer())
  // pdf.js 会接管并 detach 传入的 buffer，先留一份副本给后续缓存/渲染用
  const keep = raw.slice()
  const loadingTask = pdfjsLib.getDocument({
    data: raw,
    isEvalSupported: false,
    useSystemFonts: true,
  })
  const doc = await loadingTask.promise
  const pages = []
  for (let i = 1; i <= doc.numPages; i++) {
    const page = await doc.getPage(i)
    const data = await pageToData(page)
    pages.push(data)
    onProgress(i, doc.numPages)
    page.cleanup()
  }
  let info = {}
  try {
    const md = await doc.getMetadata()
    info = md?.info || {}
  } catch (_) {}

  const bytes = keep
  return {
    pages,
    bytes,
    numPages: doc.numPages,
    pdfMeta: extractPaperMeta(pages, info, file?.name || ''),
    info,
  }
}

/** 从首页版面 + 元数据推断标题/作者/DOI/年份 */
export function extractPaperMeta(pages, info = {}, fileName = '') {
  const first = pages[0] || {}
  const head = pages.slice(0, 2).map((p) => p.text).join('\n')
  const blocks = (first.blocks || []).filter((b) => b.text && b.text.length > 1)
  const clean = (t) => String(t || '').replace(/\s+/g, ' ').trim()

  const BAD_START = /^(abstract|keywords?|doi|received|accepted|published|copyright|www\.|https?:|introduction|figure|table|scheme|supporting|supplementary)/i
  const isHeading = (t) =>
    /^(?:\d+(?:\.\d+)*\.?\s*)?(abstract|introduction|materials? and methods?|methods?|results?|discussion|conclusions?|references|acknowledg)/i.test(
      t.trim()
    ) && t.trim().length < 60

  // 标题通常是首页字号最大的短段落。
  // 注意：很多导出工具的 PDF 元数据 Title 直接等于文件名，这种值必须丢掉，
  // 否则用户看到的就是自己上传时的文件名，而不是论文本身的题目。
  let title = clean(info.Title)
  if (title && isFileNameLike(title, fileName)) title = ''
  if (!title || title.length < 12 || /untitled|microsoft word|^paper$|^document/i.test(title)) {
    title = ''
    const window = blocks.slice(0, 14)
    if (window.length) {
      const maxFs = Math.max(...window.map((b) => b.fs || 0))
      let start = window.findIndex(
        (b) => (b.fs || 0) >= maxFs - 0.6 && b.text.length > 14 && !BAD_START.test(b.text) && !/@/.test(b.text)
      )
      if (start < 0) start = 0
      const parts = []
      for (let i = start; i < window.length && i < start + 4; i++) {
        const b = window[i]
        if (i > start && (b.fs || 0) < maxFs - 0.8) break
        if (BAD_START.test(b.text)) break
        parts.push(b.text)
      }
      title = parts.join(' ').replace(/\s+/g, ' ').trim()
      if (isFileNameLike(title, fileName)) title = ''
    }
    if (!title || title.length < 10) {
      const cands = blocks
        .slice(0, 10)
        .map((b) => b.text)
        .filter(
          (l) =>
            l.length > 18 && l.length < 300 && !BAD_START.test(l) && !/@/.test(l) && !isFileNameLike(l, fileName)
        )
      title = cands[0] || (isFileNameLike(blocks[0]?.text, fileName) ? '' : blocks[0]?.text) || ''
    }
    if (title.length > 260) title = title.slice(0, 260) + '…'
  }

  const doiMatch = head.match(/\b10\.\d{4,9}\/[-._;()/:A-Za-z0-9]+/i)
  const doi = doiMatch ? doiMatch[0].replace(/[.,;]$/, '') : ''

  let year = ''
  const ym =
    head.match(/(?:©|\(c\)|copyright)\s*(19[89]\d|20[0-4]\d)/i) ||
    head.match(/\b(19[89]\d|20[0-4]\d)\b(?=[^\n]{0,50}(?:received|accepted|published|available online))/i) ||
    head.match(/\b(20[0-4]\d|19[89]\d)\b/)
  if (ym) year = ym[1]

  let authors = clean(info.Author)
  if (!authors || authors.length > 320 || /admin|user|microsoft/i.test(authors)) {
    authors = ''
    const idx = blocks.findIndex((b) => b.text.startsWith(title.slice(0, 26)))
    const cands = idx >= 0 ? blocks.slice(idx + 1, idx + 4) : blocks.slice(1, 4)
    for (const b of cands) {
      if (/@/.test(b.text) || (b.fs || 10) > 15) continue
      // 截掉同段里的机构名
      const cut = b.text
        .split(
          /\s+(?=(?:School|Department|Institute|College|Faculty|University|Laborator(?:y|ies)|Center|Centre|Key Lab|State Key)\b)/i
        )[0]
        .replace(/[\s,*†‡\d]+$/, '')
        .trim()
      if (cut.length < 6 || cut.length > 200) continue
      if (/^(abstract|keywords?|received|accepted|copyright|doi)/i.test(cut)) continue
      if (!/[A-Z][a-z]+/.test(cut)) continue
      if (/\b(using|study|effect|method|analysis|results)\b/i.test(cut)) continue
      authors = cut
      break
    }
  }

  let journal = ''
  const jm = head.match(
    /\b(Journal of [A-Z][A-Za-z\s&]{3,40}|Langmuir|Biomacromolecules|Biochemistry|Analytical Chemistry|Food Chemistry|International Journal of Biological Macromolecules|Colloids and Surfaces [A-Z]|Scientific Reports|PLoS ONE|ACS [A-Za-z ]{3,30})\b/
  )
  if (jm) journal = jm[0].trim()

  let abstract = ''
  const absIdx = head.search(/\bA\s?B\s?S\s?T\s?R\s?A\s?C\s?T\b|\bAbstract\b/i)
  if (absIdx >= 0) {
    let seg = head.slice(absIdx, absIdx + 2600)
    seg = seg.replace(/^.{0,40}(A\s?B\s?S\s?T\s?R\s?A\s?C\s?T|Abstract)[:\s]*/i, '')
    const stop = seg.search(/\b(Keywords?|Key words|1\.\s*Introduction|Introduction)\b/i)
    if (stop > 140) seg = seg.slice(0, stop)
    abstract = seg.replace(/\s+/g, ' ').trim().slice(0, 1800)
  }

  return {
    title: title || '',
    authors,
    journal,
    year,
    doi,
    abstract,
    pages: pages.length,
  }
}

/** 打开或复用 PDF 文档对象，用于渲染页面 */
export async function getPdfDocument(key, bytes) {
  if (docCache.has(key)) return docCache.get(key)
  const doc = await pdfjsLib.getDocument({ data: new Uint8Array(bytes), isEvalSupported: false }).promise
  docCache.set(key, doc)
  return doc
}

export async function renderPageToCanvas(doc, pageNum, canvas, scale = 1.5) {
  const page = await doc.getPage(pageNum)
  const viewport = page.getViewport({ scale })
  const dpr = Math.min(window.devicePixelRatio || 1, 2)
  canvas.width = Math.floor(viewport.width * dpr)
  canvas.height = Math.floor(viewport.height * dpr)
  canvas.style.width = `${Math.floor(viewport.width)}px`
  canvas.style.height = `${Math.floor(viewport.height)}px`
  const ctx = canvas.getContext('2d')
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
  ctx.fillStyle = '#fff'
  ctx.fillRect(0, 0, viewport.width, viewport.height)
  await page.render({ canvasContext: ctx, viewport }).promise
  return viewport
}

/** 扫描页 OCR（按需加载 tesseract，首次需下载识别模型） */
export async function ocrPage(bytes, pageNum, onProgress) {
  const { createWorker } = await import('tesseract.js')
  const doc = await pdfjsLib.getDocument({ data: new Uint8Array(bytes), isEvalSupported: false }).promise
  const page = await doc.getPage(pageNum)
  const viewport = page.getViewport({ scale: 2 })
  const canvas = document.createElement('canvas')
  canvas.width = viewport.width
  canvas.height = viewport.height
  await page.render({ canvasContext: canvas.getContext('2d'), viewport }).promise
  const worker = await createWorker('eng', 1, {
    logger: (m) => {
      if (m.status === 'recognizing text') onProgress?.(m.progress)
    },
  })
  const { data } = await worker.recognize(canvas)
  await worker.terminate()
  return (data.text || '').replace(/\n{3,}/g, '\n\n')
}
