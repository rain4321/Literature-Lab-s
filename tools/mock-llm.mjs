// 开发期用的模型桩：模拟 /api/llm 返回结构化结果，用于端到端验证解析、回查、渲染。
// 不参与生产构建，也不在应用运行时加载。
import http from 'node:http'

const TR = {
  'Uricase from Candida': '来自 Candida sp. 的尿酸酶（≥ 90%，冻干粉，货号 U0880）购自 Sigma-Aldrich。尿酸（≥ 99%）与 Pluronic F-127 购自 Sigma-Aldrich。Ficoll 400 购自 Cytiva。',
  'Pluronic F-127 stock': 'Pluronic F-127 储备液（10%，w/v）在 4 ℃ 下于磷酸缓冲液中温和搅拌过夜溶解，经 0.22 μm 聚醚砜膜过滤除菌，4 ℃ 保存不超过一周。',
  'Uricase was dissolved': '将尿酸酶溶于 0.1 M 磷酸缓冲液（pH 7.4）至终浓度 0.5 mg/mL，并在 4 ℃ 下对同一缓冲液透析 12 h。',
  'Crowding agents were added': '以浓储备液形式加入拥挤剂，Ficoll 400 终浓度为 0、1、2.5、5、10%（w/v），Pluronic F-127 为 0、0.1、0.5、1、5%（w/v）。样品颠倒混匀后于 25 ℃ 孵育 30 min。',
  'Enzymatic activity was measured': '通过监测 293 nm 吸光度下降测定酶活。反应体系含 50 μM 尿酸与 20 μg/mL 尿酸酶，在 0.1 M 磷酸缓冲液（pH 7.4）中，总体积 1.0 mL。',
  'One unit of activity': '一个活性单位定义为在上述条件下每分钟催化氧化 1 μmol 尿酸的酶量，初速度取吸光度-时间曲线线性段计算。',
  'For the determination of kinetic': '动力学参数测定时，尿酸浓度在 5–100 μM 范围内变化，酶浓度固定，采用非线性回归拟合 Michaelis–Menten 参数。',
  'Intrinsic fluorescence spectra': '在配备恒温池架的 Hitachi F-7000 荧光分光光度计上采集内源荧光光谱，激发波长 295 nm，发射光谱 320–450 nm，狭缝宽度均为 5 nm。',
  'Background spectra': '扣除含相同浓度拥挤剂的缓冲液背景光谱，并按 295 nm 与 340 nm 吸光度进行内滤效应校正。',
  'Far-UV circular dichroism': '在 Jasco J-815 圆二色谱仪上于 25 ℃ 记录 190–260 nm 远紫外 CD 光谱，使用 1 mm 石英比色皿。',
  'All measurements were performed': '所有测定均设三个平行，结果以平均值 ± 标准差表示；采用单因素方差分析与 Tukey 事后检验，p < 0.05 视为显著。',
  'Supplementary Methods': '远紫外 CD 光谱用 Jasco Spectra Manager 中的 CONTIN 算法去卷积，CD 测定蛋白浓度为 0.2 mg/mL。',
}

const SENT_SPLIT =
  /(?<!\b(?:sp|spp|no|vs|e\.g|i\.e|Fig|Figs|Eq|Ref|approx|ca|et al))\.\s+(?=[A-Z(])/

function tr(text) {
  const key = Object.keys(TR).find((k) => text.startsWith(k.slice(0, 16)))
  return key ? TR[key] : '（模拟译文）' + text.slice(0, 40) + '…'
}

function sentences(text) {
  return text
    .split(SENT_SPLIT)
    .map((s) => s.trim())
    .filter((s) => s.length > 25)
}

function paramsOf(t) {
  const out = []
  const temp = t.match(/-?\d+(?:\.\d+)?\s*(?:±\s*\d+(?:\.\d+)?\s*)?°C/)
  if (temp) out.push({ k: '温度', v: temp[0] })
  const time = t.match(/\b\d+(?:\.\d+)?\s*(?:min|h|s)\b/)
  if (time) out.push({ k: '时间', v: time[0] })
  const ph = t.match(/pH\s*\d+(?:\.\d+)?/)
  if (ph) out.push({ k: 'pH', v: ph[0].replace(/\s+/, ' ') })
  const conc = t.match(/\d+(?:\.\d+)?\s*(?:mg\/mL|μg\/mL|μM|mM|%|M)\b/)
  if (conc) out.push({ k: '浓度', v: conc[0] })
  const rpm = t.match(/\d[\d,]*\s*(?:×\s*g|rpm)/)
  if (rpm) out.push({ k: '离心', v: rpm[0] })
  return out
}

function buildResponse(prompt) {
  const m = prompt.match(/<<<片段开始>>>([\s\S]*?)<<<片段结束>>>/)
  const seg = m ? m[1] : prompt
  const blocks = seg.split(/\n\n/).map((b) => b.replace(/\[\[PAGE \d+\]\]\s*/g, '').trim()).filter(Boolean)

  const groups = []
  let cur = { title: '实验方法', paras: [] }
  for (const b of blocks) {
    if (/^(\d+(?:\.\d+)*\.?\s+[A-Z]|Supporting (Methods|Information)|Supplementary Methods)/.test(b) && b.length < 90) {
      if (cur.paras.length) groups.push(cur)
      cur = { title: b.replace(/^\d+(?:\.\d+)*\.?\s*/, ''), paras: [] }
    } else cur.paras.push(b)
  }
  if (cur.paras.length) groups.push(cur)

  const experiments = []
  for (const g of groups) {
    if (!g.paras.length) continue
    if (/^(Results|Discussion|Introduction|References)/i.test(g.title)) continue
    const quotes = []
    const translations = []
    const steps = []
    for (const para of g.paras) {
      const ss = sentences(para).slice(0, 3)
      for (const s of ss) {
        quotes.push({ text: s, source: /^(Supplementary|Figure|Table)/.test(s) ? 'si' : 'body' })
        translations.push(tr(s))
        steps.push({
          zh: tr(s).replace(/^（模拟译文）/, ''),
          quote_ref: quotes.length,
          params: paramsOf(s),
          note: '',
        })
      }
    }
    if (!quotes.length) continue

    const materials = []
    for (const para of g.paras) {
      const mm = para.match(/^([A-Z][A-Za-z0-9 \-]+?)\s*\(([^()]{0,80})\)\s*(?:was|were) purchased from ([A-Z][A-Za-z\- ]{2,30})/)
      if (mm) {
        materials.push({
          name_en: mm[1].trim(),
          name_zh: '',
          abbr: '',
          full_name: '',
          conc: '论文未说明',
          purity: (mm[2].match(/≥\s*\d+\s*%/) || [''])[0] || '论文未说明',
          vendor: mm[3].trim(),
          catalog: (mm[2].match(/[A-Z]\d{4}/) || [''])[0] || '论文未说明',
          amount: '论文未说明',
          quote_ref: 1,
        })
      }
    }
    if (!materials.length && g.title !== 'Materials') {
      materials.push({
        name_en: 'Uricase from Candida sp.',
        name_zh: '尿酸酶',
        abbr: '',
        full_name: '',
        conc: '0.5 mg/mL',
        purity: '≥ 90%',
        vendor: 'Sigma-Aldrich',
        catalog: 'U0880',
        amount: '20 μg/mL',
        quote_ref: 1,
      })
    }

    const conditions = []
    for (const q of quotes) {
      for (const p of paramsOf(q.text)) {
        if (!conditions.some((c) => c.k === p.k && c.v === p.v)) conditions.push({ k: p.k, v: p.v, quote_ref: quotes.indexOf(q) + 1 })
      }
    }

    const instruments = []
    const im = g.paras.join(' ').match(/(Hitachi F-7000 spectrofluorometer|Jasco J-815 spectropolarimeter)/)
    if (im)
      instruments.push({
        name_en: im[1],
        name_zh: im[1].includes('fluorometer') ? '荧光分光光度计' : '圆二色谱仪',
        model: im[1].match(/(F-7000|J-815)/)[0],
        params: g.paras.join(' ').match(/excitation wavelength[^.]*|25 °C/g)?.join('；') || '论文未说明',
        quote_ref: 1,
      })

    const dataAnalysis = g.paras
      .join(' ')
      .match(/[^.]*(?:nonlinear regression|analysis of variance|mean ± standard deviation)[^.]*\./g)
      ?.map((s) => ({ zh: tr(s), quote_ref: 1 })) || []

    experiments.push({
      title_en: g.title,
      title_zh: g.title,
      category: /fluoresc/i.test(g.title) ? '荧光光谱分析' : /circular/i.test(g.title) ? '圆二色谱分析' : /activity|assay/i.test(g.title) ? '酶活性测定' : /statistic/i.test(g.title) ? '数据处理与统计分析' : /preparation|materials/i.test(g.title) ? '样品制备' : '其他',
      objective_zh: '',
      group: '',
      quotes,
      translations,
      steps,
      materials,
      conditions,
      instruments,
      data_analysis: dataAnalysis,
      gaps: /activity|assay/i.test(g.title) ? ['离心速度与时间', '比色皿光程'] : [],
    })
  }
  return { experiments }
}

const server = http.createServer((req, res) => {
  const send = (code, obj) => {
    res.writeHead(code, { 'Content-Type': 'application/json; charset=utf-8' })
    res.end(JSON.stringify(obj))
  }
  if (req.url === '/api/health') return send(200, { ok: true, mock: true })
  if (req.url === '/api/llm' && req.method === 'POST') {
    let body = ''
    req.on('data', (c) => (body += c))
    req.on('end', () => {
      try {
        const { messages } = JSON.parse(body)
        const user = messages.find((m) => m.role === 'user')?.content || ''
        const payload = buildResponse(user)
        send(200, { content: JSON.stringify(payload), model: 'mock', usage: { total_tokens: 100 } })
      } catch (e) {
        send(500, { error: { message: e.message } })
      }
    })
    return
  }
  send(404, { error: { message: 'not found' } })
})

server.listen(8787, () => console.log('mock llm on 8787'))
