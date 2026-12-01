/* ============================================================
   labels.js — 步骤小标题
   只做一件事：把原文里**已经出现**的动作，归纳成 2–6 个字的小标题。
   匹配不到任何动作时返回空字符串，界面就不显示标题，绝不用常识补一个。
   ============================================================ */

const RULES = [
  // group 相同的规则视为同义（如 "冻干" 与 "干燥"），只保留先出现的那个
  { label: '称量', en: /\b(weigh(?:ed|ing|s)?|weighing)\b/i, zh: /称取|称量|称重/ },
  { label: '试剂来源', group: 'source', en: /\b(purchas(?:ed|ing)|procured from|supplied by)\b/i, zh: /购自|购于|购买|由.{0,12}提供/ },
  // 只认 "obtained from " + 大写开头的供应商，避免把 "obtained from the supernatant" 误判成购买
  { label: '试剂来源', group: 'source', en: /\b(?:was|were)\s+obtained\s+from\s+[A-Z][A-Za-z]+/ },
  { label: '配制', en: /\b(prepar(?:e|ed|ing|ation)|made up)\b/i, zh: /配制|配置|制备/ },
  { label: '溶解', en: /\b(dissolv(?:e|ed|es|ing)|dissolution|re-?dissolv(?:e|ed|ing))\b/i, zh: /溶解|溶于|溶入|复溶/ },
  { label: '搅拌', en: /\b(stir(?:red|ring|s)?|magnetic stir(?:rer|bar)?|homogeni[sz](?:e|ed|ing))\b/i, zh: /搅拌|均质/ },
  { label: '混匀', en: /\b(vortex(?:ed|ing)?|mix(?:ed|ing)?|shak(?:e|en|ed|ing)|blend(?:ed|ing)?)\b/i, zh: /混匀|涡旋|振荡|摇匀/ },
  { label: '超声', en: /\b(sonicat(?:e|ed|ing|ion)|ultrason(?:ic|icated|ication))\b/i, zh: /超声/ },
  { label: '加热', en: /\b(heat(?:ed|ing)?|warm(?:ed|ing)?|reflux(?:ed|ing)?)\b/i, zh: /加热|升温|水浴|油浴|回流/ },
  { label: '冷却', en: /\b(cool(?:ed|ing)?|chill(?:ed|ing)?|ice bath|cold bath)\b/i, zh: /冷却|降温|冰浴/ },
  { label: '孵育', en: /\b(incubat(?:e|ed|es|ing|ion)|cultivat(?:e|ed|es|ing|ion))\b/i, zh: /孵育|培养|温育/ },
  { label: '平衡', en: /\bequilibrat(?:e|ed|ing|ion)\b/i, zh: /平衡/ },
  { label: '反应体系', en: /\breaction mixture\b|\bin a total volume\b|\bcontained\b[^.]{0,70}\b(?:buffer|solution|medium)\b/i, zh: /反应体系|反应液中|总体积/ },
  { label: '离心', en: /\b(centrifug(?:e|ed|es|ing|ation)|spun down)\b/i, zh: /离心/ },
  { label: '重悬', en: /\bresuspend(?:ed|ing|sion)?\b/i, zh: /重悬/ },
  { label: '裂解', en: /\blys(?:e|ed|is|ing)\b/i, zh: /裂解/ },
  { label: '过滤', en: /\b(filter(?:ed|ing|s)?|filtration)\b/i, zh: /过滤|抽滤|滤过/ },
  { label: '洗涤', en: /\b(wash(?:ed|ing)?|rins(?:e|ed|ing))\b/i, zh: /洗涤|冲洗|清洗|漂洗/ },
  { label: '干燥', group: 'dry', en: /\b(dry(?:ing)?|dried|air-?dry(?:ed)?)\b/i, zh: /干燥|晾干|烘干/ },
  { label: '冻干', group: 'dry', en: /\b(freeze[- ]?dr(?:y|ied|ying)|lyophili[sz](?:e|ed|ing)(?!\s+(?:powder|form)))\b/i, zh: /冻干|冷冻干燥/ },
  { label: '透析', en: /\b(dialy[sz](?:e|ed|ing|ation))\b/i, zh: /透析/ },
  { label: '浓缩', en: /\b(concentrat(?:e|ed|ing|ion)|evaporat(?:e|ed|ing|ion))\b/i, zh: /浓缩|旋蒸|蒸发|蒸干/ },
  { label: '提取', en: /\b(extract(?:ed|ing|ion)?)\b/i, zh: /萃取|提取/ },
  { label: '滴定', en: /\b(titrat(?:e|ed|ing|ion))\b/i, zh: /滴定/ },
  { label: '稀释', en: /\b(dilut(?:e|ed|ing|ion))\b/i, zh: /稀释/ },
  { label: '调pH', en: /\bpH\b[^.]{0,90}\badjust(?:ed|ing)?\b|\badjust(?:ed|ing)?\s+(?:the\s+)?pH\b/i, zh: /调(?:节)?\s*pH|pH\s*值?\s*调/ },
  { label: '结晶', en: /\b(crystalli[sz](?:e|ed|ing|ation))\b/i, zh: /结晶|析晶/ },
  { label: '静置', en: /\b(stand(?:ing)?\s+(?:at|for|overnight)|left\s+(?:to stand|overnight))\b/i, zh: /静置|陈化/ },
  { label: '研磨', en: /\b(grind(?:ing)?|ground|mill(?:ed|ing)?|mortar)\b/i, zh: /研磨|磨碎|匀浆/ },
  { label: '灭菌', en: /\b(sterili[sz](?:e|ed|ing|ation))\b/i, zh: /灭菌|消毒/ },
  { label: '分装', en: /\b(aliquot(?:ed|ing|s)?)\b/i, zh: /分装/ },
  { label: '收集', en: /\b(collect(?:ed|ing)?|harvest(?:ed|ing)?)\b/i, zh: /收集|留取/ },
  { label: '转移', en: /\b(transfer(?:red|ring)?|pipett(?:e|ed|ing)|introduc(?:e|ed|ing)|add(?:ed|ing)?|pour(?:ed|ing)?|load(?:ed|ing)?)\b/i, zh: /加入|转移|移取|吸取|倒入|转入|移入|置于|放入/ },
  { label: '取样', en: /\b(aliquot(?:ed)?|sampl(?:ed|ing))\b/i, zh: /取样|取上清|吸取\s*\d/ },
  { label: '反应', en: /\b(react(?:ed|ion)?\s+(?:for|at|with)|left to react|oxidation of)\b/i, zh: /反应\s*\d|反应[了过]|反应\s*(?:后|结束)|氧化/ },
  { label: '淬灭', en: /\b(quench(?:ed|ing)?)\b/i, zh: /淬灭|猝灭/ },
  { label: '聚合', en: /\b(polymeri[sz](?:e|ed|ing|ation)|cross-?link(?:ed|ing)?)\b/i, zh: /聚合|交联/ },
  { label: '测定', en: /\b(measur(?:e|ed|ing|ement)|determin(?:e|ed|ing|ation)|assays?|analyz(?:e|ed)|characteri[sz](?:e|ed|ing|ation)|record(?:ed|ing)?|acquir(?:ed|ing)|scan(?:ned|ning)?|emission spectra|excitation|absorbance|fluorescence|wavelength)\b/i, zh: /测定|检测|表征|光谱|吸光|波长/ },
  { label: '动力学参数', en: /\bkinetic parameters?\b/i, zh: /动力学参数/ },
  { label: '重复测定', en: /\b(in triplicate|three (?:scans|accumulations|measurements|replicates)|average of three|mean\s*±|standard deviation)\b/i, zh: /三次|平行测定|重复测定|平均值|标准差/ },
  { label: '数据处理', en: /\b(deconvolut(?:ed|ion)|CONTIN algorithm|estimated from the spectra|fitted with)\b/i, zh: /反卷积|拟合|估算/ },
  { label: '补充信息', en: /\b(supplementary (?:figure|table|methods?|materials?|information)|supporting information)\b/i, zh: /补充图|补充表|补充方法|支持信息/ },
  { label: '统计分析', en: /\b(data analysis|statistical analysis|statistics|analysis of variance|anova|t-test|regression|statistically significant|p value)\b/i, zh: /统计分析|方差分析|回归分析|显著性检验/ },
  { label: '计算', en: /\b(calculat(?:e|ed|ing|ion)|fitted)\b/i, zh: /计算|拟合/ },
]

/** 去掉模型可能带出来的标点与废话；过长或含"未说明"的一律视为没有标题 */
export function cleanLabel(value) {
  let s = String(value || '')
    .replace(/\s+/g, ' ')
    .trim()
  s = s.replace(/^[\s"'“”‘’([【（—–-]+|[\s"'“”‘’)\]】）—–-]+$/g, '')
  s = s.replace(/[。；;,，、.]+$/g, '')
  s = s.replace(/^(小标题|标题|步骤)\s*[:：]\s*/, '')
  if (!s) return ''
  if (/^(?:-|—|–|无|暂无|n\/a)$/i.test(s)) return ''
  if (/论文未说明|未说明|未提及|unknown|not reported|n\/a/i.test(s)) return ''
  if (s.length > 14) return ''
  return s
}

/**
 * 从一段原文/译文里归纳小标题。
 * @param {string} text
 * @param {number} max 最多保留几个动作（按在句子里出现的先后排序）
 * @returns {string} 例如 "溶解、过滤"；一个动作都没有时返回 ""
 */
export function guessStepLabel(text, max = 2) {
  const s = String(text || '')
  if (!s.trim()) return ''
  const hits = []
  for (const r of RULES) {
    let best = null
    if (r.en) {
      const m = s.match(r.en)
      if (m) best = { at: m.index ?? 0, len: m[0].length }
    }
    if (r.zh) {
      const m = s.match(r.zh)
      if (m && (!best || (m.index ?? 0) < best.at || ((m.index ?? 0) === best.at && m[0].length > best.len))) {
        best = { at: m.index ?? 0, len: m[0].length }
      }
    }
    if (best) hits.push({ label: r.label, group: r.group || r.label, ...best })
  }
  if (!hits.length) return ''
  hits.sort((a, b) => a.at - b.at || b.len - a.len)
  const out = []
  const groups = new Set()
  for (const h of hits) {
    if (groups.has(h.group)) continue
    groups.add(h.group)
    out.push(h.label)
    if (out.length >= Math.max(1, max)) break
  }
  return out.join('、')
}
