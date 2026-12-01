/* ============================================================
   local.js — 本地规则摘录（不调用模型）
   仅做「定位 + 逐字摘录 + 正则抓参数」，不翻译、不重组、不推断。
   用途：没有 API Key 时也能核对原文、导出条款清单。
   ============================================================ */
import { detectSections, selectMethodParagraphs, computeGaps, computeStats, guessCategory } from './extract.js'
import { buildIndex, locateQuote, extractParams, normText } from './locate.js'

const VENDORS = [
  'Sigma-Aldrich', 'Sigma Aldrich', 'Sigma', 'Aldrich', 'Merck', 'Millipore', 'Thermo Fisher',
  'Thermo Scientific', 'Thermo', 'Fisher Scientific', 'Fisher', 'Aladdin', 'Macklin', 'TCI',
  'Tokyo Chemical Industry', 'Alfa Aesar', 'Acros', 'Fluka', 'Bio-Rad', 'New England Biolabs',
  'NEB', 'Takara', 'Sangon', 'Beyotime', 'Solarbio', 'Sinopharm', 'Wako', 'Nacalai', 'Avanti',
  'Cytiva', 'GE Healthcare', 'Sartorius', 'Eppendorf', 'Malvern', 'Shimadzu', 'Agilent',
  'Hitachi', 'PerkinElmer', 'Horiba', 'Jasco', 'Anton Paar', 'TA Instruments', 'Beckman Coulter',
  'Olympus', 'Zeiss', 'Leica', 'Bruker', 'Rigaku', 'Metrohm', 'Mettler Toledo',
]

const INSTRUMENTS = [
  'spectrofluorometer', 'spectrofluorophotometer', 'fluorescence spectrophotometer', 'spectrophotometer',
  'fluorimeter', 'fluorometer', 'UV-Vis spectrophotometer', 'UV–Vis', 'CD spectrometer',
  'circular dichroism spectrometer', 'dynamic light scattering', 'zeta potential analyzer',
  'rheometer', 'FTIR spectrometer', 'HPLC', 'FPLC', 'centrifuge', 'ultracentrifuge',
  'thermostatic water bath', 'water bath', 'incubator', 'vortex mixer', 'magnetic stirrer',
  'pH meter', 'analytical balance', 'freeze dryer', 'lyophilizer', 'microplate reader',
  'transmission electron microscope', 'TEM', 'atomic force microscope', 'AFM',
]

function splitSentences(text) {
  return String(text)
    // 避免在 sp. / no. / e.g. / Fig. 等缩写后断句
    .split(/(?<!\b(?:sp|spp|no|nos|vs|e\.g|i\.e|Fig|Figs|Eq|Ref|approx|ca|cf|et al|al|resp|Inc|Ltd|Co))\.\s+(?=[A-Z(“"\[])/)
    .map((s) => s.trim())
    .filter((s) => s.length > 12)
}

function findVendor(sentence) {
  const low = sentence.toLowerCase()
  for (const v of VENDORS) {
    if (low.includes(v.toLowerCase())) return v
  }
  return ''
}

function parseParen(inner) {
  const parts = String(inner)
    .split(/[,;]/)
    .map((s) => s.trim())
    .filter(Boolean)
  let purity = ''
  let catalog = ''
  let conc = ''
  let vendor = ''
  for (const p of parts) {
    if (/^(≥|>|≥\s*)?\d{1,3}(\.\d+)?\s*%/.test(p) || /purity|puriss|analytical grade|AR\b|HPLC grade/i.test(p)) purity = purity || p
    else if (/^(cat\.?|no\.?|#|货号)/i.test(p) || /^[A-Z]{1,4}[-#]?\d{3,}/.test(p)) catalog = catalog || p
    else if (/\d\s*(mg|g|mL|μL|µL|mM|μM|µM|U)\b/i.test(p)) conc = conc || p
    else if (VENDORS.some((v) => p.toLowerCase().includes(v.toLowerCase()))) vendor = vendor || p
  }
  return { purity, catalog, conc, vendor }
}

function extractMaterials(paragraphs) {
  const out = []
  const seen = new Set()
  for (const para of paragraphs) {
    for (const sent of splitSentences(para.text)) {
      if (!/(purchased|obtained|bought|supplied|acquired|from\s+[A-Z])/i.test(sent)) continue
      // 模式 A：Name (…) was purchased from Vendor
      let m = sent.match(
        /^(.{2,90}?)\s*\(([^()]{0,140})\)\s*(?:was|were)\s+(?:purchased|obtained|bought|acquired|supplied)\s+(?:from|by)\s+([^,;.]{2,60})/i
      )
      let name = ''
      let paren = ''
      let vendor = ''
      if (m) {
        name = m[1]
        paren = m[2]
        vendor = m[3]
      } else {
        m = sent.match(
          /^(.{2,90}?)\s+(?:was|were)\s+(?:purchased|obtained|bought|acquired|supplied)\s+from\s+([^,;.]{2,60})/i
        )
        if (m) {
          name = m[1]
          vendor = m[2]
        }
      }
      if (!name) continue
      name = name.replace(/^(all|the|and|then|subsequently)\s+/i, '').trim()
      if (name.length < 2 || name.length > 90) continue
      // 排除把方法/参数当成试剂的情况
      if (
        /(parameter|regression|equation|value|data|spectrum|spectra|measurement|analysis|model|coefficient|activity|concentration|method)/i.test(
          name
        ) &&
        !/(acid|protein|enzyme|buffer|reagent|antibody|salt|polymer|serum|dye|standard)/i.test(name)
      )
        continue
      const parsed = parseParen(paren)
      const knownVendor = findVendor(vendor) || parsed.vendor
      const material = {
        name_en: name,
        name_zh: '',
        abbr: '',
        full_name: '',
        conc: parsed.conc || '论文未说明',
        purity: parsed.purity || '论文未说明',
        vendor: knownVendor || vendor.replace(/\s*\(.*$/, '').trim() || '论文未说明',
        catalog: parsed.catalog || '论文未说明',
        amount: '论文未说明',
        quoteText: sent,
        page: para.page,
        local: true,
      }
      const key = normText(`${material.name_en}|${material.vendor}`)
      if (seen.has(key)) continue
      seen.add(key)
      out.push(material)
    }
  }
  return out
}

export async function runLocalExtraction({ pages, pdfMeta, onStage }) {
  const stage = (id, msg, extra) => onStage?.({ id, msg, ...extra })
  stage('sections', '识别章节结构')
  const sections = detectSections(pages)
  const selected = selectMethodParagraphs(sections, pages)
  if (!selected.length) throw new Error('没有找到实验方法相关段落。如果这是扫描版 PDF，请先做 OCR。')

  const index = buildIndex(pages)
  stage('segments', `定位到 ${selected.length} 段实验相关内容`)

  // 按章节分组
  const groups = new Map()
  for (const p of selected) {
    const key = p.section || '实验内容'
    if (!groups.has(key)) groups.set(key, [])
    groups.get(key).push(p)
  }

  const experiments = []
  let idx = 0
  for (const [sectionTitle, paras] of groups) {
    const quotes = []
    const steps = []
    const conditions = []
    for (const para of paras) {
      for (const sent of splitSentences(para.text)) {
        const loc = locateQuote(index, sent)
        const q = {
          id: `e${idx}-q${quotes.length}`,
          text: sent,
          source: /^(Figure|Table|Scheme)/i.test(sent) ? 'caption' : 'body',
          translation: '',
          status: loc.status,
          page: loc.page,
          pages: loc.pages,
          rects: loc.rects,
          matched: loc.matched || '',
        }
        quotes.push(q)
        steps.push({
          n: steps.length + 1,
          zh: sent,
          raw: true,
          quote: q,
          params: extractParams(sent).map((p) => ({ ...p, v: p.v, missing: [] })),
          note: '',
        })
        for (const p of extractParams(sent)) {
          conditions.push({ k: p.k, v: p.v, quote: q, missing: [] })
        }
      }
    }
    if (!quotes.length) continue
    idx++
    const materials = extractMaterials(paras).map((m) => {
      const q = quotes.find((x) => x.text === m.quoteText) || null
      return { ...m, quote: q, issues: [] }
    })
    const instr = []
    for (const q of quotes) {
      for (const name of INSTRUMENTS) {
        const re = new RegExp(`\\b${name.replace(/[-/\\^$*+?.()|[\]{}]/g, '\\$&')}\\b`, 'i')
        if (re.test(q.text) && !instr.some((i) => i.name_en.toLowerCase() === name.toLowerCase())) {
          instr.push({ name_en: name, name_zh: '', model: '论文未说明', params: '论文未说明', quote: q, missing: [] })
        }
      }
    }
    const dataAnalysis = quotes
      .filter((q) => /(statistic|anova|t-test|standard deviation|±\s*s\.?d|origin|graphpad|excel|curve fit|nonlinear|one-way|triplicate)/i.test(q.text))
      .map((q) => ({ zh: q.text, quote: q, raw: true }))

    const exp = {
      id: `e${idx}`,
      title_en: sectionTitle,
      title_zh: '',
      category: '其他',
      objective_zh: '',
      group: '',
      quotes,
      steps,
      materials,
      conditions,
      instruments: instr,
      dataAnalysis,
      gaps: [],
      verifiedCount: quotes.filter((q) => q.status !== 'missing').length,
      quoteCount: quotes.length,
      local: true,
    }
    exp.category = guessCategory(exp)
    experiments.push(exp)
  }

  const all = []
  const seenM = new Set()
  for (const exp of experiments) {
    for (const m of exp.materials) {
      const key = normText(`${m.name_en}|${m.vendor}`)
      if (seenM.has(key)) continue
      seenM.add(key)
      all.push({ ...m, expId: exp.id, expTitle: exp.title_en })
    }
  }
  const conditions = experiments.flatMap((e) =>
    e.conditions.map((c) => ({ ...c, expId: e.id, expTitle: e.title_zh || e.title_en }))
  )
  const instruments = experiments.flatMap((e) =>
    e.instruments.map((i) => ({ ...i, expId: e.id, expTitle: e.title_zh || e.title_en }))
  )
  const dataAnalysis = experiments.flatMap((e) =>
    e.dataAnalysis.map((d) => ({ ...d, expId: e.id, expTitle: e.title_zh || e.title_en }))
  )

  const warnings = ['本地规则模式：只做逐字摘录与参数抓取，未翻译、未重组步骤。启用 AI 后可获得中文翻译与规范化流程。']
  const fullText = pages.map((p) => p.text).join('\n')
  const siMentioned = /supporting information|supplementary (materials?|information|data|figures?|methods?|tables?)/i.test(fullText)
  const siIncluded = sections.some((s) => s.kind === 'si' && s.paras.length > 2)
  if (siMentioned && !siIncluded) {
    warnings.push('论文提到了 Supporting Information，但这份 PDF 里没有对应的补充材料内容，相关细节可能缺失。')
  }
  if (pages.some((p) => p.empty)) {
    warnings.push(`有 ${pages.filter((p) => p.empty).length} 页几乎没有可提取文字（可能是扫描页），这些页不会被摘录。`)
  }

  return {
    mode: 'local',
    experiments,
    materials: all,
    conditions,
    instruments,
    dataAnalysis,
    gaps: computeGaps(experiments),
    stats: computeStats(experiments),
    sections: sections.map((s) => ({
      title: s.title,
      kind: s.kind,
      pages: `${s.startPage}${s.endPage !== s.startPage ? `–${s.endPage}` : ''}`,
      chars: s.chars,
      used: s.kind === 'methods' || s.kind === 'si',
    })),
    segments: [],
    warnings,
    index,
  }
}
