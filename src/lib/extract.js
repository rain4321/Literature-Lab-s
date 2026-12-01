/* ============================================================
   extract.js — 实验方法抽取管线
   流程：章节识别 → 分段 → 模型抽取 → 逐条回查原文 → 数值核验 → 汇总
   设计原则：模型只负责「读懂并重组」，页码与原文由本地计算，
             凡是无法在 PDF 里逐字定位的引用，一律标记为未校验。
   ============================================================ */
import { buildIndex, locateQuote, missingNumbers, normText } from './locate.js'
import { callLLM, llmReady } from './llm.js'
import { cleanLabel } from './labels.js'

/* ---------------- 章节识别 ---------------- */

const KIND_RULES = [
  { kind: 'abstract', re: /^(a\s?b\s?s\s?t\s?r\s?a\s?c\s?t|abstract|摘\s*要)$/i },
  { kind: 'si', re: /(supplementary|supporting\s+information|supplemental)/i },
  { kind: 'references', re: /^(references?|bibliography|参考文献)$/i },
  { kind: 'intro', re: /^(1\.?\s*)?(introduction|前言|引言)$/i },
  {
    kind: 'methods',
    re: /(materials?\s+and\s+methods?|methods?\s+and\s+materials?|experimental\s+(section|procedures?|methods?|details?)|materials?|methods?|synthesis|sample\s+preparation|characterization|assay|measurements?|实验部分|材料与方法|实验方法|实验材料)/i,
  },
  { kind: 'results', re: /(results?|discussion|findings)/i },
  { kind: 'conclusion', re: /(conclusions?|outlook|结论)/i },
  { kind: 'ack', re: /(acknowledg|funding|author\s+contributions|conflicts?\s+of\s+interest|data\s+availability)/i },
]

const TOP_HEAD =
  /^(?:\d+(?:\.\d+)*\.?\s*)?(A\s?B\s?S\s?T\s?R\s?A\s?C\s?T|Abstract|Keywords?|Introduction|Materials? and Methods?|Methods? and Materials?|Experimental (?:Section|Procedures?|Methods?|Details?)|Methods?|Results?(?: and Discussion)?|Discussion|Conclusions?|Acknowledg(?:e)?ments?|References|Supplementary (?:Materials?|Information|Data)|Supporting Information|Author Contributions|Conflicts? of Interest|Funding|Data Availability|Notes)\s*$/i

function looksLikeHeading(text) {
  const t = text.trim()
  if (!t || t.length > 96) return false
  if (/[.;:,]$/.test(t) && !/^\d+(\.\d+)*\.?$/.test(t)) return false
  if (TOP_HEAD.test(t)) return true
  // 编号小节标题：2.1. Materials / 3.2 Uricase activity assay
  if (/^\d+(\.\d+)*\.?\s+[A-Z][A-Za-z0-9 ,&/\-()]{2,70}$/.test(t) && t.split(' ').length <= 10) return true
  // 常见无编号小标题
  if (
    /^(Materials?|Chemicals?|Reagents?|Apparatus|Instruments?|Sample Preparation|Solution Preparation|Synthesis of .{2,50}|Preparation of .{2,50}|Characterization|Measurements?|Methods?|Experimental Section|Statistical Analysis|Data Analysis|Stability (?:Assay|Test)|Enzyme Activity Assay|Activity Assay)\s*:?$/i.test(
      t
    )
  )
    return true
  return false
}

function classify(title, parentKind) {
  const stripped = title.replace(/^\d+(?:\.\d+)*\.?\s*/, '').trim()
  if (/^results?\s+and\s+discussion/i.test(stripped)) return 'results'
  for (const r of KIND_RULES) {
    if (r.kind === 'methods' && /results?|discussion/i.test(stripped)) continue
    if (r.re.test(stripped)) return r.kind
  }
  return parentKind || 'other'
}

export function detectSections(pages) {
  const sections = []
  let cur = { id: 's0', title: '（正文开头）', kind: 'other', paras: [], startPage: 1 }
  sections.push(cur)
  const lineParas = []
  for (const p of pages) {
    for (const t of p.paragraphs) lineParas.push({ text: t, page: p.page })
  }
  let parentKind = 'other'
  for (const para of lineParas) {
    if (looksLikeHeading(para.text)) {
      cur.endPage = para.page
      const title = para.text.replace(/\s+/g, ' ').trim()
      const isTop = !/^\d+\.\d+/.test(title)
      const kind = classify(title, isTop ? null : parentKind)
      if (isTop && kind !== 'other') parentKind = kind
      if (isTop && kind === 'other' && /^(references|bibliography)/i.test(title)) parentKind = 'references'
      cur = {
        id: `s${sections.length}`,
        title,
        kind,
        paras: [],
        startPage: para.page,
      }
      sections.push(cur)
      continue
    }
    cur.paras.push(para)
    cur.endPage = para.page
  }
  for (const s of sections) {
    if (!s.endPage) s.endPage = s.startPage
    s.chars = s.paras.reduce((a, p) => a + p.text.length, 0)
  }
  // 去掉空壳章节（标题后面没有内容又是重复标题）
  return sections.filter((s) => s.paras.length > 0 || sections.length === 1)
}

const METHOD_HINT =
  /(incubat|centrifug|dissolv|dilut|prepar|measur|assay|spectr|fluoresc|absorb|aliquot|pipett|stirr|sonicat|dialy|lyophil|purif|chromatograph|electrophor|titrat|mix(?:ed|ing)|add(?:ed|ing)|wash|dried|synthes|suspend|dispens|transfer|vortex|thermostat|equilibrat|determin)/i

function isMethodSection(s) {
  if (s.kind === 'methods') return true
  if (s.kind === 'si') return true
  const titleHit = /(method|material|experimental|synthesis|preparation|assay|characteri|protocol|procedure|measurement)/i.test(
    s.title
  )
  const hintCount = (s.paras.map((p) => p.text).join(' ').match(METHOD_HINT) || []).length
  return titleHit && hintCount > 2
}

export function selectMethodParagraphs(sections, pages) {
  const selected = []
  const used = new Set()
  for (const s of sections) {
    if (!isMethodSection(s)) continue
    for (const p of s.paras) {
      const key = `${p.page}|${p.text.slice(0, 60)}`
      if (used.has(key)) continue
      used.add(key)
      selected.push({ ...p, section: s.title, kind: s.kind })
    }
  }
  // 图注 / 表注里的实验条件
  for (const pg of pages) {
    for (const t of pg.paragraphs) {
      if (!/^(Figure|Fig\.|Table|Scheme)\s*\d/i.test(t)) continue
      if (!METHOD_HINT.test(t)) continue
      const key = `${pg.page}|${t.slice(0, 60)}`
      if (used.has(key)) continue
      used.add(key)
      selected.push({ text: t, page: pg.page, section: '图注/表注', kind: 'caption' })
    }
  }
  if (!selected.length) {
    // 兜底：按方法动词密度挑选
    const all = []
    for (const pg of pages)
      for (const t of pg.paragraphs) {
        const hits = (t.match(new RegExp(METHOD_HINT.source, 'gi')) || []).length
        if (hits >= 2) all.push({ text: t, page: pg.page, section: '正文段落', kind: 'other', hits })
      }
    all.sort((a, b) => b.hits - a.hits)
    selected.push(...all.slice(0, 30))
  }
  return selected
}

/** 把段落打包成 ≤maxChars 的片段，保留页码标记 */
export function buildSegments(paras, maxChars = 4600, maxSegments = 14) {
  const segs = []
  let buf = []
  let len = 0
  const flush = () => {
    if (!buf.length) return
    const text = buf.map((p) => `[[PAGE ${p.page}]] ${p.text}`).join('\n\n')
    segs.push({
      id: `seg${segs.length}`,
      text,
      pageFrom: buf[0].page,
      pageTo: buf[buf.length - 1].page,
      paras: buf,
      section: buf[0].section,
    })
    buf = []
    len = 0
  }
  for (const p of paras) {
    if (len + p.text.length > maxChars && buf.length) flush()
    buf.push(p)
    len += p.text.length + 14
  }
  flush()
  return segs.slice(0, maxSegments)
}

/* ---------------- 提示词 ---------------- */

const SYSTEM_PROMPT = `你是科研文献实验方法抽取引擎，服务对象是要照着论文复现实验的研究人员。

绝对规则（违反任何一条即为失败）：
1. 唯一信息来源是用户给出的论文片段。片段中没有写出的信息，值一律写「论文未说明」，禁止猜测、推断、换算或用常识补全。
2. quotes[].text 必须是从片段中逐字复制的连续原文，不得改写、缩写、拼接、纠正拼写或替换字符；每条 20–600 字符，尽量是完整句子。
3. 原文写 "room temperature" 就保留 "room temperature"，绝不能换算成温度数值；原文只写 "centrifuged"，就不得补出转速和时间。
4. 数值、单位、±、上下标、pH、比例、货号必须原样保留（含大小写）。
5. 不得添加片段中不存在的操作、试剂、仪器或步骤。
6. 中文翻译要准确、术语用科研通用译法；翻译只对应 quotes 里的原文。
7. 每条 quote 与每个 step 都要给一个 2–6 个字的中文小标题 label，只概括对应原文里实际出现的动作（如「搅拌、溶解」「离心」「收集、干燥」），不得写入原文没有的操作；归纳不出动作时写空字符串，不要硬编。
8. 只输出 JSON，不要 markdown 代码块，不要任何解释性文字。

如果片段只是引言、结果讨论或参考文献，没有可复现的实验操作，输出 {"experiments":[]}。`

const SCHEMA_HINT = `{
  "experiments": [
    {
      "title_en": "实验英文名称（取自原文标题或概括，≤120字符）",
      "title_zh": "中文名称",
      "category": "分类，如 样品制备/溶液配制/酶活性测定/荧光光谱分析/紫外吸收光谱/圆二色谱/动态光散射/红外光谱/流变学分析/稳定性测定/数据处理与统计分析/其他",
      "objective_zh": "这一步实验要做什么，一句话（≤60字）",
      "group": "如果原文区分实验组（如不同拥挤剂浓度、对照组），写组名，否则空字符串",
      "quotes": [{"text": "逐字原文", "source": "body|caption|table|si"}],
      "translations": ["与 quotes 一一对应的中文翻译"],
      "labels": ["与 quotes 一一对应的 2–6 字操作小标题，如 搅拌、溶解"],
      "steps": [
        {
          "label": "2–6 字操作小标题，如 离心、收集",
          "zh": "操作步骤，一句一步，按实际操作顺序；写明对象、动作、加入物质与用量",
          "quote_ref": 1,
          "params": [{"k": "温度", "v": "37 ℃"}],
          "note": "原文的注意事项或未说明项，没有则空字符串"
        }
      ],
      "materials": [
        {"name_en": "原文名称", "name_zh": "中文名", "abbr": "缩写", "full_name": "缩写全称", "conc": "浓度（原文）", "purity": "纯度（原文）", "vendor": "厂家（原文）", "catalog": "货号/型号（原文）", "amount": "本实验用量（原文）", "quote_ref": 1}
      ],
      "conditions": [
        {"k": "条件名，如 孵育温度/反应时间/pH/缓冲液/离子强度/离心条件/搅拌速度/检测波长", "v": "数值+单位（原文）", "quote_ref": 1}
      ],
      "instruments": [
        {"name_en": "仪器/检测方法英文名", "name_zh": "中文名", "model": "型号（原文，没有写论文未说明）", "params": "关键参数（原文）", "quote_ref": 1}
      ],
      "data_analysis": [
        {"zh": "数据处理或统计方法（原文写明的内容）", "quote_ref": 1}
      ],
      "gaps": ["原文在此实验中没有交代、但复现必需的关键参数，如：离心转速与时间"]
    }
  ]
}`

function buildUserPrompt(seg, paperTitle) {
  return `论文标题：${paperTitle || '（未识别）'}

以下是论文片段（[[PAGE n]] 是页码标记，不属于原文内容，不要引用它）：

<<<片段开始>>>
${seg.text}
<<<片段结束>>>

任务：抽取片段中所有可复现的实验方法，按实验/测定项目分组。
要求：
- quotes 只放真正写有实验操作的原文句子，不要把整段无关内容塞进来。
- steps 必须能按顺序执行，但不许添加原文没有的动作；原文一句话包含多个连续操作时可以拆成多步，每步都要能对应回 quotes。
- 每个 step / material / condition / instrument / data_analysis 都要用 quote_ref 指向它依据的 quote（从 1 开始）。
- 原文没写的字段，字符串写「论文未说明」，不要留空、不要编造。
- 数值必须与 quotes 中的原文完全一致。

输出 JSON 结构：
${SCHEMA_HINT}`
}

/* ---------------- JSON 解析 ---------------- */

export function parseJSONLoose(text) {
  if (!text) throw new Error('模型返回为空')
  let s = String(text).trim()
  s = s.replace(/^```(?:json)?\s*/i, '').replace(/```\s*$/i, '')
  const first = s.indexOf('{')
  const last = s.lastIndexOf('}')
  if (first >= 0 && last > first) s = s.slice(first, last + 1)
  try {
    return JSON.parse(s)
  } catch (_) {}
  // 常见修复：尾随逗号、未转义换行、中文引号
  let fixed = s
    .replace(/,\s*([}\]])/g, '$1')
    .replace(/[\u201c\u201d]/g, '"')
    .replace(/\n/g, '\\n')
    .replace(/\\n(?=\s*["\]}])/g, '\\n')
  try {
    return JSON.parse(fixed)
  } catch (_) {}
  const retry = s.replace(/,\s*([}\]])/g, '$1').replace(/\t/g, ' ')
  return JSON.parse(retry)
}

/* ---------------- 结果整形 ---------------- */

const UNSPEC = '论文未说明'

function str(v, fallback = UNSPEC) {
  if (v === null || v === undefined) return fallback
  const t = String(v).trim()
  if (!t || /^(n\/?a|none|null|unknown|not (reported|specified|stated|mentioned)|-|—)$/i.test(t)) return fallback
  return t
}

function isUnspec(v) {
  return !v || /未说明|未提及|not reported|not specified|n\/a/i.test(String(v))
}

function normalizeExperiment(raw, idx) {
  const rawQuotes = (Array.isArray(raw.quotes) ? raw.quotes : []).map((q) => {
    if (typeof q === 'string') return { text: q.trim(), source: 'body' }
    return { text: String(q?.text || '').trim(), source: str(q?.source, 'body'), label: cleanLabel(q?.label) }
  })
  const translations = Array.isArray(raw.translations) ? raw.translations : []
  const labels = Array.isArray(raw.labels) ? raw.labels : []
  // 翻译按原始顺序挂载，再过滤，保证 quote_ref 与原文索引不串位
  const refMap = new Map()
  const quotes = []
  rawQuotes.forEach((q, i) => {
    if (typeof translations[i] === 'string') q.translation = translations[i].trim()
    q.label = cleanLabel(labels[i]) || q.label || ''
    if (q.text.length > 12) {
      quotes.push(q)
      refMap.set(i + 1, q)
    } else {
      refMap.set(i + 1, null)
    }
  })
  const getQuote = (ref) => refMap.get(Number(ref)) || null

  const steps = (Array.isArray(raw.steps) ? raw.steps : [])
    .map((s) => {
      const zh = str(s?.zh, '')
      if (!zh) return null
      const q = getQuote(s?.quote_ref)
      const params = (Array.isArray(s?.params) ? s.params : [])
        .map((p) => ({
          k: str(p?.k, ''),
          v: str(p?.v, UNSPEC),
        }))
        .filter((p) => p.k)
      return { label: cleanLabel(s?.label), zh, quote: q, params, note: str(s?.note, '') === UNSPEC ? '' : str(s?.note, '') }
    })
    .filter(Boolean)

  const materials = (Array.isArray(raw.materials) ? raw.materials : [])
    .map((m) => {
      const nameEn = str(m?.name_en, '')
      const nameZh = str(m?.name_zh, '')
      if (!nameEn && !nameZh) return null
      return {
        name_en: nameEn || nameZh,
        name_zh: nameZh && nameZh !== UNSPEC ? nameZh : '',
        abbr: str(m?.abbr, ''),
        full_name: str(m?.full_name, ''),
        conc: str(m?.conc),
        purity: str(m?.purity),
        vendor: str(m?.vendor),
        catalog: str(m?.catalog),
        amount: str(m?.amount),
        quote: getQuote(m?.quote_ref),
      }
    })
    .filter(Boolean)

  const conditions = (Array.isArray(raw.conditions) ? raw.conditions : [])
    .map((c) => ({
      k: str(c?.k, ''),
      v: str(c?.v),
      quote: getQuote(c?.quote_ref),
    }))
    .filter((c) => c.k)

  const instruments = (Array.isArray(raw.instruments) ? raw.instruments : [])
    .map((i) => ({
      name_en: str(i?.name_en, ''),
      name_zh: str(i?.name_zh, ''),
      model: str(i?.model),
      params: str(i?.params),
      quote: getQuote(i?.quote_ref),
    }))
    .filter((i) => i.name_en || i.name_zh)

  const dataAnalysis = (Array.isArray(raw.data_analysis) ? raw.data_analysis : [])
    .map((d) => ({
      zh: typeof d === 'string' ? d : str(d?.zh, ''),
      quote: typeof d === 'string' ? null : getQuote(d?.quote_ref),
    }))
    .filter((d) => d.zh)

  quotes.forEach((q, i) => {
    if (!q.translation) q.translation = ''
  })

  return {
    id: `e${idx}`,
    title_en: str(raw.title_en, '未命名实验'),
    title_zh: str(raw.title_zh, ''),
    category: str(raw.category, '其他'),
    objective_zh: str(raw.objective_zh, ''),
    group: str(raw.group, ''),
    quotes,
    steps,
    materials,
    conditions,
    instruments,
    dataAnalysis,
    gaps: (Array.isArray(raw.gaps) ? raw.gaps : []).map((g) => str(g, '')).filter(Boolean),
    truncated: false,
  }
}

/* ---------------- 核验 ---------------- */

export function verifyExperiment(exp, index) {
  let okCount = 0
  exp.quotes.forEach((q, i) => {
    q.id = `${exp.id}-q${i}`
    const loc = locateQuote(index, q.text)
    q.status = loc.status
    q.page = loc.page
    q.pages = loc.pages
    q.rects = loc.rects
    q.matched = loc.matched || ''
    if (loc.status !== 'missing') okCount++
    q.numberIssue = []
  })

  const checkValue = (value, quote) => {
    if (!quote || isUnspec(value)) return []
    return missingNumbers(value, quote.matched || quote.text)
  }

  for (const st of exp.steps) {
    for (const p of st.params) {
      p.missing = checkValue(p.v, st.quote)
    }
  }
  for (const m of exp.materials) {
    m.issues = []
    for (const field of ['conc', 'purity', 'catalog', 'amount']) {
      const miss = checkValue(m[field], m.quote)
      if (miss.length) m.issues.push({ field, missing: miss })
    }
  }
  for (const c of exp.conditions) {
    c.missing = checkValue(c.v, c.quote)
  }
  for (const it of exp.instruments) {
    it.missing = checkValue(it.params, it.quote)
  }

  exp.verifiedCount = okCount
  exp.quoteCount = exp.quotes.length
  return exp
}

/* ---------------- 主流程 ---------------- */

const CATEGORY_HINTS = [
  ['样品制备', /sample|preparation|synthesis|样品制备|合成/i],
  ['溶液配制', /solution|buffer|reagent preparation|溶液配制|缓冲液/i],
  ['酶活性测定', /activity|assay|酶活|活性测定|kinetic/i],
  ['荧光光谱分析', /fluorescen|荧光/i],
  ['紫外吸收光谱分析', /uv[- ]?vis|absorbance|紫外/i],
  ['圆二色谱分析', /circular dichroism|\bCD\b|圆二色/i],
  ['动态光散射', /dynamic light scattering|\bDLS\b|动态光散射/i],
  ['傅里叶变换红外光谱', /ftir|infrared|红外/i],
  ['流变学分析', /rheolog|viscosity|流变/i],
  ['稳定性测定', /stabilit|稳定性/i],
  ['数据处理与统计分析', /statistic|data analysis|数据处理|统计/i],
]

export function guessCategory(exp) {
  const text = [exp.title_en, exp.title_zh, exp.category, exp.objective_zh, ...exp.quotes.map((q) => q.text)]
    .join(' ')
    .toLowerCase()
  for (const [name, re] of CATEGORY_HINTS) if (re.test(text)) return name
  return exp.category && exp.category !== UNSPEC ? exp.category : '其他'
}

function dedupeQuotes(exp) {
  const seen = new Map()
  for (const q of exp.quotes) {
    const key = normText(q.text).slice(0, 160)
    if (!seen.has(key)) seen.set(key, q)
  }
  const unique = [...seen.values()]
  exp.quotes = unique
  return exp
}

function collectAll(experiments) {
  const materials = []
  const conditions = []
  const instruments = []
  const dataAnalysis = []
  const seenM = new Set()
  for (const exp of experiments) {
    for (const m of exp.materials) {
      const key = normText(`${m.name_en}|${m.conc}|${m.vendor}`)
      if (seenM.has(key)) continue
      seenM.add(key)
      materials.push({ ...m, expId: exp.id, expTitle: exp.title_zh || exp.title_en })
    }
    for (const c of exp.conditions) conditions.push({ ...c, expId: exp.id, expTitle: exp.title_zh || exp.title_en })
    for (const i of exp.instruments) instruments.push({ ...i, expId: exp.id, expTitle: exp.title_zh || exp.title_en })
    for (const d of exp.dataAnalysis)
      dataAnalysis.push({ ...d, expId: exp.id, expTitle: exp.title_zh || exp.title_en })
  }
  return { materials, conditions, instruments, dataAnalysis }
}

const CHECK_KEYS = [
  ['温度', /温度|temp|°c|celsius/i],
  ['时间', /时间|time|incubat|孵育|\bmin\b|hour|\bh\b/i],
  ['pH', /\bph\b|酸碱/i],
  ['浓度', /浓度|concentration|mg\/ml|mm\b|%|μmol/i],
]

export function computeGaps(experiments) {
  const rows = []
  for (const exp of experiments) {
    const declared = new Set(exp.gaps.map((g) => normText(g)))
    for (const g of exp.gaps) {
      rows.push({
        item: g,
        expId: exp.id,
        expTitle: exp.title_zh || exp.title_en,
        status: '论文未说明',
        source: '模型判定',
      })
    }
    const condText = exp.conditions.map((c) => `${c.k} ${c.v}`).join(' ')
    const quoteText = exp.quotes.map((q) => q.text).join(' ')
    for (const [label, re] of CHECK_KEYS) {
      if (re.test(condText)) continue
      if (declared.has(normText(label))) continue
      // 只在原文确实谈到该条件、却没有落到结构化数值时才提示
      if (!new RegExp(re.source, 'i').test(quoteText)) continue
      rows.push({
        item: label,
        expId: exp.id,
        expTitle: exp.title_zh || exp.title_en,
        status: '原文提及但未给出可提取的数值',
        source: '自动检查',
      })
    }
  }
  return rows
}

export function computeStats(experiments) {
  let quotes = 0
  let exact = 0
  let partial = 0
  let missing = 0
  let numberIssues = 0
  let steps = 0
  for (const exp of experiments) {
    for (const q of exp.quotes) {
      quotes++
      if (q.status === 'exact') exact++
      else if (q.status === 'partial') partial++
      else missing++
    }
    steps += exp.steps.length
    for (const m of exp.materials) numberIssues += (m.issues || []).length
    for (const c of exp.conditions) numberIssues += (c.missing || []).length
    for (const s of exp.steps) for (const p of s.params) numberIssues += (p.missing || []).length
  }
  return {
    quotes,
    exact,
    partial,
    missing,
    verifiedRate: quotes ? Math.round(((exact + partial * 0.5) / quotes) * 100) : 0,
    numberIssues,
    experiments: experiments.length,
    steps,
  }
}

/** AI 抽取主流程 */
export async function runExtraction({ pages, pdfMeta, onStage, signal }) {
  const stage = (id, msg, extra) => onStage?.({ id, msg, ...extra })
  stage('sections', '识别章节结构')
  const sections = detectSections(pages)
  const selected = selectMethodParagraphs(sections, pages)
  if (!selected.length) throw new Error('没有在 PDF 中找到可识别的实验方法段落，请检查文件是否为扫描版或加密 PDF')

  stage('segments', `定位到 ${selected.length} 段实验相关内容`)
  const segments = buildSegments(selected)
  const index = buildIndex(pages)

  const all = []
  const fullText = pages.map((p) => p.text).join('\n')
  const siMentioned = /supporting information|supplementary (materials?|information|data|figures?|methods?|tables?)/i.test(fullText)
  const siIncluded = sections.some((s) => s.kind === 'si' && s.paras.length > 2)
  const warnings = []
  if (siMentioned && !siIncluded) {
    warnings.push(
      '论文提到了 Supporting Information / Supplementary，但这份 PDF 里没有对应的补充材料内容。相关实验细节可能缺失，建议把 SI 一起上传后再分析。'
    )
  }
  if (pages.some((p) => p.empty)) {
    warnings.push(`有 ${pages.filter((p) => p.empty).length} 页几乎没有可提取文字（可能是扫描页或纯图页），这些页上的实验信息不会被提取。`)
  }
  const failures = []
  let done = 0
  for (const seg of segments) {
    if (signal?.aborted) throw new DOMException('aborted', 'AbortError')
    stage('extract', `抽取第 ${done + 1}/${segments.length} 段（第 ${seg.pageFrom}–${seg.pageTo} 页）`, {
      progress: done / segments.length,
    })
    let parsed = null
    for (let attempt = 0; attempt < 2 && !parsed; attempt++) {
      try {
        const content = await callLLM({
          system: SYSTEM_PROMPT,
          user: buildUserPrompt(seg, pdfMeta?.title) + (attempt ? '\n\n注意：上次返回不是合法 JSON，这次只输出 JSON 对象本身。' : ''),
          temperature: 0.1,
          maxTokens: 4000,
          signal,
        })
        const json = parseJSONLoose(content)
        parsed = Array.isArray(json?.experiments) ? json.experiments : []
      } catch (e) {
        if (e?.name === 'AbortError') throw e
        // 配置/鉴权类问题重试无意义，直接抛出真实原因
        if (/API Key|api key|无效|余额|额度|未配置|401|403/i.test(e?.message || '')) throw e
        if (attempt === 1) {
          failures.push(e?.message || String(e))
          warnings.push(`第 ${seg.pageFrom}–${seg.pageTo} 页片段抽取失败：${e?.message || e}`)
        }
      }
    }
    if (parsed) {
      parsed.forEach((raw) => {
        const exp = normalizeExperiment(raw, all.length)
        if (!exp.quotes.length || !exp.steps.length) return
        all.push(verifyExperiment(exp, index))
      })
    }
    done++
  }

  if (!all.length) {
    throw new Error(
      failures[0] || '模型没有返回可用的实验内容。可以换用更强的模型，或改用「本地规则摘录」查看原文条款。'
    )
  }

  stage('verify', '回查原文与数值')
  for (const exp of all) {
    exp.category = guessCategory(exp)
    dedupeQuotes(exp)
    exp.steps.forEach((s, i) => (s.n = i + 1))
  }
  const experiments = all.filter((e) => e.steps.length)
  const agg = collectAll(experiments)
  const stats = computeStats(experiments)
  const gaps = computeGaps(experiments)

  return {
    mode: 'ai',
    experiments,
    ...agg,
    gaps,
    stats,
    sections: sections.map((s) => ({
      title: s.title,
      kind: s.kind,
      pages: `${s.startPage}${s.endPage !== s.startPage ? `–${s.endPage}` : ''}`,
      chars: s.chars,
      used: isMethodSection(s),
    })),
    segments: segments.map((s) => ({ pages: `${s.pageFrom}–${s.pageTo}`, chars: s.text.length, section: s.section })),
    warnings,
    index,
  }
}

export { llmReady }
