// article（文章文本）→ brief（LLM 生成分镜 beats）→ 可选写入工程
import fs from 'node:fs';
import path from 'node:path';
import {articlePromptTemplate, briefToSpec, renderPromptTemplate} from '../../fc-brain/src/index.mjs';
import {briefProject} from './brief.mjs';
import {ensureDir, writeJson} from '../pipeline/common.mjs';
import {makeAttempt, writeAttempts} from './attempts.mjs';

/** 账号固定项：brand/voice/rate/disclosure/series/封面落款；LLM 只负责文章内容，其余一律这里合并（可用 --defaults 覆盖） */
export const ARTICLE_DEFAULTS = {
  orientation: 'vertical',
  theme: 'dark',
  style: '观点拆解 · 口播',
  brand: {name: '', tagline: '', footer: ''},
  voice: 'zh-CN-YunjianNeural',
  rate: '+12%',
  disclosure: {marketing: true, ai: true},
  series: {name: '文章变视频 · AI 实验', episode: 'S01E01', next: '再拿一篇文章，全交给 AI', collection: 'AI 出片实验'},
  cover: {footerA: 'AI 全流程出片 ——', footerB: '想学 AI 出片，关注我', footerSub: ''},
  captions: {emphasis: ['AI']},
};

/** 从 LLM 文本里取 JSON 对象：容忍 ```json 代码块、前后解释文字；括号配对时跳过字符串 */
export function extractJson(text) {
  let s = String(text || '').trim();
  if (!s) throw new Error('LLM 输出为空');
  const fence = s.match(/```(?:json)?\s*([\s\S]*?)```/i);
  if (fence) s = fence[1].trim();
  try {
    return JSON.parse(s);
  } catch {}
  const start = s.indexOf('{');
  if (start < 0) throw new Error('LLM 输出里没有 JSON 对象');
  let depth = 0;
  let inStr = false;
  let esc = false;
  for (let i = start; i < s.length; i++) {
    const ch = s[i];
    if (inStr) {
      if (esc) esc = false;
      else if (ch === '\\') esc = true;
      else if (ch === '"') inStr = false;
      continue;
    }
    if (ch === '"') inStr = true;
    else if (ch === '{') depth++;
    else if (ch === '}') {
      depth--;
      if (depth === 0) {
        const sub = s.slice(start, i + 1);
        try {
          return JSON.parse(sub);
        } catch (e) {
          throw new Error(`LLM 输出不是合法 JSON: ${e.message}`);
        }
      }
    }
  }
  throw new Error('LLM 输出 JSON 不完整（括号未闭合）');
}

/** 调 Anthropic 兼容 Messages API（本机默认 DeepSeek: ANTHROPIC_BASE_URL=https://api.deepseek.com/anthropic） */
export async function callArticleLLM(prompt, {model, maxTokens = 16384, timeoutMs = 180000, fetchImpl = fetch, system = '你是严谨的短视频分镜编导。只输出一个 JSON 对象，不要 markdown 代码块，不要解释文字。'} = {}) {
  const base = String(process.env.FC_ARTICLE_BASE_URL || process.env.ANTHROPIC_BASE_URL || 'https://api.anthropic.com').replace(/\/+$/, '');
  const token = process.env.FC_ARTICLE_API_KEY || process.env.ANTHROPIC_AUTH_TOKEN || process.env.ANTHROPIC_API_KEY || process.env.DEEPSEEK_API_KEY || '';
  const m = model || process.env.FC_ARTICLE_MODEL || process.env.ANTHROPIC_MODEL || 'claude-sonnet-5';
  if (!token) throw new Error('缺少 LLM 凭据：设置 FC_ARTICLE_API_KEY 或 ANTHROPIC_AUTH_TOKEN（端点用 FC_ARTICLE_BASE_URL / ANTHROPIC_BASE_URL）');
  const url = `${base}/v1/messages`;
  const body = {
    model: m,
    max_tokens: maxTokens,
    system,
    messages: [{role: 'user', content: prompt}],
    // 长文逐条照抄原文时输出 JSON 很长，默认关思考避免 thinking 把 max_tokens 吃光
    ...(String(process.env.FC_ARTICLE_THINKING || '') === '1' ? {} : {thinking: {type: 'disabled'}}),
  };
  let res;
  try {
    res = await fetchImpl(url, {
      method: 'POST',
      headers: {'content-type': 'application/json', 'x-api-key': token, 'anthropic-version': '2023-06-01'},
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(timeoutMs),
    });
  } catch (e) {
    throw new Error(`LLM 请求失败（${url}）: ${e.message}`);
  }
  const rawText = await res.text();
  if (!res.ok) throw new Error(`LLM 请求失败 HTTP ${res.status}（${url}）: ${rawText.slice(0, 500)}`);
  let data;
  try {
    data = JSON.parse(rawText);
  } catch (e) {
    throw new Error(`LLM 响应不是 JSON: ${e.message}`);
  }
  const blocks = Array.isArray(data.content) ? data.content : [];
  const text = blocks.filter((b) => b && b.type === 'text' && typeof b.text === 'string').map((b) => b.text).join('\n').trim();
  if (!text) throw new Error(`LLM 没有返回文本（stop_reason=${data.stop_reason || '?'}）：${rawText.slice(0, 300)}`);
  if (data.stop_reason === 'max_tokens') throw new Error('LLM 输出被 max_tokens 截断，请加大 --maxTokens 或缩短文章');
  return {text, model: data.model || m, usage: data.usage || null, stopReason: data.stop_reason || null};
}

const STRUCTURE_TAG = {opinion: '观点', debunk: '反常识', case: '案例拆解', pitfall: '避坑', sop: '流程', data: '数据', counter: '观点交锋'};
const PUBLISH_BANNED = /https?:\/\/|www\.|加微信|微信号|二维码|点击链接|私信领|全网第一|销量第一|排名第一|第一品牌|NO\.?1|顶级|极品|国家级|世界级|唯一|绝对|永久|万能|包治|根治|100%|百分百|稳赚|躺赚|零风险|保本|必涨|包过/i;

/** 确定性兜底：LLM 没给 publish 时用 brief 字段拼发布文案（不编事实，可直接过合规） */
export function derivePublish(brief) {
  const b = brief || {};
  const kw = String(b.searchKeyword ?? b.search?.keyword ?? '').trim();
  const title = String(b.title || kw || '未命名作品').trim();
  const saveReason = String(b.saveReason || '').trim();
  const topic = kw || title;
  const description = `关于「${topic}」：${saveReason || '把文章里的关键事实拆成一条短视频'}。这条视频的口播、字幕、分镜和封面全程由 AI 生成，想学 AI 出片就关注。`;
  const tag = (s) => '#' + String(s || '').replace(/^#+/, '').replace(/[\s#]+/g, '');
  const hashtags = [...new Set([kw && tag(kw), '#AI出片', '#AI生成', `#${STRUCTURE_TAG[b.structure] || '观点'}`].filter((h) => h && h.length > 1))].slice(0, 8);
  return {
    titles: [title],
    description,
    hashtags,
    pinnedComment: '觉得有用先收藏，照着做；想学 AI 出片，点个关注。',
    declaration: '本视频画面与配音由 AI 生成，发布时请在平台勾选「内容由 AI 生成」声明；含品牌/引导内容同时勾选「含有营销信息」。',
  };
}

/** 规范化 publish（标题第一个强制=作品标题；话题补 # 去重；缺省字段走 derivePublish 兜底） */
export function normalizePublish(raw, brief) {
  const base = derivePublish(brief);
  const p = raw && typeof raw === 'object' && !Array.isArray(raw) ? raw : {};
  const title = String(brief?.title || base.titles[0]).trim();
  const rawTitles = Array.isArray(p.titles) ? p.titles.map((t) => String(t).trim()).filter(Boolean) : [];
  const titles = [title, ...rawTitles.filter((t) => t !== title)].slice(0, 4);
  const description = String(p.description || '').trim() || base.description;
  const normTag = (h) => '#' + String(h || '').trim().replace(/^#+/, '');
  const rawTags = Array.isArray(p.hashtags) ? p.hashtags.map(normTag) : [];
  const hashtags = [...new Set([...rawTags, ...base.hashtags].map(normTag).filter((h) => h.length > 1))].slice(0, 8);
  const pinnedComment = String(p.pinnedComment || '').trim() || base.pinnedComment;
  return {titles, description, hashtags, pinnedComment, declaration: base.declaration};
}

/** publish 合规校验（与 qc 规则同源；不通过则 articleToBrief 带原因重试） */
export function checkPublish(publish) {
  const errs = [];
  if (!publish || typeof publish !== 'object') return ['缺少 publish（发布文案：titles/description/hashtags/pinnedComment）'];
  const desc = String(publish.description || '').trim();
  if (desc.length < 20 || desc.length > 300) errs.push(`publish.description 需 20-300 字（当前 ${desc.length} 字）`);
  if (!/AI/i.test(desc)) errs.push('publish.description 必须明示 AI 生成（含「AI」）');
  const ht = Array.isArray(publish.hashtags) ? publish.hashtags : [];
  if (ht.length < 2 || ht.length > 10) errs.push(`publish.hashtags 需要 2-10 个话题（当前 ${ht.length} 个）`);
  for (const h of ht) if (!/^#\S+$/.test(String(h))) errs.push(`publish.hashtags 每项必须是 # 开头且不含空白: 「${h}」`);
  const texts = [desc, ...(Array.isArray(publish.titles) ? publish.titles : []), String(publish.pinnedComment || '')];
  for (const s of texts) {
    const m = PUBLISH_BANNED.exec(String(s || ''));
    if (m) errs.push(`publish 含违规/导流用语「${m[0]}」: ${String(s).slice(0, 30)}`);
  }
  return errs;
}

/** 合并固定项（brand/voice/rate/disclosure/series/cover 落款），关键词派生 footer；不改动文章内容字段 */
export function applyArticleDefaults(raw, {orientation, defaults = {}, source = ''} = {}) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) throw new Error('brief 不是 JSON 对象');
  const d = {...ARTICLE_DEFAULTS, ...defaults};
  const ori = orientation || raw.orientation || d.orientation || 'vertical';
  if (!['vertical', 'horizontal'].includes(ori)) throw new Error(`未知 orientation "${ori}"，可选: vertical, horizontal`);
  const brief = {...raw, orientation: ori};
  brief.theme = brief.theme || d.theme;
  brief.style = brief.style || d.style;
  brief.brand = {...(d.brand || {})};
  brief.voice = raw.voice || d.voice;
  brief.rate = raw.rate || d.rate;
  brief.disclosure = {...(d.disclosure || {}), ...(raw.disclosure || {})};
  brief.series = {...(d.series || {}), ...(raw.series || {})};
  const kw = String(brief.searchKeyword || '').trim();
  brief.cover = {...(d.cover || {}), ...(raw.cover || {})};
  // 品牌为空时不再派生「抖音搜索」落款（避免空品牌仍带品牌营销尾巴）；显式给了品牌或用 --defaults 配了才派生
  if (brief.brand.name) {
    if (!brief.brand.footer && kw) brief.brand.footer = `抖音搜索「${kw}」`;
    if (!brief.cover.footerSub && kw) brief.cover.footerSub = `抖音搜索「${kw}」`;
  }
  const baseEm = Array.isArray(d.captions?.emphasis) ? d.captions.emphasis : [];
  const rawEm = Array.isArray(raw.captions?.emphasis) ? raw.captions.emphasis : [];
  brief.captions = {...(d.captions || {}), ...(raw.captions || {}), emphasis: [...new Set([...baseEm, ...rawEm])]};
  // 搜索词必须进字幕高亮（QC 硬规则），LLM 漏了由引擎兜底补上
  if (kw && !brief.captions.emphasis.some((w) => String(w).includes(kw) || kw.includes(String(w)))) brief.captions.emphasis.push(kw);
  if (Array.isArray(brief.evidence)) {
    brief.evidence = brief.evidence.map((e) => {
      if (typeof e === 'string') return e.includes('｜') || !source ? e : `${e}｜${source}`;
      if (e && typeof e === 'object' && !e.source && source) return {...e, source};
      return e;
    });
  }
  if (Array.isArray(brief.beats)) {
    for (const b of brief.beats) {
      if (b && typeof b === 'object' && !b.text && typeof b.speech === 'string') b.text = b.speech;
    }
  }
  brief.publish = normalizePublish(raw.publish, brief);
  return brief;
}

function verbatimNorm(s) {
  return String(s || '')
    .replace(/\[\[[a-z]+\|([^\]]+)\]\]/gi, '$1')
    .replace(/[*_`#>]/g, '')
    .replace(/\s+/g, '')
    .replace(/[，,。.！!？?；;：:、（）()「」『』“”"'‘’《》【】—\-…·~～]/g, '');
}

/**
 * 原文忠实度校验：除结尾 Cta 外，beats[].text 必须逐字摘自原文（可整句照抄/按原文顺序拼接/删整句，
 * 不许改写、缩写、概括、换词、增删数字或序号）；docQuote 引文与 docTerminal lines 也要能在原文找到。
 * 防止 LLM 把「十个原因」改写成「4个坑」之类的篡改。
 */
export function checkArticleVerbatim(brief, article) {
  const art = verbatimNorm(article);
  const errs = [];
  if (!art) return errs;
  const beats = Array.isArray(brief?.beats) ? brief.beats : [];
  const ori = brief?.orientation || 'vertical';
  const ctaScene = ori === 'horizontal' ? 'HCta' : 'Cta';
  let cursor = 0;
  const segsOf = (raw) => String(raw || '').split(/[。！!？?；;\n]+/).map(verbatimNorm).filter((s) => s.length >= 2);
  beats.forEach((b, i) => {
    // Cta 与自动补的收藏终卡 SaveCard/HSaveCard 不是原文摘录，豁免
    if (!b || b.scene === ctaScene || b.scene === 'SaveCard' || b.scene === 'HSaveCard') return;
    const where = `第 ${i + 1} 个 beat（${b.id || b.scene}）口播`;
    for (const seg of segsOf(b.text)) {
      ctx: {
        const at = art.indexOf(seg, cursor);
        if (at >= 0) {
          cursor = at + seg.length;
          break ctx;
        }
        const anywhere = art.indexOf(seg);
        if (anywhere >= 0) {
          errs.push(`${where}顺序与原文不一致：原文中「${seg.slice(0, 30)}」在更前面，不得调换顺序`);
          cursor = anywhere + seg.length;
        } else {
          errs.push(`${where}必须逐字摘自原文，不得改写/缩写/概括/换词/增删数字序号：原文找不到「${seg.slice(0, 30)}」`);
        }
      }
    }
    // 画面按关键词切镜：kw 必须是本段口播里的原样连续词，且能单独落在一条字幕里（≤11 字、不含标点）
    const p = b.props || {};
    let kws = [];
    if (['Checklist', 'PointsImage', 'Recap'].includes(b.scene)) kws = (Array.isArray(p.items) ? p.items : []).map((it) => it?.kw).filter(Boolean);
    else if (b.scene === 'Compare') kws = [p.left?.kw, p.right?.kw].filter(Boolean);
    else if (b.scene === 'StatNumber' && p.kw) kws = [p.kw];
    const textNorm = verbatimNorm(b.text);
    const kwUnits = (s) => [...String(s)].reduce((a, c) => a + (/[一-鿿]/.test(c) ? 1 : 0.55), 0);
    for (const kw of kws) {
      const k = String(kw).trim();
      if (/[\s，,。.！!？?；;：:、（）()「」『』“”"'‘’《》【】—\-…·~～]/.test(k)) {
        errs.push(`beat ${b.id || b.scene} 的 kw「${k}」不能含标点/空格（字幕会按标点切分，找不到这个词）`);
      } else if (kwUnits(k) > 11) {
        errs.push(`beat ${b.id || b.scene} 的 kw「${k}」太长（${kwUnits(k)} 字 > 11），字幕一行放不下会切不到`);
      } else if (!textNorm.includes(verbatimNorm(k))) {
        errs.push(`beat ${b.id || b.scene} 的 kw「${k}」必须原样出现在本段口播 text 里（画面按字幕里的词切换）`);
      }
    }
  });
  const shots = brief?.docreel?.shots;
  if (Array.isArray(shots)) {
    const checkFrag = (raw, where) => {
      for (const seg of segsOf(raw)) {
        if (!art.includes(seg)) errs.push(`${where}必须摘自原文原句/原词：原文找不到「${seg.slice(0, 30)}」`);
      }
    };
    shots.forEach((sh, i) => {
      if (!sh || typeof sh !== 'object') return;
      if (sh.type === 'docQuote') {
        checkFrag(sh.props?.line1, `docreel.shots[${i}].line1`);
        checkFrag(sh.props?.line2hl, `docreel.shots[${i}].line2hl`);
      } else if (sh.type === 'docTerminal') {
        (Array.isArray(sh.props?.lines) ? sh.props.lines : []).forEach((l, j) => checkFrag(typeof l === 'string' ? l : l?.text, `docreel.shots[${i}].lines[${j}]`));
      }
    });
  }
  return errs;
}

/** 账号规则校验（比 briefToSpec 更严）：必写 beats、结尾 CTA 镜明示 AI + 关注、无素材不许用媒体场景 */
export function checkAccountBrief(brief, {allowMedia = false} = {}) {
  const errs = [];
  const ori = brief.orientation || 'vertical';
  const beats = Array.isArray(brief.beats) ? brief.beats : [];
  if (!beats.length) errs.push('必须用 beats 分镜数组输出（不要用 hook/points 旧字段）');
  const ctaScene = ori === 'horizontal' ? 'HCta' : 'Cta';
  const cta = beats.find((b) => b && b.scene === ctaScene);
  if (beats.length && !cta) errs.push(`beats 里必须有 ${ctaScene} 结尾镜（明示 AI 生成 + 「想学 AI 出片，关注我」CTA）`);
  if (cta) {
    const txt = `${cta.text || ''} ${JSON.stringify(cta.props || {})}`;
    if (!/AI/i.test(txt)) errs.push(`${ctaScene} 必须明示这是 AI 生成（text 或 props 含「AI」）`);
    if (!/关注/.test(txt)) errs.push(`${ctaScene} 必须包含「关注」引导（想学 AI 出片，关注我）`);
  }
  if (!allowMedia) {
    const media = beats.filter((b) => b && (b.scene === 'Broll' || b.scene === 'PointsImage'));
    if (media.length) errs.push(`未指定 --allowMedia 时不能用素材场景: ${[...new Set(media.map((b) => b.scene))].join(', ')}（工程里没有素材）`);
  }
  // 搜索词（SEO）硬规则，和 fc qc 的阻断项保持一致：提前在生成阶段拦住
  const kw = String(brief.searchKeyword ?? brief.search?.keyword ?? '').trim();
  if (kw && beats.length) {
    const title = String(brief.title || '');
    if (!title.includes(kw)) errs.push(`title 必须原样包含 searchKeyword「${kw}」（当前: ${title || '空'}）`);
    const first = beats[0] || {};
    const p = first.props && typeof first.props === 'object' ? first.props : {};
    const propText = [
      p.title,
      p.sub,
      ...(Array.isArray(p.titleLines) ? p.titleLines.map((l) => (typeof l === 'string' ? l : l?.text || '')) : []),
      ...(Array.isArray(p.lines) ? p.lines.map((l) => (typeof l === 'string' ? l : l?.text || l?.t || '')) : []),
    ].filter(Boolean).join(' ');
    const firstText = [first.text, propText].filter(Boolean).join(' ');
    const coverText = (Array.isArray(brief.cover?.lines) ? brief.cover.lines : []).map((l) => (typeof l === 'string' ? l : l?.text || '')).join(' ');
    if (!`${coverText} ${firstText}`.includes(kw)) errs.push(`searchKeyword「${kw}」必须原样连续出现在 cover.lines 或第一个 beat 的 text/props（当前 cover: ${coverText || '空'}；首屏: ${firstText.slice(0, 60) || '空'}）`);
    const em = Array.isArray(brief.captions?.emphasis) ? brief.captions.emphasis.map(String) : [];
    if (!em.some((w) => w.includes(kw) || kw.includes(w))) errs.push(`captions.emphasis 必须包含 searchKeyword「${kw}」（或含它的词）`);
  }
  if (brief.publish !== undefined) errs.push(...checkPublish(brief.publish));
  return errs;
}

/** 文章 → 校验通过的 brief（LLM 输出不合法时带错误原因重试） */
export async function articleToBrief(article, opts = {}) {
  const text = String(article || '').trim();
  if (!text) throw new Error('文章内容为空');
  const {
    orientation,
    source = '',
    title = '',
    defaults = {},
    model,
    maxTokens = 16384,
    timeoutMs = 180000,
    maxAttempts = 3,
    allowMedia = false,
    log: logFn = () => {},
    fetchImpl = fetch,
  } = opts;
  const d = {...ARTICLE_DEFAULTS, ...defaults};
  const ori = orientation || d.orientation || 'vertical';
  if (!['vertical', 'horizontal'].includes(ori)) throw new Error(`未知 orientation "${ori}"，可选: vertical, horizontal`);
  const tplGiven = opts.template === true ? '' : String(opts.template || '').trim();
  const template = tplGiven || (ori === 'vertical' ? 'vertical-doc' : '');
  if (template === 'vertical-doc' && ori !== 'vertical') throw new Error('模板 vertical-doc 只支持竖屏（文章直出请用 vertical，或去掉 --template）');
  const basePrompt = articlePromptTemplate({article: text, orientation: ori, source, title, template});
  let prompt = basePrompt;
  let lastErr = null;
  let usage = null;
  let usedModel = model || null;
  const attemptsLog = [];
  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
    logFn(`调用 LLM 生成 brief（第 ${attempt}/${maxAttempts} 次）…`);
    let res;
    try {
      res = await callArticleLLM(prompt, {model, maxTokens, timeoutMs, fetchImpl});
    } catch (e) {
      attemptsLog.push(makeAttempt({kind: 'brief', attempt, model: usedModel, prompt, validationErrors: [e.message], error: e.message, ok: false}));
      e.attemptsLog = attemptsLog;
      throw e;
    }
    usage = res.usage;
    usedModel = res.model;
    let brief = null;
    let errs = [];
    let parsed = null;
    try {
      const raw = extractJson(res.text);
      parsed = raw;
      brief = applyArticleDefaults(raw, {orientation: ori, defaults, source});
      // 文档流镜头由引擎按 beats 逐条生成（docreelFromBeats），不采用 LLM 给的 docreel：
      // LLM 容易只写几个跨大段的总镜头，导致整片画面长时间静止；旧 brief 里的 docreel 一律丢弃
      delete brief.docreel;
      if (title) {
        // --title 指定后强制采用（同名旧片去重 / 人工定标题）
        brief.title = title;
        brief.search = {...(brief.search || {}), title};
        brief.publish = normalizePublish(brief.publish, brief);
      }
      errs = checkAccountBrief(brief, {allowMedia});
      if (!errs.length) errs = checkArticleVerbatim(brief, text);
      if (!errs.length) briefToSpec(brief, {orientation: ori, template});
    } catch (e) {
      errs = [e.message];
    }
    if (!errs.length) {
      attemptsLog.push(makeAttempt({kind: 'brief', attempt, model: res.model, prompt, response: res.text, parsed, validationErrors: [], usage: res.usage, stopReason: res.stopReason, ok: true}));
      return {brief, template, attempts: attempt, model: usedModel, usage, prompt: basePrompt, attemptsLog};
    }
    lastErr = new Error(`LLM 生成的 brief 未通过校验（共试 ${attempt} 次）:\n  - ${errs.join('\n  - ')}`);
    attemptsLog.push(makeAttempt({kind: 'brief', attempt, model: res.model, prompt, response: res.text, parsed, validationErrors: errs, error: lastErr.message, usage: res.usage, stopReason: res.stopReason, ok: false}));
    logFn(`第 ${attempt} 次未通过: ${errs.join(' | ')}`);
    prompt = `${basePrompt}${renderPromptTemplate('repair-brief.txt', {ERRORS: errs.join('\n- ')})}`;
  }
  if (lastErr) lastErr.attemptsLog = attemptsLog;
  throw lastErr;
}

/** 文章 → brief → 写入工程（工程不存在自动 fc new；与 fc brief --from 等价） */
export async function articleToProject(projectDir, article, opts = {}) {
  const res = await articleToBrief(article, opts);
  const project = await briefProject(projectDir, res.brief, {orientation: res.brief.orientation, template: res.template, dry: !!opts.dry});
  if (!opts.dry && res.brief.publish) {
    writeJson(path.join(path.resolve(projectDir), 'scripts', 'publish.json'), res.brief.publish);
  }
  let attempts = null;
  if (!opts.dry && Array.isArray(res.attemptsLog) && res.attemptsLog.length) {
    attempts = writeAttempts(path.resolve(projectDir), {attemptsLog: res.attemptsLog, meta: {title: res.brief?.title || null, engine: 'v2', template: res.template, model: res.model || null}});
  }
  return {...res, project, ...(attempts ? {attemptsRecord: {runId: attempts.runId, index: attempts.index, files: attempts.files.map((f) => path.relative(path.resolve(projectDir), f))}} : {})};
}

/** 把 brief 写到文件（自动建目录） */
export function writeBriefFile(file, brief) {
  const out = path.resolve(file);
  ensureDir(path.dirname(out));
  writeJson(out, brief);
  return out;
}

export function readArticleFile(file) {
  if (file === '-') return fs.readFileSync(0, 'utf8');
  const abs = path.resolve(String(file));
  if (!fs.existsSync(abs)) throw new Error(`找不到文章文件: ${abs}`);
  return fs.readFileSync(abs, 'utf8');
}
