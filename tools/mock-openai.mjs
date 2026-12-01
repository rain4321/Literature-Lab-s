// 仅用于验证「服务端密钥」链路：一个 OpenAI 兼容的假接口。
// 不参与生产构建，也不会被应用加载。
import http from 'node:http'

const PORT = Number(process.env.MOCK_PORT || 8899)

function send(res, code, obj) {
  res.writeHead(code, {
    'Content-Type': 'application/json; charset=utf-8',
    'Access-Control-Allow-Origin': '*',
  })
  res.end(JSON.stringify(obj))
}

http
  .createServer((req, res) => {
    const url = (req.url || '').split('?')[0]
    const auth = req.headers.authorization || ''
    if (req.method === 'OPTIONS') {
      res.writeHead(204, {
        'Access-Control-Allow-Origin': '*',
        'Access-Control-Allow-Headers': '*',
        'Access-Control-Allow-Methods': 'POST,GET,OPTIONS',
      })
      return res.end()
    }
    console.log(req.method, url, auth ? `auth=${auth.slice(0, 12)}…` : 'no-auth')
    if (url === '/v1/models') {
      return send(res, 200, { data: [{ id: 'deepseek-chat' }, { id: 'deepseek-reasoner' }] })
    }
    if (url === '/v1/chat/completions' && req.method === 'POST') {
      if (!/^Bearer sk-/.test(auth)) return send(res, 401, { error: { message: 'invalid api key' } })
      let body = ''
      req.on('data', (c) => (body += c))
      req.on('end', () => {
        let content = '连接成功'
        try {
          const parsed = JSON.parse(body)
          const userMsg = (parsed.messages || []).find((m) => m.role === 'user')?.content || ''
          if (/片段开始/.test(userMsg)) content = extractionJSON(userMsg)
        } catch (_) {}
        send(res, 200, {
          id: 'mock',
          model: 'deepseek-chat',
          choices: [{ message: { role: 'assistant', content } }],
          usage: { prompt_tokens: 10, completion_tokens: 4, total_tokens: 14 },
        })
      })
      return
    }
    send(res, 404, { error: { message: 'not found' } })
  })
  .listen(PORT, () => console.log(`mock openai on ${PORT}`))

/* 从片段里挑几句真实原文当引用，保证 quote 能通过逐字回查 */
function extractionJSON(userMsg) {
  const m = userMsg.match(/<<<片段开始>>>([\s\S]*?)<<<片段结束>>>/)
  const seg = (m ? m[1] : '')
    .replace(/\[\[PAGE \d+\]\]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
  const sentences = seg
    .split(/(?<=[.!?])\s+/)
    .map((s) => s.trim())
    .filter((s) => s.length > 60 && /[a-z]{4}/i.test(s) && !/^\d+\./.test(s))
  if (!sentences.length) return JSON.stringify({ experiments: [] })
  const quotes = sentences.slice(0, 2).map((t) => ({ text: t, source: 'body' }))
  const first = quotes[0].text
  const temp = first.match(/-?\d+(?:\.\d+)?\s*°C/)
  const time = first.match(/\b\d+(?:\.\d+)?\s*(?:min|h|s)\b/)
  const conditions = []
  if (temp) conditions.push({ k: '温度', v: temp[0], quote_ref: 1 })
  if (time) conditions.push({ k: '时间', v: time[0], quote_ref: 1 })
  return JSON.stringify({
    experiments: [
      {
        title_en: 'Mock assay from segment 1',
        title_zh: '片段中的实验（链路验证）',
        category: '酶活性测定',
        objective_zh: '验证服务端密钥链路与原文回查',
        group: '',
        quotes,
        translations: quotes.map(() => '（模拟译文）该句描述了一项实验操作。'),
        steps: [
          { zh: '按原文描述执行该步骤（未改动原文条件）', quote_ref: 1, params: conditions.map((c) => ({ k: c.k, v: c.v })), note: '' },
        ],
        materials: [],
        conditions,
        instruments: [],
        data_analysis: [],
        gaps: ['链路验证用假模型未给出完整参数，请以真实模型结果为准'],
      },
    ],
  })
}
