/* ============================================================
   exporters.js — 导出 DOCX / XLSX / PDF（打印）
   导出内容与页面一致：原文、翻译、整理步骤、出处、未说明项。
   ============================================================ */
import {
  Document,
  Packer,
  Paragraph,
  TextRun,
  Table,
  TableRow,
  TableCell,
  WidthType,
  AlignmentType,
  BorderStyle,
  HeadingLevel,
  PageBreak,
  ShadingType,
} from 'docx'
import ExcelJS from 'exceljs'
import { downloadBlob, safeFileName, isUnspec, UNSPEC } from './util.js'
import { cleanLabel, guessStepLabel } from './labels.js'

const stepLabelOf = (s) => cleanLabel(s?.label) || guessStepLabel(s?.zh || s?.text)

const SERIF = { ascii: 'Times New Roman', eastAsia: '宋体', hAnsi: 'Times New Roman', cs: 'Times New Roman' }
const SANS = { ascii: 'Arial', eastAsia: '黑体', hAnsi: 'Arial', cs: 'Arial' }
const MONO = { ascii: 'Consolas', eastAsia: '宋体', hAnsi: 'Consolas', cs: 'Consolas' }

const BORDER = { style: BorderStyle.SINGLE, size: 4, color: 'BFBFBF' }
const ALL_BORDERS = { top: BORDER, bottom: BORDER, left: BORDER, right: BORDER, insideHorizontal: BORDER, insideVertical: BORDER }

function P(text, opts = {}) {
  return new Paragraph({
    spacing: { before: opts.before ?? 0, after: opts.after ?? 60, line: opts.line ?? 300 },
    alignment: opts.align,
    indent: opts.indent,
    children: [
      new TextRun({
        text: text ?? '',
        font: opts.mono ? MONO : opts.font || SERIF,
        size: opts.size || 21,
        bold: opts.bold,
        italics: opts.italics,
        color: opts.color || '1A1A1A',
      }),
    ],
  })
}

function H(text, level = 1) {
  return new Paragraph({
    heading: level === 1 ? HeadingLevel.HEADING_1 : HeadingLevel.HEADING_2,
    spacing: { before: level === 1 ? 260 : 180, after: 90 },
    border: level === 1 ? { bottom: { style: BorderStyle.SINGLE, size: 6, color: 'D9D5C8', space: 4 } } : undefined,
    children: [
      new TextRun({
        text,
        font: SANS,
        size: level === 1 ? 26 : 23,
        bold: true,
        color: '14312C',
      }),
    ],
  })
}

function cell(text, opts = {}) {
  return new TableCell({
    width: opts.width ? { size: opts.width, type: WidthType.PERCENTAGE } : undefined,
    shading: opts.head ? { fill: 'F3F1E9', type: ShadingType.CLEAR, color: 'auto' } : undefined,
    margins: { top: 60, bottom: 60, left: 90, right: 90 },
    children: [
      new Paragraph({
        spacing: { after: 0, line: 260 },
        children: [
          new TextRun({
            text: text ?? '',
            font: opts.mono ? MONO : SERIF,
            size: opts.head ? 18 : 18,
            bold: opts.head || opts.bold,
            color: opts.color || '1A1A1A',
          }),
        ],
      }),
    ],
  })
}

function makeTable(headers, rows, widths) {
  return new Table({
    width: { size: 100, type: WidthType.PERCENTAGE },
    borders: ALL_BORDERS,
    rows: [
      new TableRow({
        tableHeader: true,
        children: headers.map((h, i) => cell(h, { head: true, width: widths?.[i] })),
      }),
      ...rows.map(
        (r) =>
          new TableRow({
            children: r.map((c, i) => cell(c === null || c === undefined || c === '' ? UNSPEC : c, { width: widths?.[i] })),
          })
      ),
    ],
  })
}

function quoteLine(q, i) {
  return [
    new Paragraph({
      spacing: { before: 60, after: 30 },
      children: [
        new TextRun({ text: `[${i + 1}] `, font: MONO, size: 16, color: '5B6B7A', bold: true }),
        new TextRun({ text: `p.${q.page ?? '?'} · ${q.source === 'caption' ? '图注' : q.source === 'table' ? '表格' : q.source === 'si' ? '补充材料' : '正文'}`, font: SANS, size: 15, color: '5B6B7A' }),
        new TextRun({ text: q.status === 'missing' ? '  ⚠ 未能在原文定位' : q.status === 'partial' ? '  · 部分匹配' : '', font: SANS, size: 15, color: q.status === 'missing' ? 'A8392C' : '9A5F0A' }),
      ],
    }),
    P(q.text, { size: 19, italics: false, color: '23292E' }),
    q.translation ? P(q.translation, { size: 19, color: '3B4A55' }) : null,
  ].filter(Boolean)
}

/* ---------------- DOCX ---------------- */

export async function exportDocx(record) {
  const { meta = {}, result = {} } = record
  const stats = result.stats || {}
  const children = []

  children.push(
    new Paragraph({
      spacing: { after: 40 },
      children: [new TextRun({ text: 'Literature Lab · 实验方法提取报告', font: SANS, size: 18, color: '0E6A5F', bold: true, characterSpacing: 40 })],
    }),
    new Paragraph({
      spacing: { after: 80, line: 340 },
      children: [new TextRun({ text: meta.title || '原文未识别标题', font: SERIF, size: 34, bold: true })],
    }),
    P([meta.authors, meta.journal, meta.year && `${meta.year}`, meta.doi && `DOI: ${meta.doi}`].filter(Boolean).join(' · ') || '—', {
      size: 18,
      color: '6A7480',
      after: 120,
    })
  )

  children.push(
    new Table({
      width: { size: 100, type: WidthType.PERCENTAGE },
      borders: ALL_BORDERS,
      rows: [
        new TableRow({
          children: [
            cell('提取方式', { head: true, width: 16 }),
            cell(result.mode === 'ai' ? 'AI 抽取（逐条回查原文）' : '本地规则摘录（未使用模型）', { width: 34 }),
            cell('引用核验', { head: true, width: 16 }),
            cell(`${stats.exact || 0} 条精确匹配 / ${stats.partial || 0} 条部分匹配 / ${stats.missing || 0} 条未定位（共 ${stats.quotes || 0} 条）`, { width: 34 }),
          ],
        }),
        new TableRow({
          children: [
            cell('实验数量', { head: true }),
            cell(`${stats.experiments || 0} 项 / ${stats.steps || 0} 步`),
            cell('生成时间', { head: true }),
            cell(new Date(record.createdAt || Date.now()).toLocaleString('zh-CN')),
          ],
        }),
      ],
    })
  )

  children.push(
    P('说明：本报告所有实验信息均来自所上传论文，页码为 PDF 物理页码。标注「论文未说明」的字段表示原文未提供，本工具未做任何推测或补全。整理后的实验步骤是对原文的重组，不改变原有含义，逐条附有原文出处。', {
      size: 17,
      color: '5B6672',
      before: 140,
      line: 280,
    })
  )

  children.push(H('一、论文基本信息'))
  const infoRows = [
    ['标题', meta.title || '原文未识别标题'],
    ['作者', meta.authors || UNSPEC],
    ['期刊/来源', meta.journal || UNSPEC],
    ['年份', meta.year || UNSPEC],
    ['DOI', meta.doi || UNSPEC],
    ['PDF 页数', meta.pages ? String(meta.pages) : UNSPEC],
    ['源文件', record.fileName || UNSPEC],
  ]
  children.push(makeTable(['项目', '内容'], infoRows, [18, 82]))
  if (meta.abstract) {
    children.push(H('摘要（原文）', 2))
    children.push(P(meta.abstract, { size: 18, color: '3B4A55' }))
  }

  children.push(H('二、实验材料与试剂'))
  if ((result.materials || []).length) {
    children.push(
      makeTable(
        ['名称（原文）', '中文名', '缩写/全称', '浓度', '纯度', '厂家', '货号/型号', '用量', '出处'],
        result.materials.map((m) => [
          m.name_en,
          m.name_zh || '',
          [m.abbr, m.full_name].filter(Boolean).join(' / ') || '',
          m.conc,
          m.purity,
          m.vendor,
          m.catalog,
          m.amount,
          m.quote ? `p.${m.quote.page ?? '?'}` : '',
        ]),
        [22, 12, 12, 10, 10, 12, 10, 6, 6]
      )
    )
  } else children.push(P('未提取到试剂/材料条目。', { color: '8A929B' }))

  children.push(H('三、实验条件汇总'))
  if ((result.conditions || []).length) {
    children.push(
      makeTable(
        ['实验', '条件', '数值（原文）', '出处'],
        result.conditions.map((c) => [c.expTitle || '', c.k, c.v, c.quote ? `p.${c.quote.page ?? '?'}` : '']),
        [30, 18, 40, 12]
      )
    )
  } else children.push(P('未提取到实验条件。', { color: '8A929B' }))

  children.push(new Paragraph({ children: [new PageBreak()] }))
  children.push(H('四、实验步骤（原文 / 翻译 / 整理）'))
  for (const exp of result.experiments || []) {
    children.push(
      new Paragraph({
        spacing: { before: 200, after: 40 },
        children: [
          new TextRun({ text: `${exp.category || '实验'} · `, font: SANS, size: 17, color: '0E6A5F', bold: true }),
          new TextRun({ text: exp.title_zh || exp.title_en, font: SANS, size: 22, bold: true }),
        ],
      })
    )
    if (exp.title_zh && exp.title_en) children.push(P(exp.title_en, { size: 18, color: '6A7480', after: 80 }))
    if (exp.objective_zh) children.push(P(`目的：${exp.objective_zh}`, { size: 18, color: '3B4A55' }))

    children.push(P('原文与中文翻译', { bold: true, size: 18, color: '14312C', before: 100 }))
    exp.quotes.forEach((q, i) => children.push(...quoteLine(q, i)))

    children.push(P('整理后的操作步骤', { bold: true, size: 18, color: '14312C', before: 120 }))
    if ((exp.steps || []).length) {
      exp.steps.forEach((s, i) => {
        const params = (s.params || []).filter((p) => p.k).map((p) => `${p.k}：${p.v}`)
        const label = stepLabelOf(s)
        children.push(
          new Paragraph({
            spacing: { before: 30, after: 20, line: 290 },
            indent: { left: 240, hanging: 240 },
            children: [
              new TextRun({ text: `${i + 1}. `, font: MONO, size: 19, bold: true, color: '0E6A5F' }),
              ...(label ? [new TextRun({ text: `【${label}】`, font: SANS, size: 17, bold: true, color: '0E6A5F' })] : []),
              new TextRun({ text: s.zh || s.text || '', font: SERIF, size: 19 }),
              ...(params.length
                ? [new TextRun({ text: ` ［${params.join('；')}］`, font: MONO, size: 16, color: '5B6672' })]
                : []),
              ...(s.quote ? [new TextRun({ text: `  → p.${s.quote.page ?? '?'}`, font: MONO, size: 15, color: '2C5D8A' })] : []),
            ],
          })
        )
        if (s.note) children.push(P(`注：${s.note}`, { size: 16, color: '9A5F0A', indent: { left: 360 } }))
      })
    } else {
      children.push(P('（本次未生成整理步骤）', { size: 18, color: '8A929B' }))
    }
  }

  children.push(H('五、仪器与检测方法'))
  if ((result.instruments || []).length) {
    children.push(
      makeTable(
        ['仪器/方法（原文）', '中文名', '型号', '关键参数', '出处'],
        result.instruments.map((i) => [i.name_en, i.name_zh || '', i.model, i.params, i.quote ? `p.${i.quote.page ?? '?'}` : '']),
        [30, 16, 18, 26, 10]
      )
    )
  } else children.push(P('未提取到仪器信息。', { color: '8A929B' }))

  children.push(H('六、数据分析方法'))
  if ((result.dataAnalysis || []).length) {
    result.dataAnalysis.forEach((d) => {
      children.push(
        new Paragraph({
          spacing: { before: 40, after: 20, line: 290 },
          children: [
            new TextRun({ text: '· ', font: SERIF, size: 19 }),
            new TextRun({ text: d.zh, font: SERIF, size: 19 }),
            ...(d.quote ? [new TextRun({ text: `  → p.${d.quote.page ?? '?'}`, font: MONO, size: 15, color: '2C5D8A' })] : []),
          ],
        })
      )
    })
  } else children.push(P('未提取到数据分析方法。', { color: '8A929B' }))

  children.push(H('七、论文未说明的关键参数'))
  if ((result.gaps || []).length) {
    children.push(
      makeTable(
        ['实验', '参数', '状态', '依据'],
        result.gaps.map((g) => [g.expTitle || '', g.item, g.status, g.source]),
        [30, 26, 24, 20]
      )
    )
  } else children.push(P('未发现明显缺失项。', { color: '8A929B' }))

  const notes = record.notepad?.items || []
  if (notes.length) {
    children.push(new Paragraph({ children: [new PageBreak()] }))
    children.push(H('八、我的实验笔记（编辑台）'))
    children.push(
      P('以下内容由使用者在页面上手动整理或改写，可能包含论文之外的补充与个人措辞，引用时请与上方由原文抽取的内容区分。', {
        size: 17,
        color: '5B6672',
        after: 80,
        line: 280,
      })
    )
    notes.forEach((it, i) => {
      const params = (it.params || []).filter((p) => p.k).map((p) => `${p.k}：${p.v}`)
      children.push(
        new Paragraph({
          spacing: { before: 120, after: 20 },
          children: [
            new TextRun({ text: `${i + 1}. `, font: MONO, size: 19, bold: true, color: '0E6A5F' }),
            new TextRun({ text: it.title || '笔记', font: SANS, size: 19, bold: true }),
            ...(it.source?.page ? [new TextRun({ text: `  → p.${it.source.page}`, font: MONO, size: 15, color: '2C5D8A' })] : []),
          ],
        })
      )
      children.push(P(it.body || '（空白）', { size: 19, line: 290, indent: { left: 240 } }))
      if (params.length) {
        children.push(P(`［${params.join('；')}］`, { size: 16, color: '5B6672', indent: { left: 240 } }))
      }
    })
  }

  children.push(H('附：章节结构与核验说明'))
  children.push(
    makeTable(
      ['章节', '类型', '页码范围', '字数', '用于提取'],
      (result.sections || []).map((s) => [s.title, s.kind, s.pages, String(s.chars || ''), s.used ? '是' : '—']),
      [42, 16, 16, 14, 12]
    )
  )
  ;(result.warnings || []).length &&
    result.warnings.forEach((w) => children.push(P(`· ${w}`, { size: 16, color: '9A5F0A' })))

  const doc = new Document({
    creator: 'Literature Lab',
    description: '科研文献实验方法提取报告',
    sections: [
      {
        properties: { page: { margin: { top: 1000, bottom: 1000, left: 1000, right: 1000 } } },
        children,
      },
    ],
  })
  const blob = await Packer.toBlob(doc)
  downloadBlob(blob, safeFileName(`${meta.title || '文献'}-实验方法`, 'docx'))
}

/* ---------------- XLSX ---------------- */

export async function exportXlsx(record) {
  const { meta = {}, result = {} } = record
  const wb = new ExcelJS.Workbook()
  wb.creator = 'Literature Lab'
  wb.created = new Date()

  const headStyle = (row) => {
    row.font = { bold: true, size: 10, color: { argb: 'FF14312C' } }
    row.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFF0EEE6' } }
    row.alignment = { vertical: 'middle' }
    row.height = 20
  }
  const widths = (ws, arr) => arr.forEach((w, i) => (ws.getColumn(i + 1).width = w))

  // 概览
  const s0 = wb.addWorksheet('概览')
  widths(s0, [18, 92])
  s0.addRow(['Literature Lab 实验方法提取报告']).font = { bold: true, size: 14 }
  s0.addRow([])
  const info = [
    ['标题', meta.title],
    ['作者', meta.authors || UNSPEC],
    ['期刊', meta.journal || UNSPEC],
    ['年份', meta.year || UNSPEC],
    ['DOI', meta.doi || UNSPEC],
    ['PDF 页数', meta.pages],
    ['源文件', record.fileName],
    ['提取方式', result.mode === 'ai' ? 'AI 抽取' : '本地规则摘录'],
    ['引用总数', result.stats?.quotes],
    ['精确匹配', result.stats?.exact],
    ['部分匹配', result.stats?.partial],
    ['未能定位', result.stats?.missing],
    ['实验数', result.stats?.experiments],
    ['步骤数', result.stats?.steps],
    ['生成时间', new Date(record.createdAt || Date.now()).toLocaleString('zh-CN')],
    ['说明', '所有信息来自所上传论文；「论文未说明」表示原文未提供，未做推测。页码为 PDF 物理页码。'],
  ]
  info.forEach(([k, v]) => {
    const r = s0.addRow([k, v ?? ''])
    r.getCell(1).font = { bold: true, size: 10 }
    r.getCell(2).alignment = { wrapText: true, vertical: 'top' }
  })

  // 试剂
  const s1 = wb.addWorksheet('试剂清单')
  s1.columns = [
    { header: '名称（原文）', key: 'name_en', width: 34 },
    { header: '中文名', key: 'name_zh', width: 20 },
    { header: '缩写', key: 'abbr', width: 12 },
    { header: '全称', key: 'full_name', width: 26 },
    { header: '浓度', key: 'conc', width: 16 },
    { header: '纯度', key: 'purity', width: 14 },
    { header: '厂家', key: 'vendor', width: 22 },
    { header: '货号/型号', key: 'catalog', width: 16 },
    { header: '用量', key: 'amount', width: 16 },
    { header: '所属实验', key: 'expTitle', width: 26 },
    { header: '页码', key: 'page', width: 8 },
  ]
  headStyle(s1.getRow(1))
  ;(result.materials || []).forEach((m) =>
    s1.addRow({
      name_en: m.name_en,
      name_zh: m.name_zh || '',
      abbr: m.abbr || '',
      full_name: m.full_name || '',
      conc: m.conc || UNSPEC,
      purity: m.purity || UNSPEC,
      vendor: m.vendor || UNSPEC,
      catalog: m.catalog || UNSPEC,
      amount: m.amount || UNSPEC,
      expTitle: m.expTitle || '',
      page: m.quote?.page ?? '',
    })
  )
  s1.eachRow((row, i) => {
    if (i > 1) row.alignment = { vertical: 'top', wrapText: true }
  })
  s1.views = [{ state: 'frozen', ySplit: 1 }]
  s1.autoFilter = { from: 'A1', to: `K${Math.max(1, s1.rowCount)}` }

  // 条件
  const s2 = wb.addWorksheet('实验条件')
  s2.columns = [
    { header: '实验', key: 'exp', width: 30 },
    { header: '条件', key: 'k', width: 22 },
    { header: '数值（原文）', key: 'v', width: 30 },
    { header: '页码', key: 'page', width: 8 },
    { header: '核验', key: 'check', width: 12 },
  ]
  headStyle(s2.getRow(1))
  ;(result.conditions || []).forEach((c) =>
    s2.addRow({
      exp: c.expTitle || '',
      k: c.k,
      v: c.v || UNSPEC,
      page: c.quote?.page ?? '',
      check: c.missing?.length ? `数值不一致：${c.missing.join(',')}` : '通过',
    })
  )
  s2.views = [{ state: 'frozen', ySplit: 1 }]

  // 步骤
  const s3 = wb.addWorksheet('实验步骤')
  s3.columns = [
    { header: '实验', key: 'exp', width: 28 },
    { header: '步骤', key: 'n', width: 6 },
    { header: '小标题', key: 'label', width: 16 },
    { header: '操作', key: 'zh', width: 70 },
    { header: '关键参数', key: 'params', width: 30 },
    { header: '备注', key: 'note', width: 26 },
    { header: '页码', key: 'page', width: 8 },
  ]
  headStyle(s3.getRow(1))
  ;(result.experiments || []).forEach((exp) =>
    (exp.steps || []).forEach((st, i) =>
      s3.addRow({
        exp: exp.title_zh || exp.title_en,
        n: i + 1,
        label: stepLabelOf(st),
        zh: st.zh || st.text || '',
        params: (st.params || []).map((p) => `${p.k}:${p.v}`).join('; '),
        note: st.note || '',
        page: st.quote?.page ?? '',
      })
    )
  )
  s3.eachRow((r, i) => {
    if (i > 1) r.alignment = { wrapText: true, vertical: 'top' }
  })
  s3.views = [{ state: 'frozen', ySplit: 1 }]

  // 原文与翻译
  const s4 = wb.addWorksheet('原文与翻译')
  s4.columns = [
    { header: '实验', key: 'exp', width: 24 },
    { header: '#', key: 'n', width: 5 },
    { header: '原文', key: 'en', width: 80 },
    { header: '中文翻译', key: 'zh', width: 60 },
    { header: '来源', key: 'src', width: 12 },
    { header: '页码', key: 'page', width: 7 },
    { header: '核验', key: 'status', width: 12 },
  ]
  headStyle(s4.getRow(1))
  ;(result.experiments || []).forEach((exp) =>
    (exp.quotes || []).forEach((q, i) =>
      s4.addRow({
        exp: exp.title_zh || exp.title_en,
        n: i + 1,
        en: q.text,
        zh: q.translation || '',
        src: { body: '正文', caption: '图注', table: '表格', si: '补充材料' }[q.source] || '正文',
        page: q.page ?? '',
        status: q.status === 'exact' ? '精确匹配' : q.status === 'partial' ? '部分匹配' : '未定位',
      })
    )
  )
  s4.eachRow((r, i) => {
    if (i > 1) r.alignment = { wrapText: true, vertical: 'top' }
  })
  s4.views = [{ state: 'frozen', ySplit: 1 }]

  // 未说明
  const s5 = wb.addWorksheet('未说明参数')
  s5.columns = [
    { header: '实验', key: 'exp', width: 30 },
    { header: '参数', key: 'item', width: 34 },
    { header: '状态', key: 'status', width: 26 },
    { header: '判定依据', key: 'source', width: 18 },
  ]
  headStyle(s5.getRow(1))
  ;(result.gaps || []).forEach((g) => s5.addRow({ exp: g.expTitle, item: g.item, status: g.status, source: g.source }))

  // 编辑台笔记（手动整理，单独成表，避免与原文抽取混淆）
  const notes = record.notepad?.items || []
  if (notes.length) {
    const s6 = wb.addWorksheet('我的笔记')
    s6.columns = [
      { header: '#', key: 'n', width: 5 },
      { header: '小标题', key: 'title', width: 18 },
      { header: '内容（已人工编辑）', key: 'body', width: 70 },
      { header: '参数', key: 'params', width: 26 },
      { header: '所属实验', key: 'meta', width: 24 },
      { header: '页码', key: 'page', width: 7 },
    ]
    headStyle(s6.getRow(1))
    notes.forEach((it, i) =>
      s6.addRow({
        n: i + 1,
        title: it.title || '',
        body: it.body || '',
        params: (it.params || []).map((p) => `${p.k}：${p.v}`).join('；'),
        meta: it.meta || '',
        page: it.source?.page ?? '',
      })
    )
    s6.eachRow((r, i) => {
      if (i > 1) r.alignment = { wrapText: true, vertical: 'top' }
    })
  }

  const buf = await wb.xlsx.writeBuffer()
  downloadBlob(new Blob([buf], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }), safeFileName(`${meta.title || '文献'}-实验方法`, 'xlsx'))
}

/* ---------------- PDF（浏览器打印） ---------------- */

function esc(s) {
  return String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]))
}

export function buildPrintHtml(record) {
  const { meta = {}, result = {} } = record
  const expHtml = (result.experiments || [])
    .map((exp) => {
      const quotes = (exp.quotes || [])
        .map(
          (q, i) => `<div class="q">
        <div class="qmeta">[${i + 1}] p.${q.page ?? '?'} · ${({ body: '正文', caption: '图注', table: '表格', si: '补充材料' }[q.source] || '正文')}${
            q.status === 'missing' ? ' · <span class="warn">未能在原文定位</span>' : q.status === 'partial' ? ' · 部分匹配' : ''
          }</div>
        <div class="en">${esc(q.text)}</div>
        ${q.translation ? `<div class="zh">${esc(q.translation)}</div>` : ''}
      </div>`
        )
        .join('')
      const steps = (exp.steps || [])
        .map((s) => {
          const params = (s.params || []).filter((p) => p.k).map((p) => `${esc(p.k)}：${esc(p.v)}`)
          const label = stepLabelOf(s)
          return `<li>${label ? `<b class="slabel">${esc(label)}</b>` : ''}${esc(s.zh || s.text || '')}${params.length ? `<span class="params">［${params.join('；')}］</span>` : ''}${
            s.quote ? `<span class="ref">→ p.${s.quote.page ?? '?'}</span>` : ''
          }${s.note ? `<div class="note">注：${esc(s.note)}</div>` : ''}</li>`
        })
        .join('')
      return `<section class="exp">
        <h3><span class="cat">${esc(exp.category || '实验')}</span> ${esc(exp.title_zh || exp.title_en)}</h3>
        ${exp.title_zh && exp.title_en ? `<div class="sub">${esc(exp.title_en)}</div>` : ''}
        ${exp.objective_zh ? `<div class="obj">目的：${esc(exp.objective_zh)}</div>` : ''}
        <h4>原文与中文翻译</h4>${quotes || '<div class="empty">无</div>'}
        <h4>整理后的操作步骤</h4>${steps ? `<ol class="steps">${steps}</ol>` : '<div class="empty">未生成整理步骤</div>'}
      </section>`
    })
    .join('')

  const matRows = (result.materials || [])
    .map(
      (m) =>
        `<tr><td>${esc(m.name_en)}</td><td>${esc(m.name_zh || '')}</td><td>${esc(m.conc || UNSPEC)}</td><td>${esc(
          m.purity || UNSPEC
        )}</td><td>${esc(m.vendor || UNSPEC)}</td><td>${esc(m.catalog || UNSPEC)}</td><td>${esc(m.amount || UNSPEC)}</td><td class="c">${
          m.quote?.page ? 'p.' + m.quote.page : '—'
        }</td></tr>`
    )
    .join('')

  const condRows = (result.conditions || [])
    .map(
      (c) =>
        `<tr><td>${esc(c.expTitle || '')}</td><td>${esc(c.k)}</td><td class="mono">${esc(c.v || UNSPEC)}</td><td class="c">${
          c.quote?.page ? 'p.' + c.quote.page : '—'
        }</td></tr>`
    )
    .join('')

  const gapRows = (result.gaps || [])
    .map((g) => `<tr><td>${esc(g.expTitle || '')}</td><td>${esc(g.item)}</td><td>${esc(g.status)}</td><td>${esc(g.source)}</td></tr>`)
    .join('')

  const insRows = (result.instruments || [])
    .map(
      (i) =>
        `<tr><td>${esc(i.name_en)}</td><td>${esc(i.name_zh || '')}</td><td>${esc(i.model || UNSPEC)}</td><td>${esc(
          i.params || UNSPEC
        )}</td><td class="c">${i.quote?.page ? 'p.' + i.quote.page : '—'}</td></tr>`
    )
    .join('')

  const notes = record.notepad?.items || []
  const notesHtml = notes
    .map((it, i) => {
      const params = (it.params || []).filter((p) => p.k).map((p) => `${esc(p.k)}：${esc(p.v)}`)
      return `<div class="q"><div class="qmeta">[${i + 1}]${it.title ? ' ' + esc(it.title) : ''}${
        it.source?.page ? ` · p.${it.source.page}` : ''
      }</div><div class="zh" style="color:#1a1a1a;font-size:10pt">${esc(it.body || '（空白）')}</div>${
        params.length ? `<div class="params">［${params.join('；')}］</div>` : ''
      }</div>`
    })
    .join('')

  const stat = result.stats || {}
  return `<!doctype html><html lang="zh-CN"><head><meta charset="utf-8"><title>${esc(meta.title || '实验方法提取报告')}</title>
<style>
  @page { size: A4; margin: 18mm 16mm 16mm; }
  * { box-sizing: border-box; }
  body { font-family: "Songti SC", "SimSun", "Times New Roman", serif; color: #1a1a1a; font-size: 10.5pt; line-height: 1.65; margin: 0; }
  .brand { font-family: Arial, "Microsoft YaHei", sans-serif; font-size: 8pt; letter-spacing: .18em; color: #0E6A5F; text-transform: uppercase; }
  h1 { font-size: 19pt; line-height: 1.35; margin: 6px 0 4px; font-weight: 700; }
  .meta { font-family: Arial, "Microsoft YaHei", sans-serif; font-size: 8.5pt; color: #6a7480; margin-bottom: 10px; }
  .kpi { display: flex; gap: 0; border: 1px solid #d8d4c7; margin: 10px 0 12px; }
  .kpi div { flex: 1; padding: 6px 10px; border-right: 1px solid #e5e2d8; }
  .kpi div:last-child { border-right: none; }
  .kpi b { display: block; font-family: Consolas, monospace; font-size: 12pt; }
  .kpi span { font-family: Arial, "Microsoft YaHei", sans-serif; font-size: 7.5pt; color: #7a838c; }
  .note-top { font-size: 8.5pt; color: #5b6672; background: #f6f5ef; border-left: 3px solid #0E6A5F; padding: 7px 10px; margin-bottom: 14px; }
  h2 { font-family: Arial, "Microsoft YaHei", sans-serif; font-size: 12pt; margin: 18px 0 8px; padding-bottom: 4px; border-bottom: 1px solid #d8d4c7; color: #14312C; }
  h3 { font-family: Arial, "Microsoft YaHei", sans-serif; font-size: 11pt; margin: 14px 0 2px; }
  h4 { font-family: Arial, "Microsoft YaHei", sans-serif; font-size: 9pt; color: #0E6A5F; margin: 9px 0 4px; letter-spacing: .04em; }
  .sub { font-size: 9pt; color: #6a7480; margin-bottom: 3px; }
  .obj { font-size: 9pt; color: #3b4a55; margin-bottom: 4px; }
  .cat { font-family: Arial, "Microsoft YaHei", sans-serif; font-size: 7.5pt; color: #0E6A5F; background: #e7f1ee; padding: 1px 5px; border-radius: 2px; vertical-align: 2px; }
  .exp { border-top: 1px solid #e5e2d8; padding-top: 10px; margin-top: 12px; break-inside: auto; }
  .q { margin: 0 0 7px; padding-left: 8px; border-left: 2px solid #e5e2d8; }
  .qmeta { font-family: Consolas, monospace; font-size: 7.5pt; color: #2c5d8a; }
  .warn { color: #a8392c; }
  .en { font-size: 10pt; line-height: 1.7; }
  .zh { font-size: 9.5pt; color: #3b4a55; line-height: 1.8; margin-top: 1px; }
  ol.steps { margin: 4px 0 0; padding-left: 18px; }
  ol.steps li { margin-bottom: 4px; font-size: 10pt; line-height: 1.7; }
  .params { font-family: Consolas, monospace; font-size: 8.5pt; color: #5b6672; }
  .slabel { font-family: Arial, "Microsoft YaHei", sans-serif; font-size: 8pt; color: #0E6A5F; background: #e7f1ee; padding: 0 4px; border-radius: 2px; margin-right: 4px; }
  .ref { font-family: Consolas, monospace; font-size: 8pt; color: #2c5d8a; margin-left: 4px; }
  .note { font-size: 8.5pt; color: #9a5f0a; }
  table { width: 100%; border-collapse: collapse; font-size: 8.5pt; margin: 6px 0 10px; }
  th { background: #f3f1e9; text-align: left; font-family: Arial, "Microsoft YaHei", sans-serif; font-size: 7.5pt; }
  th, td { border: 1px solid #d8d4c7; padding: 4px 6px; vertical-align: top; }
  .c { text-align: center; white-space: nowrap; }
  .mono { font-family: Consolas, monospace; }
  .empty { color: #9aa2aa; font-size: 9pt; }
  footer { margin-top: 18px; padding-top: 8px; border-top: 1px solid #d8d4c7; font-size: 7.5pt; color: #8a929b; font-family: Arial, "Microsoft YaHei", sans-serif; }
</style></head><body>
<div class="brand">Literature Lab · 实验方法提取报告</div>
<h1>${esc(meta.title || '原文未识别标题')}</h1>
<div class="meta">${esc([meta.authors, meta.journal, meta.year, meta.doi && 'DOI: ' + meta.doi].filter(Boolean).join(' · ') || '—')}</div>
<div class="kpi">
  <div><b>${stat.experiments || 0}</b><span>实验项目</span></div>
  <div><b>${stat.steps || 0}</b><span>整理步骤</span></div>
  <div><b>${stat.quotes || 0}</b><span>原文引用</span></div>
  <div><b>${stat.exact || 0}</b><span>精确匹配</span></div>
  <div><b>${stat.missing || 0}</b><span>未定位</span></div>
  <div><b>${stat.numberIssues || 0}</b><span>数值待核对</span></div>
</div>
<div class="note-top">本报告所有信息均来自所上传论文，页码为 PDF 物理页码。标注「论文未说明」表示原文未提供该项，本工具未做任何推测或补全。整理后的步骤是对原文的重组，逐条附原文出处。</div>
<h2>一、论文基本信息</h2>
<table>
  <tr><th style="width:18%">标题</th><td>${esc(meta.title || '')}</td><th style="width:14%">年份</th><td style="width:18%">${esc(meta.year || UNSPEC)}</td></tr>
  <tr><th>作者</th><td colspan="3">${esc(meta.authors || UNSPEC)}</td></tr>
  <tr><th>期刊</th><td>${esc(meta.journal || UNSPEC)}</td><th>DOI</th><td>${esc(meta.doi || UNSPEC)}</td></tr>
  <tr><th>页数</th><td>${meta.pages || '—'}</td><th>源文件</th><td>${esc(record.fileName || '')}</td></tr>
</table>
${meta.abstract ? `<h4>摘要（原文）</h4><div style="font-size:9pt;color:#3b4a55">${esc(meta.abstract)}</div>` : ''}
<h2>二、实验材料与试剂</h2>
${
  matRows
    ? `<table><thead><tr><th>名称（原文）</th><th>中文名</th><th>浓度</th><th>纯度</th><th>厂家</th><th>货号</th><th>用量</th><th>出处</th></tr></thead><tbody>${matRows}</tbody></table>`
    : '<div class="empty">未提取到试剂条目</div>'
}
<h2>三、实验条件汇总</h2>
${condRows ? `<table><thead><tr><th>实验</th><th>条件</th><th>数值（原文）</th><th>出处</th></tr></thead><tbody>${condRows}</tbody></table>` : '<div class="empty">未提取到实验条件</div>'}
<h2>四、实验步骤（原文 / 翻译 / 整理）</h2>
${expHtml || '<div class="empty">无</div>'}
<h2>五、仪器与检测方法</h2>
${insRows ? `<table><thead><tr><th>仪器/方法</th><th>中文名</th><th>型号</th><th>关键参数</th><th>出处</th></tr></thead><tbody>${insRows}</tbody></table>` : '<div class="empty">未提取到仪器信息</div>'}
<h2>六、数据分析方法</h2>
${(result.dataAnalysis || []).length ? `<ul>${result.dataAnalysis.map((d) => `<li>${esc(d.zh)}${d.quote?.page ? `<span class="ref">→ p.${d.quote.page}</span>` : ''}</li>`).join('')}</ul>` : '<div class="empty">未提取到数据分析方法</div>'}
<h2>七、论文未说明的关键参数</h2>
${gapRows ? `<table><thead><tr><th>实验</th><th>参数</th><th>状态</th><th>依据</th></tr></thead><tbody>${gapRows}</tbody></table>` : '<div class="empty">未发现明显缺失项</div>'}
${
  notesHtml
    ? `<h2>八、我的实验笔记（编辑台）</h2><div class="note-top">以下内容由使用者在页面上手动整理或改写，可能包含论文之外的补充，请与上方由原文抽取的内容区分。</div>${notesHtml}`
    : ''
}
<footer>由 Literature Lab 生成 · ${new Date(record.createdAt || Date.now()).toLocaleString('zh-CN')} · 提取方式：${
    result.mode === 'ai' ? 'AI 抽取 + 原文回查' : '本地规则摘录'
  }</footer>
</body></html>`
}

export function exportPdf(record) {
  const html = buildPrintHtml(record)
  const iframe = document.createElement('iframe')
  iframe.style.cssText = 'position:fixed;right:0;bottom:0;width:0;height:0;border:0;'
  document.body.appendChild(iframe)
  const doc = iframe.contentWindow.document
  doc.open()
  doc.write(html)
  doc.close()
  const done = () => {
    try {
      iframe.contentWindow.focus()
      iframe.contentWindow.print()
    } catch (e) {
      console.error(e)
    }
    setTimeout(() => iframe.remove(), 60000)
  }
  if (doc.readyState === 'complete') setTimeout(done, 350)
  else iframe.onload = () => setTimeout(done, 350)
}
