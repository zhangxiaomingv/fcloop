// FC Pipeline v2 — 语义匹配内核（纯函数，无网络）：镜头意图 → 候选素材打分/排序
// 素材引用形如 {intent: "办公室里的人", keywords?: [...], provider?: "pexels"|"coverr"|"mixkit"|"commons"|"local"|"ai"|[...],
//             threshold?: 0.3, fallback?: "none"|"keyword", query?: "...", candidates?: [...]}；也接受纯字符串意图

export const DEFAULT_THRESHOLD = 0.3;

/** 常见语义同义词组：query token 命中组内任意词即视为命中 */
const SYNONYM_GROUPS = [
  ['效率', '时间管理', '时间', '拖延', '高效', 'todo', '待办', '计划', '日程', '清单'],
  ['清单', '列表', 'list', 'checklist', 'todo', '待办', '勾选'],
  ['ai', '人工智能', '智能', '大模型', 'chatgpt', '自动', '自动化', '生成', '机器人', 'robot'],
  ['视频', '出片', '成片', '剪辑', '镜头', '拍摄', '影片', 'video', 'film', 'movie', '剪辑软件'],
  ['电脑', '笔记本', 'laptop', '键盘', '键盘', '办公', '桌面', '屏幕', 'computer', 'desk', 'office', '工作'],
  ['写作', '文字', '文案', '文章', '笔', '纸', '笔记本', 'writing', 'text', 'paper', '文档'],
  ['学习', '读书', '书', '阅读', '知识', '课程', 'study', 'book', 'learn', '笔记'],
  ['钱', '金钱', '收入', '赚钱', '财务', '投资', '股票', 'money', 'finance', 'cash', '金币', '财经'],
  ['增长', '流量', '涨粉', '粉丝', '曝光', '数据', 'growth', 'data', '统计', '图表', '趋势'],
  ['团队', '会议', '合作', '讨论', '同事', 'meeting', 'team', 'people', '人群', '人物'],
  ['失败', '错误', '坑', '风险', '警告', '问题', 'fail', 'error', 'risk', 'warning', '注意'],
  ['成功', '目标', '达成', '胜利', '奖', '第一', 'success', 'win', 'goal', '奖杯', 'trophy'],
  ['步骤', '流程', '方法', '教程', '操作', 'step', 'process', 'how to', '指南'],
  ['手机', '移动', 'app', '应用', '屏幕', 'phone', 'mobile', 'smartphone'],
  ['城市', '街道', '建筑', '楼', '通勤', 'city', 'street', 'building', '天桥', '马路'],
  ['自然', '风景', '山', '海', '天空', '树', '森林', 'nature', 'mountain', 'sea', 'sky', 'tree', 'forest', 'sunrise', 'sunset'],
  ['咖啡', '喝茶', '休息', '放松', 'coffee', 'rest', 'relax', 'cafe', '杯子'],
  ['钱包装', '钱包', '购物', '消费', 'shopping', '消费', '支付'],
  ['测试', '实验', '数据', '指标', 'meter', 'chart', 'graph', '统计', '测量'],
  ['检查', '审核', '核对', '放大镜', '勾', 'check', 'verify', 'audit', 'magnifier', '审查'],
  ['开始', '启动', '按钮', '开关', 'start', 'play', 'switch', 'button'],
  ['时间', '时钟', '钟表', '倒计时', 'clock', 'timer', 'watch', 'hourglass', '沙漏'],
];

const SYN_INDEX = new Map();
for (const group of SYNONYM_GROUPS) {
  for (const w of group) {
    const k = w.toLowerCase();
    if (!SYN_INDEX.has(k)) SYN_INDEX.set(k, new Set());
    for (const x of group) SYN_INDEX.get(k).add(x.toLowerCase());
  }
}

function normText(s) {
  return String(s ?? '')
    .toLowerCase()
    .replace(/[\u0000-\u001f]/g, ' ')
    .replace(/[_\-/|,.;:!?，。、；：！？（）()\[\]{}"'“”‘’《》【】]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

/** 分词：英文/数字按词，中文按 2-gram（并将 <=4 字的整段也算一个 token） */
export function tokens(text) {
  const s = normText(text);
  const out = new Set();
  const latin = s.match(/[a-z0-9]+/g) || [];
  for (const w of latin) if (w.length >= 1 && !/^\d+$/.test(w)) out.add(w);
  const cjkRuns = s.match(/[一-鿿]+/g) || [];
  for (const run of cjkRuns) {
    const chars = [...run];
    if (chars.length <= 4) out.add(run);
    if (chars.length === 1) out.add(run);
    for (let i = 0; i + 1 < chars.length; i++) out.add(chars[i] + chars[i + 1]);
  }
  return [...out];
}

/** 同义词扩展：token → 规范概念集合（用于比较时互相命中） */
function conceptSet(tok) {
  const set = new Set([tok]);
  const syn = SYN_INDEX.get(tok);
  if (syn) for (const s of syn) {
    set.add(s);
    const more = SYN_INDEX.get(s);
    if (more) for (const x of more) set.add(x);
  }
  return set;
}

function expandTokens(toks) {
  const map = new Map();
  for (const t of toks) map.set(t, conceptSet(t));
  return map;
}

export function isIntentRef(ref) {
  if (ref === null || ref === undefined) return false;
  if (typeof ref === 'string') return ref.startsWith('intent:');
  if (typeof ref !== 'object') return false;
  return Boolean(ref.intent) && !ref.url && !ref.file && !ref.commons && !ref.collage;
}

/** 把素材引用解析成统一的意图对象 */
export function parseIntent(ref, fallbackText = '') {
  let r;
  if (typeof ref === 'string') r = {intent: ref.replace(/^intent:/, '').trim()};
  else if (ref && typeof ref === 'object') r = {...ref};
  else r = {};
  const intent = String(r.intent || r.query || fallbackText || '').trim();
  let keywords = r.keywords;
  if (typeof keywords === 'string') keywords = keywords.split(/[,，;；、|\s]+/).filter(Boolean);
  if (!Array.isArray(keywords)) keywords = [];
  const parts = [intent, ...keywords].filter(Boolean);
  if (!parts.length && fallbackText) parts.push(fallbackText);
  const text = parts.join(' ');
  const toks = tokens(text);
  const provider = Array.isArray(r.provider)
    ? r.provider
    : typeof r.provider === 'string'
      ? r.provider.split(/[,，|]/).map((x) => x.trim()).filter(Boolean)
      : null;
  const threshold = Number.isFinite(Number(r.threshold)) && r.threshold !== undefined && r.threshold !== '' ? Number(r.threshold) : DEFAULT_THRESHOLD;
  return {
    intent: intent || text,
    keywords,
    query: r.query || [intent, ...keywords].filter(Boolean).join(' ') || text,
    provider,
    threshold,
    fallback: r.fallback === 'keyword' ? 'keyword' : 'none',
    candidates: Array.isArray(r.candidates) ? r.candidates : null,
    media: r.media || null,
    focus: r.focus || [0.5, 0.5],
    pick: r.pick || 0,
    text,
    tokens: toks,
    concepts: expandTokens(toks),
  };
}

/** 单候选的语义得分 0..1：意图 token 被候选文本覆盖的比例（含同义词） */
export function semanticScore(intentInfo, candidate) {
  const c = candidate && typeof candidate === 'object' ? candidate : {title: String(candidate || '')};
  if (c.intent && intentInfo.intent && (c.intent === intentInfo.intent || String(intentInfo.text).includes(c.intent))) return 1;
  const hayRaw = [c.title, c.description, c.desc, c.alt, c.name, Array.isArray(c.tags) ? c.tags.join(' ') : c.tags, c.keywords, c.category, c.prompt].filter(Boolean).join(' ');
  const hay = normText(hayRaw);
  if (!hay || !intentInfo.tokens.length) return 0;
  const hayToks = new Set(tokens(hay));
  // 字面命中记 1 分；仅靠同义词命中记 0.5 分（避免「笔记本」这类多义词靠同义词压过字面匹配）
  const SYN_WEIGHT = 0.5;
  let score = 0;
  for (const tok of intentInfo.tokens) {
    let pts = 0;
    if (hay.includes(tok)) {
      pts = 1;
    } else {
      const concepts = intentInfo.concepts.get(tok) || new Set([tok]);
      let synHit = false;
      for (const cpt of concepts) {
        if (cpt === tok) continue;
        if (hay.includes(cpt)) {
          synHit = true;
          break;
        }
        if (conceptSet(cpt)) {
          for (const sub of conceptSet(cpt)) {
            if (sub !== tok && hay.includes(sub)) {
              synHit = true;
              break;
            }
          }
        }
        if (synHit) break;
      }
      if (!synHit) {
        for (const h of hayToks) {
          if (h !== tok && conceptSet(h).has(tok)) {
            synHit = true;
            break;
          }
        }
      }
      if (synHit) pts = SYN_WEIGHT;
    }
    score += pts;
  }
  return +(score / intentInfo.tokens.length).toFixed(4);
}

/** 候选排序：得分降序，低于 threshold 的剔除；返回 {best, ranked, bestScore} */
export function rankCandidates(intentInfo, candidates = []) {
  const ranked = (candidates || [])
    .map((c, i) => ({candidate: c, score: semanticScore(intentInfo, c), i}))
    .sort((a, b) => b.score - a.score || a.i - b.i);
  const bestScore = ranked.length ? ranked[0].score : 0;
  const ok = ranked.filter((r) => r.score >= intentInfo.threshold);
  return {best: ok[0] || null, ranked, bestScore, threshold: intentInfo.threshold};
}

/** 把不同 provider 的候选归一成统一形状（保留原始字段在 raw） */
export function normalizeCandidate(c, {source = 'unknown', media = 'image'} = {}) {
  if (!c || typeof c !== 'object') throw new Error('候选素材必须是对象');
  const url = c.url || c.download || c.src || c.link || c.file || '';
  if (!url) throw new Error(`候选素材缺少 url/file: ${JSON.stringify(c).slice(0, 100)}`);
  const title = c.title || c.name || c.alt || c.description || '';
  const tags = Array.isArray(c.tags) ? c.tags : c.tags ? String(c.tags).split(/[,，、|]/).map((x) => x.trim()).filter(Boolean) : [];
  return {
    source: c.source || source,
    id: c.id !== undefined ? String(c.id) : undefined,
    title: String(title).slice(0, 200),
    description: String(c.description || c.desc || c.alt || '').slice(0, 300),
    tags,
    alt: c.alt || '',
    keywords: c.keywords || '',
    prompt: c.prompt || '',
    intent: c.intent || '',
    url,
    page: c.page || c.webpage || '',
    license: c.license || '',
    credit: c.credit || c.artist || c.photographer || c.author || '',
    width: c.width || c.origW || undefined,
    height: c.height || c.origH || undefined,
    duration: c.duration || undefined,
    media: c.media || media,
    focus: c.focus || undefined,
    raw: c.raw || c,
  };
}

/** 视频清单（public/video_manifest.json）：{file,title,tags[],license,source}[] → 按语义匹配最佳视频 */
export function matchVideoManifest(manifest, text, {threshold = 0.15, existsFn = null} = {}) {
  let list = [];
  if (Array.isArray(manifest)) list = manifest;
  else if (manifest && Array.isArray(manifest.videos)) list = manifest.videos;
  else if (manifest && typeof manifest === 'object') list = Object.entries(manifest).map(([file, v]) => ({file, ...(typeof v === 'object' ? v : {title: String(v)})}));
  const entries = list.filter((v) => v && (v.file || v.src || v.url) && (!existsFn || existsFn(v.file || v.src || v.url)));
  if (!entries.length) return null;
  const intent = parseIntent({intent: text, threshold});
  let best = null;
  entries.forEach((v, i) => {
    const score = semanticScore(intent, {
      title: v.title || '',
      tags: v.tags || v.keywords || '',
      description: v.description || '',
      intent: v.intent || '',
    });
    if (!best || score > best.score || (score === best.score && i < best.index)) best = {entry: v, score, index: i};
  });
  if (!best || best.score < threshold) return null;
  return {...best.entry, file: best.entry.file || best.entry.src || best.entry.url, score: best.score};
}
