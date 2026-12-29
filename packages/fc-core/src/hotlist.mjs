// 热点采集 → 行业筛选 → 选题入库（fc topic fetch）
// 源：zhihu / baidu / toutiao / bilibili（公开热榜接口，无需登录）。单源失败不影响其它源。
// 合规红线只做提示（hints 挂在 topic.brief/complianceHints 上，不过滤、不阻断）。
import {addTopic, loadTopics, normalizeTopic, slugId, hashId} from './topics.mjs';
import {industryMatchScore, topicComplianceHints} from './industry.mjs';

const UA = 'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0 Safari/537.36';

export const HOT_SOURCES = {
  zhihu: {
    name: '知乎热榜',
    url: 'https://api.zhihu.com/topstory/hot-lists/total?limit=50',
    parse: parseZhihu,
  },
  baidu: {
    name: '百度热搜',
    url: 'https://top.baidu.com/api/board?platform=wise&tab=realtime',
    parse: parseBaidu,
  },
  toutiao: {
    name: '头条热榜',
    url: 'https://www.toutiao.com/hot-event/hot-board/?origin=toutiao_pc',
    parse: parseToutiao,
  },
  bilibili: {
    name: 'B站排行',
    url: 'https://api.bilibili.com/x/web-interface/ranking/v2?rid=0&type=all',
    parse: parseBilibili,
  },
};

function parseCountText(s) {
  const m = String(s || '').match(/([\d.]+)\s*(万|亿)?/);
  if (!m) return 0;
  const n = parseFloat(m[1]);
  const unit = m[2] === '亿' ? 1e8 : m[2] === '万' ? 1e4 : 1;
  return Math.round(n * unit);
}

export function parseZhihu(json) {
  const arr = Array.isArray(json?.data) ? json.data : [];
  return arr
    .map((x, i) => {
      const t = x?.target || {};
      const title = String(t.title || x?.title || '').trim();
      if (!title) return null;
      const id = t.id ?? t.question?.id;
      const url = t.url || (id ? `https://www.zhihu.com/question/${id}` : '');
      const hotText = String(x?.detail_text || '').trim();
      return {title, url, hotText, hot: parseCountText(hotText), rank: i + 1, label: x?.card_id || ''};
    })
    .filter(Boolean);
}

export function parseBaidu(json) {
  const out = [];
  const cards = Array.isArray(json?.data?.cards) ? json.data.cards : [];
  const seen = new Set();
  const walk = (node) => {
    if (!node) return;
    if (Array.isArray(node)) {
      for (const x of node) walk(x);
      return;
    }
    if (typeof node !== 'object') return;
    if (typeof node.word === 'string' && node.word.trim() && !seen.has(node.word.trim())) {
      const title = node.word.trim();
      seen.add(title);
      const hotText = node.hotScore ? String(node.hotScore) : node.hotTag ? `热度 ${node.hotTag}` : '';
      out.push({
        title,
        url: String(node.url || node.rawUrl || ''),
        hotText,
        hot: parseCountText(hotText) || (node.hotTag ? Number(node.hotTag) || 0 : 0),
        rank: Number(node.index) || out.length + 1,
        label: node.hotTag ? String(node.hotTag) : '',
      });
      return;
    }
    for (const k of ['content', 'children', 'items', 'list']) if (node[k]) walk(node[k]);
  };
  walk(cards);
  out.sort((a, b) => a.rank - b.rank);
  return out.map((x, i) => ({...x, rank: x.rank || i + 1}));
}

export function parseToutiao(json) {
  const arr = Array.isArray(json?.data) ? json.data : [];
  return arr
    .map((x, i) => {
      const title = String(x?.Title || '').trim();
      if (!title) return null;
      return {
        title,
        url: String(x?.Url || ''),
        hotText: x?.HotValue ? `${x.HotValue} 热度` : '',
        hot: Number(x?.HotValue) || 0,
        rank: i + 1,
        label: String(x?.Label || ''),
      };
    })
    .filter(Boolean);
}

export function parseBilibili(json) {
  const arr = Array.isArray(json?.data?.list) ? json.data.list : [];
  return arr
    .map((x, i) => {
      const title = String(x?.title || '').trim();
      if (!title) return null;
      const view = Number(x?.stat?.view) || 0;
      return {
        title,
        url: x?.bvid ? `https://www.bilibili.com/video/${x.bvid}` : String(x?.short_link_v2 || ''),
        hotText: view ? `${view} 播放` : '',
        hot: view,
        rank: i + 1,
        label: String(x?.tname || ''),
      };
    })
    .filter(Boolean);
}

/** 抓单个源；失败抛错（由 collectHotItems 隔离） */
export async function fetchHotSource(source, {timeoutMs = 10000, fetchImpl = fetch} = {}) {
  const def = HOT_SOURCES[source];
  if (!def) throw new Error(`未知热点源 "${source}"，可选: ${Object.keys(HOT_SOURCES).join(', ')}`);
  // B站校验 referer（带别的站 referer 会 403）且无 buvid3 cookie 时偶尔风控（HTTP 200 但 code=-352）；其它源不带
  const headers = {accept: 'application/json,text/plain,*/*', 'user-agent': UA};
  if (source === 'bilibili') {
    headers.referer = 'https://www.bilibili.com/';
    headers.cookie = 'buvid3=0f1e2d3c-4b5a-6789-0abc-def123456789infoc';
  }
  const urls = source === 'bilibili' ? [def.url, 'https://api.bilibili.com/x/web-interface/popular?ps=50&pn=1'] : [def.url];
  let lastErr = null;
  for (const url of urls) {
    const res = await fetchImpl(url, {headers, signal: AbortSignal.timeout(timeoutMs)});
    if (!res.ok) {
      lastErr = new Error(`HTTP ${res.status}`);
      continue;
    }
    const json = await res.json();
    if (json && typeof json.code === 'number' && json.code !== 0 && source === 'bilibili') {
      lastErr = new Error(`B站接口风控 code=${json.code}${json.message ? ` ${json.message}` : ''}`);
      continue;
    }
    const items = def.parse(json).map((x) => ({...x, source}));
    if (!items.length) {
      lastErr = new Error('解析到 0 条（接口结构可能变了）');
      continue;
    }
    return items;
  }
  throw lastErr || new Error('解析到 0 条（接口结构可能变了）');
}

/** 并行抓多源，单源失败隔离 */
export async function collectHotItems({sources = Object.keys(HOT_SOURCES), timeoutMs = 10000, fetchImpl = fetch} = {}) {
  const results = await Promise.allSettled(sources.map((s) => fetchHotSource(s, {timeoutMs, fetchImpl})));
  const items = [];
  const errors = [];
  results.forEach((r, i) => {
    if (r.status === 'fulfilled') items.push(...r.value);
    else errors.push({source: sources[i], error: String(r.reason?.message || r.reason)});
  });
  return {items, errors};
}

/** rank → 热度分（0-100）：第 1 名 100，每名 -1.5，最低 25 */
/** 热点选题的确定性 id：ASCII 标题加标题哈希避免「AI…」类撞车；纯中文标题 slugId 本身即哈希 */
export function hotTopicId(title) {
  const slug = slugId(title);
  const ascii = slug.slice(2);
  const h = hashId(title);
  if (!ascii || /^[0-9a-z]{1,6}$/.test(ascii) && ascii === h) return slug;
  return `${slug}-${h}`;
}

export function hotToHeat(item) {
  const rank = Number(item?.rank) || 50;
  return Math.max(25, Math.min(100, Math.round(100 - (rank - 1) * 1.5)));
}

/** 根据标题猜测结构（仅启发式，后续可被 LLM 扩写覆盖） */
export function guessStructure(title, industry) {
  const s = String(title || '');
  if (/如何看待|怎么看待|意味着什么|为什么|凭什么|到底|观点|争议|热议|回应|是否/.test(s)) return 'opinion';
  if (/教程|怎么|如何|步骤|方法|流程|攻略|入门|指南/.test(s)) return 'sop';
  if (/实测|测评|体验|案例|我用|亲测|试了|对比/.test(s)) return 'case';
  if (/别|避坑|踩坑|千万别|不要|警告|小心|误区/.test(s)) return 'pitfall';
  if (/不是|其实|真相|以为|误解|谣言|辟谣/.test(s)) return 'debunk';
  if (/数据|报告|发布|宣布|新规|政策|新功能|上线|更新|融资|增长|\d+%|营收|排行/.test(s)) return 'data';
  const structs = industry?.structures || {};
  const best = Object.entries(structs).sort((a, b) => b[1] - a[1])[0];
  return best ? best[0] : 'opinion';
}

/** 按行业关键词筛选（保留匹配到的；不匹配的丢弃），并算行业分 */
export function filterByIndustry(items, industry) {
  const matched = [];
  const skipped = [];
  for (const it of items) {
    // 只按标题匹配（分区名/标签如 B站「AI」分区太泛，会把无关视频带进来）
    const m = industryMatchScore({title: it.title}, industry);
    if (m.score > 0) matched.push({...it, matchScore: m.score, matchHits: m.hits, strongHits: m.strongHits});
    else skipped.push(it);
  }
  return {matched, skipped};
}

/** 热点条目 → 选题候选（默认只做「热点+行业词」的拼接标题，可读但偏机械；--expand 用 LLM 改写） */
export function hotToTopic(item, industry, {now} = {}) {
  const title = String(item.title || '').trim();
  const hits = item.matchHits || [];
  const strong = item.strongHits || [];
  const firstSearch = hits.find((h) => (industry?.searchKeywords || []).some((k) => k.toLowerCase() === String(h).toLowerCase() || k.toLowerCase().includes(String(h).toLowerCase())));
  const sourceName = HOT_SOURCES[item.source]?.name || item.source;
  const topic = {
    title,
    structure: guessStructure(title, industry),
    heat: hotToHeat(item),
    hotWord: strong[0] || hits[0] || '',
    searchKeyword: firstSearch || hits[0] || '',
    source: sourceName,
    note: `${sourceName} 第 ${item.rank} 名${item.hotText ? `（${item.hotText}）` : ''}${item.url ? ` ${item.url}` : ''}`,
    tags: [industry?.id, item.source, ...hits.slice(0, 6)].filter(Boolean),
    createdAt: now,
    matchScore: item.matchScore ?? 0,
  };
  if (industry?.cta) topic.cta = industry.cta;
  return topic;
}

const EXPAND_SYSTEM = '你是短视频选题编导。只输出一个 JSON 对象，不要 markdown 代码块，不要解释文字。';

/** 可选：用 LLM 把一条热点改写成「借势行业」的选题（钩子/标题/结构/受众/痛点/搜索词） */
export async function expandHotTopic(item, industry, {callLLM, maxTokens = 1200} = {}) {
  const fn = callLLM || (await import('./article.mjs')).callArticleLLM;
  const {extractJson} = await import('./article.mjs');
  const prompt = [
    `你是「${industry?.name || ''}」行业的短视频选题编导。定位：${industry?.positioning || ''}；目标人群：${industry?.audience || ''}。`,
    `下面是今天的热榜条目（来源 ${item.source} 第 ${item.rank} 名）：`,
    `标题：${item.title}${item.hotText ? `（${item.hotText}）` : ''}`,
    '',
    '请把它改写成一条「借势这个热点、但不硬蹭」的本行业选题（如果热点与本行业无关，就只借它的情绪/认知点，不要硬扯）。',
    '要求：',
    '- 数字必须真实：不得编造播放量/粉丝数/百分比等任何数据，没有真实数据就不写数字。',
    '- 不用绝对化词（最/第一/100%/绝对/唯一）。不站外导流（不放网址/微信/二维码）。',
    '- 不把定位说成「一键成片工具/文章转视频」。',
    `- 钩子参考行业公式：${(industry?.hookFormulas || []).map((h) => `[${h.name}] ${h.template}`).join('；')}`,
    `- 结构从这些里选：${Object.keys(industry?.structures || {opinion: 1}).join(', ')}`,
    `- 搜索词优先从这些里选：${(industry?.searchKeywords || []).join('、')}`,
    '',
    '只输出 JSON：{"title":"…","structure":"…","hook":"…","audience":"…","painPoint":"…","searchKeyword":"…","saveReason":"…","hotWord":"…"}',
  ].join('\n');
  const {text} = await fn(prompt, {maxTokens, system: EXPAND_SYSTEM});
  const j = extractJson(text) || {};
  const out = {};
  for (const k of ['title', 'structure', 'hook', 'audience', 'painPoint', 'searchKeyword', 'saveReason', 'hotWord']) {
    if (typeof j[k] === 'string' && j[k].trim()) out[k] = j[k].trim();
  }
  return out;
}

/**
 * 一条龙：抓热点 → 按行业筛选 → 生成选题 → 写入选题库（同 id 自动合并更新）
 * @returns {{sources:object[], errors:object[], total:number, matched:number, topics:object[], added:number, updated:number, hints:object[]}}
 */
export async function fetchTopics({
  industry,
  sources,
  limit = 0,
  minMatch = 8,
  timeoutMs = 10000,
  fetchImpl = fetch,
  expand = false,
  maxExpand = 5,
  callLLM,
  dryRun = false,
  now,
} = {}) {
  const srcs = (sources && sources.length ? sources : industry?.hotSources || Object.keys(HOT_SOURCES)).filter((s) => HOT_SOURCES[s]);
  const {items, errors} = await collectHotItems({sources: srcs, timeoutMs, fetchImpl});
  const {matched} = filterByIndustry(items, industry);
  let pool = matched.filter((x) => x.matchScore >= Number(minMatch || 0)).sort((a, b) => b.matchScore - a.matchScore || b.heat - a.heat);
  if (limit > 0) pool = pool.slice(0, limit);

  const topics = [];
  const hints = [];
  let added = 0;
  let updated = 0;
  const existingIds = new Set(loadTopics().topics.map((t) => t.id));
  let expanded = 0;
  for (const it of pool) {
    let topic = hotToTopic(it, industry, {now});
    // 确定性 id（按标题）：重复抓取同一热点 → 合并更新而非重复新增
    topic.id = hotTopicId(topic.title);
    if (expand && expanded < maxExpand) {
      try {
        const ex = await expandHotTopic(it, industry, {callLLM});
        topic = {...topic, ...ex};
        topic.tags = [...new Set([...(topic.tags || []), ...(ex.structure ? [ex.structure] : [])])];
        expanded += 1;
      } catch (e) {
        errors.push({source: it.source, error: `expand: ${e.message}`});
      }
    }
    const h = topicComplianceHints(topic, industry);
    if (h.length) hints.push({title: topic.title, hints: h});
    if (!dryRun) {
      const existed = existingIds.has(topic.id);
      const r = addTopic(topic, {update: true});
      if (r.updated) updated += 1;
      else added += 1;
      existingIds.add(r.topic.id);
      topics.push(r.topic);
    } else {
      // dry 也给个稳定 id，方便预览（不写盘）
      const nt = normalizeTopic(topic, {existingIds, ...(now ? {now} : {})});
      existingIds.add(nt.id);
      topics.push(nt);
    }
  }
  return {
    sources: srcs.map((s) => ({id: s, name: HOT_SOURCES[s].name})),
    errors,
    total: items.length,
    matched: matched.length,
    topics,
    added,
    updated,
    hints,
  };
}
