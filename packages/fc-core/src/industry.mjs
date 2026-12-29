// 行业包（industries/<id>/industry.json）：行业定位/人群/痛点/钩子公式/爆款做法/合规提示
// 用途：① 热点采集按行业关键词筛选并打分 ② brief/produce 把行业口径注入编导 prompt
// 约定：complianceHints / bannedTerms 只做提示（警告文字），绝不阻断生产。
import fs from 'node:fs';
import path from 'node:path';
import {KIT, readJson} from '../pipeline/common.mjs';

export const INDUSTRIES_DIR = process.env.FC_INDUSTRIES_DIR || path.join(KIT, 'industries');
export const DEFAULT_INDUSTRY = 'fcloop';

export function industryPackFile(id) {
  return path.join(INDUSTRIES_DIR, String(id), 'industry.json');
}

/** 列出可用行业包（industries/<id>/industry.json） */
export function listIndustries() {
  if (!fs.existsSync(INDUSTRIES_DIR)) return [];
  const out = [];
  for (const name of fs.readdirSync(INDUSTRIES_DIR).sort()) {
    const f = industryPackFile(name);
    if (!fs.existsSync(f)) continue;
    try {
      const p = readJson(f);
      out.push({id: p.id || name, name: p.name || name, category: p.category || '', positioning: p.positioning || '', file: f});
    } catch {}
  }
  return out;
}

/** 读取行业包；未知 id 给出可用列表 */
export function getIndustry(id) {
  const want = String(id || '').trim();
  if (!want) throw new Error(`缺少行业 id（可用: ${listIndustries().map((x) => x.id).join(', ') || '无'}）`);
  const f = industryPackFile(want);
  if (!fs.existsSync(f)) {
    // 允许用 name/别名 匹配
    const hit = listIndustries().find((x) => {
      try {
        const p = readJson(x.file);
        return [p.name, ...(p.aliases || [])].map((s) => String(s).toLowerCase()).includes(want.toLowerCase());
      } catch {
        return false;
      }
    });
    if (!hit) throw new Error(`找不到行业包 "${want}"（可用: ${listIndustries().map((x) => x.id).join(', ') || '无'}；目录 ${INDUSTRIES_DIR}）`);
    return getIndustry(hit.id);
  }
  const p = readJson(f);
  return {...p, id: p.id || want, file: f};
}

/** 取行业：显式参数 > 环境变量 FC_INDUSTRY > fallback（可空） */
export function resolveIndustry(arg, {fallback = ''} = {}) {
  const id = String(arg && arg !== true ? arg : '').trim() || String(process.env.FC_INDUSTRY || '').trim() || fallback;
  if (!id) return null;
  return getIndustry(id);
}

function termHits(text, terms, {strong = false} = {}) {
  const hay = String(text || '').toLowerCase();
  const hits = [];
  for (const t of terms || []) {
    const term = String(t).trim();
    if (!term) continue;
    const needle = term.toLowerCase();
    // 纯 ASCII 短词（如 AI/IP）用词边界，避免 email/air 之类误命中
    if (/^[a-z0-9_]+$/i.test(term) && needle.length <= 4) {
      const m = hay.match(new RegExp(`(^|[^a-z0-9])${needle.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}([^a-z0-9]|$)`, 'i'));
      if (m) hits.push({term, strong});
    } else if (hay.includes(needle)) hits.push({term, strong});
  }
  return hits;
}

/** 行业相关度（用于选题打分加成；不阻断） */
export function industryMatchScore(topic, industry) {
  if (!industry) return {score: 0, hits: [], strongHits: []};
  const t = topic && typeof topic === 'object' ? topic : {title: String(topic || '')};
  const parts = [
    t.title,
    t.hook && typeof t.hook === 'object' ? `${t.hook.text || ''} ${t.hook.lines || ''}` : t.hook,
    t.painPoint,
    t.hotWord,
    t.searchKeyword,
    t.note,
    Array.isArray(t.tags) ? t.tags.join(' ') : t.tags,
  ];
  const text = parts.filter(Boolean).map(String).join(' ');
  const strongHits = termHits(text, industry.strongKeywords || [], {strong: true}).filter((h) => h.strong);
  const allHits = [...strongHits, ...termHits(text, industry.matchKeywords || [])];
  const seen = new Set();
  const hits = allHits.filter((h) => {
    const k = h.term.toLowerCase();
    if (seen.has(k)) return false;
    seen.add(k);
    return true;
  });
  const searchHits = termHits(text, industry.searchKeywords || []).map((h) => ({...h, strong: true}));
  for (const h of searchHits) {
    if (!seen.has(h.term.toLowerCase())) {
      seen.add(h.term.toLowerCase());
      hits.push(h);
    }
  }
  const strongCount = hits.filter((h) => h.strong).length;
  const score = Math.min(30, strongCount * 8) + Math.min(12, Math.max(0, hits.length - strongCount) * 3);
  return {score, hits: hits.map((h) => h.term), strongHits: hits.filter((h) => h.strong).map((h) => h.term)};
}

/** 数值版行业加成（供 scoreTopic / pickTopic 使用） */
export function industryBonus(topic, industry) {
  return industryMatchScore(topic, industry).score;
}

/** 编导 prompt 用行业口径块（结构化，全部来自行业包） */
export function industryPromptBlock(industry) {
  if (!industry) return '';
  const L = [];
  L.push(`## 行业包：${industry.name || industry.id}（${industry.category || ''}）`);
  L.push(`行业定位（唯一口径）：${industry.positioning || ''}`);
  if (industry.slogan) L.push(`母题：${industry.slogan}`);
  if (industry.audience) L.push(`目标人群：${industry.audience}`);
  if (industry.pains?.length) L.push(`核心痛点：${industry.pains.join('；')}`);
  if (industry.sellingPoints?.length) L.push(`核心价值/差异点：${industry.sellingPoints.join('；')}`);
  if (industry.forbiddenPositioning?.length) L.push(`禁用/慎用定位说法：${industry.forbiddenPositioning.join('、')}（不要当定位）`);
  if (industry.searchKeywords?.length) L.push(`推荐搜索词（meta.search.keyword 优先从中选）：${industry.searchKeywords.join('、')}`);
  if (industry.contentMatrix?.length) {
    L.push('内容矩阵（栏目 : 占比 : 时长 : 作用）:');
    for (const c of industry.contentMatrix) L.push(`- ${c.column}｜${c.share}｜${c.duration || ''}｜${c.desc || ''}（${c.role || ''}）`);
  }
  if (industry.hookFormulas?.length) {
    L.push('爆款钩子公式库（前 3 秒优先套用，可改写但保留结构）:');
    for (const h of industry.hookFormulas) L.push(`- [${h.name}] 结构=${h.template}${h.example ? `｜示例：${h.example}` : ''}`);
  }
  if (industry.titleFormulas?.length) L.push(`标题公式：${industry.titleFormulas.join(' ／ ')}`);
  if (industry.structures) {
    const h = industry.structureHints || {};
    L.push('结构倾向（权重越高越优先）:');
    for (const [k, v] of Object.entries(industry.structures).sort((a, b) => b[1] - a[1])) L.push(`- ${k}: ${v}${h[k] ? `（${h[k]}）` : ''}`);
  }
  if (industry.evidenceSources?.length) L.push(`证据/事实来源（只能用真实来源，不得编造）: ${industry.evidenceSources.join('；')}`);
  if (industry.proofPoints?.length) L.push(`真实可引用事实/数字（写稿与画面只能引用这些真实数字，不得编造）: ${industry.proofPoints.join('；')}`);
  if (industry.materialIdeas?.length) L.push(`画面素材方向：${industry.materialIdeas.join('；')}`);
  if (industry.materialShots?.length) {
    L.push('可用真实网页素材（引擎会用 Playwright 打开真实页面，自动滚动定位、按选择器采集真实元素坐标来生成标注框和运镜镜头；分镜直接引用、不要编造新素材）:');
    for (const s of industry.materialShots) {
      L.push(`- id=${s.id}｜${s.name}｜页面 ${s.url}｜适合：${s.useFor || ''}｜页面内容：${s.desc || ''}`);
    }
    const ms = Math.max(1, Number(industry.minScreenshots) || 1);
    L.push(`真实截图硬要求：全片至少 ${ms} 幕使用 media.screenshot 展示上面的真实页面截图。每幕必须：`);
    L.push('  1) visual.component = "media.screenshot"；');
    L.push('  2) visual.props = {"asset":"<素材 id>","url":"<素材 barLabel，不要写 http 网址>","caption":"<短说明，用原文词句>","focus":{"x":0.5,"y":0.5,"zoom":1.04}}；标注框与运镜由引擎按素材目录的真实元素坐标自动注入，无需自己写 camera/annotations；');
    L.push(`  3) scene.assets = [{"id":"<素材 id>","kind":"screenshot","url":"<素材 url>","role":"evidence","license":"own","credit":"${industry.materialShots[0].credit || 'fcloop.com'}","w":${industry.materialShots[0].w || 1620},"h":${industry.materialShots[0].h || 1200},"wait":${industry.materialShots[0].wait || 5000}}]（引擎会按素材 id 自动补全真实截图地址，但 id 与 kind 必须写）；`);
    L.push('  4) 截图幕的口播仍须逐字摘自原文；不要编造页面上没有的元素。');
  }
  if (Number(industry.minInfoScenes) > 0) {
    L.push(`信息密度硬要求：至少 ${industry.minInfoScenes} 幕使用结构化信息组件（data.kpi / card.case / diagram.balance / diagram.hub / grid.matrix / chart.bar / chart.line / chart.pie / card.compare），用原文里的数字/对比/步骤填满卡片，不要用纯文字卡或简单要点卡凑数。`);
  }
  if (industry.visualKit?.length) {
    L.push('行业画面装置库（优先用 gen.* 自绘这些装置，不要全片都是通用文字卡）:');
    for (const v of industry.visualKit) L.push(`- ${v.name}：${v.desc}${v.useFor ? `（适合：${v.useFor}）` : ''}`);
  }
  if (industry.formatRecipes && typeof industry.formatRecipes === 'object') {
    L.push('分镜/节奏配方（按本文结构选一条，可微调但保留装置）:');
    for (const [k, v] of Object.entries(industry.formatRecipes)) L.push(`- ${k}: ${v}`);
  }
  if (Number(industry.genComponentsMin) > 1) {
    L.push(`动态组件硬要求：generated_components 至少 ${industry.genComponentsMin} 个，且每个都要在 scenes.visual.component 被使用；至少 ${industry.genComponentsMin} 幕使用不同的 gen.* 组件（按画面装置库自绘，不要用通用文字卡凑数）`);
  }
  if (industry.topicEngines?.length) L.push(`选题永动机：${industry.topicEngines.join('；')}`);
  if (industry.cta) L.push(`每期结尾 CTA：${industry.cta}`);
  if (industry.complianceHints?.length) {
    L.push('合规/口径提示（仅提示，不阻断生产）:');
    for (const c of industry.complianceHints) L.push(`- ${c}`);
  }
  return L.join('\n');
}

/** 合规提示扫描：只返回提示文字（不抛错、不过滤、不阻断） */
export function topicComplianceHints(topic, industry) {
  if (!industry) return [];
  const t = typeof topic === 'string' ? {title: topic} : topic || {};
  // 只扫对外文案字段；note 是来源出处（含热榜链接），不算导流
  const text = [t.title, t.hook && typeof t.hook === 'object' ? t.hook.text || '' : t.hook, t.searchKeyword, t.saveReason, t.hotWord, t.painPoint]
    .filter(Boolean)
    .map(String)
    .join(' ');
  const hints = [];
  for (const w of termHits(text, industry.bannedTerms || [])) hints.push(`出现绝对化词「${w.term}」——建议改写（仅提示，不阻断）`);
  for (const w of termHits(text, industry.offsiteTerms || [])) hints.push(`出现疑似站外导流「${w.term}」——建议去掉（仅提示，不阻断）`);
  for (const w of termHits(text, industry.forbiddenPositioning || [])) hints.push(`出现禁用定位说法「${w.term}」——建议改口径为「${industry.positioning || '行业定位'}」（仅提示，不阻断）`);
  return hints;
}
