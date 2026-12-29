// 选题 → 文章原稿（fc produce --topic=<id>）
// 输入：选题库里的 topic + 行业包；输出：可直接喂给 director v4 的 Markdown 原稿
// 约定：合规红线只做提示（prompt 里提示改写），不阻断生产；数字只用行业包/选题里出现过的。
import {callArticleLLM} from './article.mjs';
import {industryPromptBlock} from './industry.mjs';
import {STRUCTURES} from '../../fc-brain/src/index.mjs';

const norm = (s) => String(s || '').replace(/[\s　]+/g, '').toLowerCase();

function bigrams(s) {
  const t = norm(s);
  const out = new Set();
  for (let i = 0; i < t.length - 1; i++) out.add(t.slice(i, i + 2));
  return out;
}

/** 从行业 searchKeywords 里为选题挑一个搜索词：优先与 topic.searchKeyword 同义，其次与标题重合度最高 */
export function pickSearchKeyword(topic, industry) {
  const list = (industry?.searchKeywords || []).map((k) => String(k).trim()).filter(Boolean);
  const cand = String(topic?.searchKeyword || '').trim();
  if (cand) {
    const exact = list.find((k) => norm(k) === norm(cand));
    if (exact) return exact;
    const near = list.find((k) => norm(k).includes(norm(cand)) || norm(cand).includes(norm(k)));
    if (near) return near;
  }
  if (!list.length) return cand;
  const titleBi = bigrams(topic?.title || '');
  let best = list[0];
  let bestScore = -1;
  for (const k of list) {
    const kb = bigrams(k);
    let score = 0;
    for (const b of kb) if (titleBi.has(b)) score += 1;
    // 候选词和 topic.searchKeyword 也算一点重合
    if (cand && (norm(k).includes(norm(cand)) || norm(cand).includes(norm(k)))) score += 2;
    if (score > bestScore) {
      bestScore = score;
      best = k;
    }
  }
  return best;
}

function stripFences(s) {
  let t = String(s || '').trim();
  const fence = t.match(/^```(?:md|markdown|text)?\s*\n([\s\S]*?)```$/i);
  if (fence) t = fence[1].trim();
  return t.trim();
}

function pickHook(topic, industry) {
  const structure = topic?.structure || 'opinion';
  const list = industry?.hookFormulas || [];
  const byStructure = list.find((h) => h.structure === structure);
  return byStructure || list[0] || null;
}

export function topicArticlePrompt(topic, industry, {keyword, structure} = {}) {
  const ind = industry || null;
  const kw = keyword || pickSearchKeyword(topic, industry);
  const struct = structure || topic?.structure || 'opinion';
  const structName = STRUCTURES?.[struct]?.label || struct;
  const hook = pickHook(topic, industry);
  const hint = ind?.structureHints?.[struct] || '';
  const recipe = ind?.formatRecipes?.[struct] || '';
  const forbidden = (ind?.forbiddenPositioning || []).join('、');
  const block = industryPromptBlock(ind);
  const L = [];
  L.push(`你是「${ind?.name || 'fcloop 自媒体系统'}」的短视频口播撰稿人。请根据下面这条选题，写一篇可直接拆成分镜的 Markdown 文章原稿（之后会做成竖屏口播视频）。`);
  L.push('');
  L.push('选题：');
  L.push(`- 标题：${topic?.title || ''}`);
  L.push(`- 结构：${struct}（${structName}）${hint ? `——${hint}` : ''}`);
  if (topic?.hotWord) L.push(`- 热点词：${topic.hotWord}`);
  if (topic?.source) L.push(`- 来源：${topic.source}${topic.note ? `（${String(topic.note).replace(/https?:\/\/\S+/g, '').trim()}）` : ''}`);
  if (topic?.painPoint) L.push(`- 痛点：${topic.painPoint}`);
  if (topic?.saveReason) L.push(`- 收藏理由：${topic.saveReason}`);
  if (topic?.hook) L.push(`- 已有钩子：${typeof topic.hook === 'object' ? topic.hook.text || '' : topic.hook}`);
  L.push(`- 搜索词：${kw}`);
  L.push('');
  if (block) {
    L.push(block);
    L.push('');
  }
  L.push('写作要求（必须全部满足）：');
  L.push(`1. 第一行是「# 标题」：不超过 24 个汉字，不用绝对化词，标题里必须原样连续包含搜索词「${kw}」（空格也要一致）。`);
  L.push('2. 正文 460–680 字，只用自然段：不要列表符号、不要编号、不要加粗、不要小标题、不要 emoji。每段 1–3 句完整的话。每句话都要能在正文里连续逐字找到（分镜会原文摘抄）。段落数尽量 9–12 段，每段都能落到一个可视觉化的信息（步骤/数字/对比/清单），避免空泛口号。');
  L.push(`3. 第一段是开头钩子：套用${hook ? `「${hook.name}」公式：${hook.template}${hook.example ? `（示例：${hook.example}）` : ''}` : '一条反常识/痛点反问'}；第一段的第一句（钩子句）本身就必须原样连续包含搜索词「${kw}」，不要只在后面某一句出现。把搜索词自然融进第一句（例如直接套公式时把搜索词放进主语，或用「用${kw}，……」开头），不要重复堆砌同义短语，中文要通顺，不要写成「做AI做自媒体」这类病句，搜索词逐字照抄（含空格）。`);
  L.push(`4. 全文段落顺序就是分镜顺序：按结构「${struct}」从上到下递进展开${recipe ? `；分镜节奏配方：${recipe}` : ''}，不要在段落之间来回跳。总结/定位/结论句只放在最后一段开头（CTA 之前），前面各段只按顺序讲当前步骤，不要把总结句提前穿插到中间段落。`);
  L.push('5. 数字必须真实：只能使用上面行业包/选题里已经出现过的数字，其余不要写数字；不得编造数据、案例、人名、时间或热点细节。');
  L.push(`6. 不用绝对化词（最、第一、100%、绝对、唯一、顶级、万能等）；不写网址、微信、二维码、加群、私信；不把定位说成「${forbidden}」。`);
  if (ind?.positioning) L.push(`7. 定位落到：${ind.positioning}。`);
  if (ind?.cta) L.push(`8. 最后一段原样写：「${ind.cta}」`);
  L.push('9. 只输出 Markdown 原文，不要解释，不要代码块标记。');
  return {prompt: L.join('\n'), keyword: kw, structure: struct};
}

function ensureArticle(raw, {topic, industry, keyword}) {
  let t = stripFences(raw);
  if (!t) throw new Error('选题生成原稿为空');
  const lines = t.split('\n');
  if (!/^#\s+\S/.test(lines[0] || '')) {
    t = `# ${topic?.title || keyword}\n\n${t}`;
  }
  // 标题里没有搜索词（忽略空格）→ 用「关键词｜标题」补上
  const m = /^#\s+(.+)$/m.exec(t.split('\n')[0] || '');
  if (m && keyword && !norm(m[1]).includes(norm(keyword))) {
    const fixed = `${keyword}｜${m[1].trim()}`;
    t = t.replace(/^#\s+.+$/m, `# ${fixed}`);
  }
  // 搜索词规范化：LLM 写「AI做自媒体」时统一成行业搜索词「AI 做自媒体」（空格口径一致）
  if (keyword) {
    const re = new RegExp(
      keyword
        .split('')
        .map((c) => c.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'))
        .join('\\s*'),
      'gi',
    );
    t = t.replace(re, keyword);
  }
  const cta = industry?.cta;
  if (cta && !t.includes(cta)) t = `${t.trim()}\n\n${cta}`;
  return t.trim();
}

/**
 * 选题 → 文章原稿
 * @returns {{article:string, title:string, keyword:string, structure:string, model:string, attempts:number}}
 */
export async function topicToArticle(topic, industry, opts = {}) {
  if (!topic || !String(topic.title || '').trim()) throw new Error('topicToArticle 需要选题（含标题）');
  const {callLLM, maxTokens = 2400, model, timeoutMs = 180000, fetchImpl} = opts;
  const fn = callLLM || callArticleLLM;
  const keyword = pickSearchKeyword(topic, industry);
  const structure = topic.structure || 'opinion';
  const {prompt} = topicArticlePrompt(topic, industry, {keyword, structure});
  let lastErr = null;
  for (let attempt = 1; attempt <= 2; attempt++) {
    const p = attempt === 1 ? prompt : `${prompt}\n\n上一次输出缺少搜索词「${keyword}」或不是 Markdown 原文，请重写并确保第一段原样连续出现「${keyword}」。`;
    const res = await fn(p, {
      ...(model ? {model} : {}),
      ...(timeoutMs ? {timeoutMs} : {}),
      ...(fetchImpl ? {fetchImpl} : {}),
      maxTokens,
      system: '你是短视频口播撰稿人。只输出 Markdown 文章原文（第一行 # 标题），不要代码块，不要解释。',
    });
    try {
      const article = ensureArticle(res?.text || '', {topic, industry, keyword});
      // 搜索词必须出现在第一段（钩子段）里，保证分镜第一幕能原样摘到且不破坏原文顺序
      const paras = article
        .split('\n')
        .slice(1)
        .map((x) => x.trim())
        .filter(Boolean);
      if (keyword && !norm(paras[0] || '').includes(norm(keyword))) throw new Error(`原稿第一段未出现搜索词「${keyword}」`);
      const title = (/^#\s+(.+)$/m.exec(article.split('\n')[0]) || [])[1]?.trim() || String(topic.title);
      return {article, title, keyword, structure, model: res?.model || model || '', attempts: attempt};
    } catch (e) {
      lastErr = e;
    }
  }
  throw lastErr || new Error('选题生成原稿失败');
}
