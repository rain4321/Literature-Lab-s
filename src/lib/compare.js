/* ============================================================
   compare.js — 多篇论文的关键条件对齐
   只从已提取的结构化条目里取值，不做跨文献推断；
   找不到就显示「未提及」，并保留原条目出处。
   ============================================================ */

const ENZYMES = [
  'uricase', 'urate oxidase', 'glucose oxidase', 'dehydrogenase', 'lysozyme', 'catalase',
  'peroxidase', 'amylase', 'protease', 'lipase', 'esterase', 'alkaline phosphatase',
  'laccase', 'cellulase', 'xylanase', 'invertase', 'urease', 'chymotrypsin', 'trypsin',
  'bovine serum albumin', 'BSA', 'hemoglobin', 'myoglobin', 'insulin',
]

const CROWDERS = [
  'PEG', 'polyethylene glycol', 'Ficoll', 'dextran', 'Pluronic', 'Poloxamer', 'PVP',
  'polyvinylpyrrolidone', 'glycerol', 'sucrose', 'trehalose', 'glucose', 'ethylene glycol',
  'albumin', 'starch', 'methylcellulose', 'HPMC', 'collagen',
]

export const COMPARE_ROWS = [
  { key: 'system', label: '研究体系 / 酶' },
  { key: 'crowder', label: '添加剂 / 拥挤剂' },
  { key: 'conc', label: '关键浓度' },
  { key: 'temp', label: '温度' },
  { key: 'time', label: '时间' },
  { key: 'ph', label: 'pH' },
  { key: 'method', label: '检测方法 / 分类' },
  { key: 'instrument', label: '仪器' },
  { key: 'analysis', label: '数据分析' },
]

function findCond(conds, re) {
  for (const c of conds) {
    if (re.test(c.k || '')) return c
  }
  for (const c of conds) {
    if (re.test(c.v || '')) return c
  }
  return null
}

function scanText(texts, list) {
  for (const t of texts) {
    for (const kw of list) {
      const re = new RegExp(`(^|[^A-Za-z])${kw.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}([^A-Za-z]|$)`, 'i')
      if (re.test(t.text || '')) return { kw, quote: t.quote || null, text: t.text }
    }
  }
  return null
}

export function buildProfile(analysis) {
  const r = analysis.result || {}
  const conds = r.conditions || []
  const mats = r.materials || []
  const quotes = (r.experiments || []).flatMap((e) => e.quotes || [])

  const temp = findCond(conds, /温度|temp/i)
  const time = findCond(conds, /时间|time|孵育|incubat/i)
  const ph = findCond(conds, /^ph$|酸碱|ph 值/i)
  const conc = findCond(conds, /浓度|concentration|用量/i)

  const enzymeInQuote = scanText(quotes, ENZYMES)
  const enzymeInMat = mats.find((m) => ENZYMES.some((k) => new RegExp(`(^|[^A-Za-z])${k}([^A-Za-z]|$)`, 'i').test(m.name_en || '')))
  const system = enzymeInMat
    ? { v: enzymeInMat.name_en, quote: enzymeInMat.quote, sub: enzymeInMat.name_zh || '' }
    : enzymeInQuote
    ? { v: enzymeInQuote.kw, quote: enzymeInQuote.quote, sub: '' }
    : null

  const crowdInMat = mats.find((m) => CROWDERS.some((k) => new RegExp(`(^|[^A-Za-z])${k}`, 'i').test(m.name_en || '')))
  const crowdInQuote = scanText(quotes, CROWDERS)
  const crowder = crowdInMat
    ? { v: crowdInMat.name_en, quote: crowdInMat.quote, sub: [crowdInMat.conc, crowdInMat.vendor].filter(Boolean).join(' · ') }
    : crowdInQuote
    ? { v: crowdInQuote.kw, quote: crowdInQuote.quote, sub: '' }
    : null

  const cats = [...new Set((r.experiments || []).map((e) => e.category).filter(Boolean))]
  const instrNames = [...new Set((r.instruments || []).map((i) => i.name_en).filter(Boolean))]
  const methods = cats.filter((c) => /测定|光谱|色谱|散射|红外|流变|分析/i.test(c))

  const analysisText = (r.dataAnalysis || []).map((d) => d.zh).filter(Boolean)

  return {
    system: system || null,
    crowder: crowder || null,
    conc: conc ? { v: conc.v, quote: conc.quote, sub: conc.k } : null,
    temp: temp ? { v: temp.v, quote: temp.quote, sub: temp.k } : null,
    time: time ? { v: time.v, quote: time.quote, sub: time.k } : null,
    ph: ph ? { v: ph.v, quote: ph.quote, sub: ph.k } : null,
    method: methods.length ? { v: methods.join(' · '), quote: null, sub: '' } : cats.length ? { v: cats.join(' · '), quote: null } : null,
    instrument: instrNames.length ? { v: instrNames.slice(0, 3).join(' · '), quote: (r.instruments || [])[0]?.quote || null } : null,
    analysis: analysisText.length ? { v: analysisText[0].slice(0, 90), quote: (r.dataAnalysis || [])[0]?.quote || null } : null,
  }
}
