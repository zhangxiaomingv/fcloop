// Pipeline v3：内容分析（analyst）→ 导演分镜（director，组件化 visual）→ 确定性组装/校验/修复
// 只依赖 fc-spec（组件注册表/布局/动效/枚举的唯一来源）
import {
  COMPONENTS,
  COMPONENT_BY_ID,
  LAYOUT_PRESETS,
  LAYOUT_AREAS,
  MOTION_IN,
  MOTION_OUT,
  REGISTRY_THEMES,
  REGISTRY_TRANSITIONS,
  ASSET_KINDS,
  ASSET_ROLES,
  AI_MEDIA_ALLOWED_ROLES,
  V3_VERSION,
  defaultSpecV3,
  mergeDeep,
  materializeSpec,
  validateSpec,
  stripInternal,
} from '../../fc-spec/src/index.mjs';
import {ORIENTATIONS, STRUCTURES, STRUCTURE_NAMES, normEvidence, intentFromBrief} from './index.mjs';

/* ============================ 文案规范化/定位 ============================ */
export function verbatimNorm(s) {
  return String(s || '')
    .replace(/\[\[[a-z]+\|([^\]]+)\]\]/gi, '$1')
    .replace(/[*_`#>]/g, '')
    .replace(/\s+/g, '')
    .replace(/[，,。.！!？?；;：:、（）()「」『』“”"'‘’《》【】—\-…·~～]/g, '');
}

/** 在原文中按（去空白/标点的）归一化文本定位，返回原文里的 {start, end, quote} */
export function locateInArticle(article, text) {
  const raw = String(article || '');
  const src = String(text || '');
  if (!src.trim()) return null;
  const exact = raw.indexOf(src);
  if (exact >= 0) return {start: exact, end: exact + src.length, quote: src};
  // 归一化映射：norm 串每个字符对应原文中的下标
  const idx = [];
  let norm = '';
  for (let i = 0; i < raw.length; i++) {
    const ch = raw[i];
    const n = verbatimNorm(ch);
    for (let k = 0; k < n.length; k++) {
      norm += n[k];
      idx.push(i);
    }
  }
  const needle = verbatimNorm(src);
  if (!needle) return null;
  const at = norm.indexOf(needle);
  if (at < 0) return null;
  const start = idx[at];
  const end = idx[at + needle.length - 1] + 1;
  return {start, end, quote: raw.slice(start, end)};
}

/** 逐句原文忠实度校验（card.cta 豁免）：text 必须从原文按顺序整句摘取 */
export function checkV3Verbatim(beats, article) {
  const raw = String(article || '');
  const art = verbatimNorm(raw);
  const errs = [];
  if (!art) return errs;
  const segsOf = (t) => String(t || '').split(/[。！!？?；;\n]+/).map(verbatimNorm).filter((s) => s.length >= 2);
  let cursor = 0;
  (beats || []).forEach((b, i) => {
    if (!b || b.visual?.component === 'card.cta') return;
    const where = `第 ${i + 1} 个 beat（${b.id || b.visual?.component || b.scene}）口播`;
    for (const seg of segsOf(b.text)) {
      const at = art.indexOf(seg, cursor);
      if (at >= 0) {
        cursor = at + seg.length;
        continue;
      }
      const anywhere = art.indexOf(seg);
      if (anywhere >= 0) {
        errs.push(`${where}顺序与原文不一致：原文中「${seg.slice(0, 30)}」在更前面，不得调换顺序`);
        cursor = anywhere + seg.length;
      } else {
        errs.push(`${where}必须逐字摘自原文，不得改写/缩写/概括/换词/增删数字序号：原文找不到「${seg.slice(0, 30)}」`);
      }
    }
  });
  return errs;
}

/* ============================ 组件目录（给 LLM 看） ============================ */
const terse = (schema, depth = 0) => {
  if (!schema || typeof schema !== 'object') return 'any';
  if (schema.enum) return schema.enum.map((v) => JSON.stringify(v)).join('|');
  if (schema.anyOf) return schema.anyOf.map((s) => terse(s, depth)).join('|');
  if (schema.oneOf) return schema.oneOf.map((s) => terse(s, depth)).join('|');
  if (Array.isArray(schema.type)) return schema.type.join('|');
  if (schema.type === 'array') {
    const inner = terse(schema.items, depth + 1);
    const lim = `${schema.minItems ?? 0}..${schema.maxItems ?? '∞'}`;
    return `[${lim}× ${inner}]`;
  }
  if (schema.type === 'object' || schema.properties) {
    const req = new Set(schema.required || []);
    const parts = Object.entries(schema.properties || {}).map(([k, v]) => {
      const lim = v.maxLength ? `≤${v.maxLength}` : v.type === 'integer' || v.type === 'number' ? (v.minimum !== undefined ? `≥${v.minimum}` : 'num') : '';
      return `${k}${req.has(k) ? '!' : '?'}:${terse(v, depth + 1)}${lim && !['object', 'array'].includes(v.type) ? `(${lim})` : ''}`;
    });
    return `{${parts.join(', ')}}`;
  }
  return schema.type || 'any';
};

export function componentCatalog(orientation = 'vertical') {
  const comps = COMPONENTS.filter((c) => !c.orientation || c.orientation.includes(orientation));
  return comps
    .map((c) => `- ${c.id}｜${c.summary}｜intents: ${(c.intents || []).join('/')}｜props: ${terse({type: 'object', required: c.propsSchema.required, properties: c.propsSchema.properties})}｜需要素材: ${(c.requiresAssets || []).join(',') || '无'}`)
    .join('\n');
}

export function layoutCatalog() {
  return Object.entries(LAYOUT_PRESETS)
    .map(([k, v]) => `- ${k}：x=${v.x} y=${v.y} w=${v.w} h=${v.h}（align=${v.align}, anchor=${v.anchor}）`)
    .join('\n');
}

/* ============================ 第 1 步：analyst（内容分析） ============================ */
export function analystPrompt({article, orientation = 'vertical', source = '', title = ''} = {}) {
  const text = String(article || '').trim();
  if (!text) throw new Error('analystPrompt: 文章内容为空');
  return `你是短视频内容分析师。通读文章，输出一份结构化内容分析 JSON（只输出一个 JSON 对象，不要 markdown 代码块，不要解释文字）。

输出结构：
{
  "title": "作品标题（尽量含目标搜索词；可优先用文章原标题）",
  "slug": "英文 slug（可选）",
  "summary": "全文一句话摘要（40-80 字）",
  "structure": "${STRUCTURE_NAMES.join(' | ')}",
  "thesis": "核心观点/中心判断（一句话）",
  "angle": "最适合短视频的切入角度（一句话）",
  "audience": "目标受众",
  "goal": "传播目标",
  "searchKeyword": "目标搜索词（必填）：用户会在抖音搜索的词，2-12 字，尽量是原文出现过的词",
  "saveReason": "收藏理由（必填）：用户为什么要把这条存下来，15-25 字",
  "keyPoints": [
    {"point": "要点（尽量摘原文原句）", "detail": "原文里的解释/论据", "quote": "原文里最有力的一句（逐字摘抄）"}
  ],
  "facts": [{"claim": "事实/结论", "detail": "原文依据", "source": "来源（原文有才写，没有就别编）"}],
  "numbers": [{"label": "指标名", "value": 0, "unit": "单位或空", "note": "原文里的对比/说明"}],
  "quotes": [{"text": "原文金句（逐字摘抄，30-60 字）", "context": "上下文一句话"}],
  "steps": [{"title": "步骤名（原文词句）", "text": "步骤说明（原文词句）"}],
  "comparisons": [{"title": "对照主题", "left": {"label": "左边标签", "items": ["要点"]}, "right": {"label": "右边标签", "items": ["要点"]}, "verdict": "一句话结论"}],
  "examples": ["原文里的案例/例证（逐字或原文词句）"],
  "sources": ["文章明确给出的来源/作者/出处（没写就留空数组，不要编）"],
  "chapters": ["2-6 字的章节名（可选，3-5 个）"]
}

规则：
1. 所有事实、数字、引文只能来自原文，绝对不要编造；原文没有的数字不要放进 numbers。
2. quotes / keyPoints[].quote / steps 的 title/text 尽量逐字摘抄原文，便于后续校验。
3. keyPoints 3-8 条，按原文顺序；steps 3-6 条（原文是步骤/SOP 时）；comparisons 0-3 条（原文有对照/反常识时）；numbers 0-6 条。
4. 语言与原文一致（中文文章用中文）。
5. 不要出现网址、微信/二维码/「点击链接/私信领」等导流信息。
6. 不要输出 JSON 以外的任何文字。
${title ? `- 作品标题指定为：${title}（必须原样写进 title，title 也必须包含 searchKeyword）` : ''}
${source ? `- 文章出处：${source}` : ''}

文章原文：
<<<ARTICLE
${text}
ARTICLE>>>`;
}

/** 规范化 analyst 输出 + 基础校验（返回 {analysis, errs}） */
export function normalizeAnalysis(raw, {article = '', orientation = 'vertical', source = '', title = ''} = {}) {
  const errs = [];
  const r = raw && typeof raw === 'object' && !Array.isArray(raw) ? raw : {};
  const str = (v) => String(v ?? '').trim();
  const arr = (v) => (Array.isArray(v) ? v : []);
  const structure = STRUCTURES[r.structure] ? r.structure : 'opinion';
  const a = {
    title: title || str(r.title),
    slug: str(r.slug),
    summary: str(r.summary),
    structure,
    thesis: str(r.thesis),
    angle: str(r.angle),
    audience: str(r.audience),
    goal: str(r.goal),
    searchKeyword: str(r.searchKeyword),
    saveReason: str(r.saveReason),
    keyPoints: arr(r.keyPoints)
      .map((p) => (typeof p === 'string' ? {point: p, detail: '', quote: ''} : p && typeof p === 'object' ? {point: str(p.point || p.title || p.text), detail: str(p.detail || p.desc || p.description), quote: str(p.quote)} : null))
      .filter((p) => p && p.point),
    facts: arr(r.facts)
      .map((f) => (typeof f === 'string' ? {claim: f, detail: '', source: ''} : f && typeof f === 'object' ? {claim: str(f.claim || f.text), detail: str(f.detail), source: str(f.source)} : null))
      .filter((f) => f && f.claim),
    numbers: arr(r.numbers)
      .map((n) => (n && typeof n === 'object' && n.value !== undefined && n.value !== '' ? {label: str(n.label), value: n.value, unit: str(n.unit), note: str(n.note)} : null))
      .filter(Boolean),
    quotes: arr(r.quotes)
      .map((q) => (typeof q === 'string' ? {text: q, context: ''} : q && typeof q === 'object' ? {text: str(q.text || q.quote), context: str(q.context)} : null))
      .filter((q) => q && q.text),
    steps: arr(r.steps)
      .map((s) => (typeof s === 'string' ? {title: s, text: ''} : s && typeof s === 'object' ? {title: str(s.title || s.t), text: str(s.text || s.d)} : null))
      .filter((s) => s && s.title),
    comparisons: arr(r.comparisons)
      .map((c) => {
        if (!c || typeof c !== 'object') return null;
        const side = (x) => ({label: str(x?.label), items: arr(x?.items).map(str).filter(Boolean)});
        return {title: str(c.title), left: side(c.left), right: side(c.right), verdict: str(c.verdict)};
      })
      .filter((c) => c && c.left.label && c.right.label && c.left.items.length && c.right.items.length),
    examples: arr(r.examples).map((e) => (typeof e === 'string' ? e : str(e?.text || e?.quote))).filter(Boolean),
    sources: arr(r.sources).map((s) => str(s)).filter(Boolean),
    chapters: arr(r.chapters).map((c) => str(c)).filter(Boolean),
  };
  if (!a.title) errs.push('analysis.title 缺失');
  if (!a.summary) errs.push('analysis.summary 缺失');
  if (!a.searchKeyword) errs.push('analysis.searchKeyword 缺失（目标搜索词必填）');
  if (!a.saveReason) errs.push('analysis.saveReason 缺失（收藏理由必填）');
  if (!a.keyPoints.length) errs.push('analysis.keyPoints 至少 1 条');
  return {analysis: a, errs};
}

/* ============================ 第 2 步：director（分镜规划） ============================ */
export function directorPrompt({article, analysis, orientation = 'vertical', source = '', title = '', template = ''} = {}) {
  const text = String(article || '').trim();
  if (!text) throw new Error('directorPrompt: 文章内容为空');
  const ori = orientation === 'horizontal' ? 'horizontal' : 'vertical';
  const conf = ORIENTATIONS[ori];
  const area = LAYOUT_AREAS[ori];
  const okComps = COMPONENTS.filter((c) => !c.orientation || c.orientation.includes(ori));
  const compIds = okComps.map((c) => c.id);
  return `你是短视频导演。根据「内容分析」与「组件注册表」，把文章规划成 Pipeline v3 的组件化分镜方案。只输出一个 JSON 对象（不要 markdown 代码块，不要解释文字）。

输出结构：
{
  "title": "作品标题（可省略，默认用 analysis.title；必须原样包含 searchKeyword）",
  "theme": "${REGISTRY_THEMES.join(' | ')}（可省略，默认 ${conf.theme}）",
  "searchKeyword": "目标搜索词（可省略，默认用 analysis.searchKeyword）",
  "saveReason": "收藏理由（可省略，默认用 analysis.saveReason）",
  "publish": {"titles": [标题, 可选备选], "description": "80-150 字发布文案（必须含 searchKeyword 与「AI」生成声明）", "hashtags": ["#搜索词", "#AI出片", ...4-8 个], "pinnedComment": "置顶评论一句（引导收藏/关注）"}（可省略，省略时引擎自动生成合规文案）,
  "beats": [
    {
      "id": "hook",
      "intent": "hook | point | explain | data | proof | quote | compare | contrast | steps | list | demo | code | cta | save",
      "text": "口播稿（也是字幕源，必填非空）",
      "visual": {
        "component": "组件 id（必须来自下方目录）",
        "props": { ...组件 props ... },
        "layout": "布局预设名，或 {preset?, x?, y?, w?, h?, align?, anchor?}",
        "motion": "in 动效名，或 {in, out?, dur?, outDur?, delay?}",
        "chapter": "章节名（可选，2-6 字；同一章节的连续 beat 写同样的名字）",
        "intent": "可选，同 beat.intent"
      },
      "assets": [ {"id": "asset-id", "kind": "image|video|...", "role": "illustration|evidence|decor|background|broll", "query": "素材检索词", "prompt": "AI 画面描述", "path": "本地相对路径", "alt": "说明"} ]（可省略；只有 media.* 组件需要，且必须声明对应 id）,
      "source": {"quote": "本 beat 口播对应的原文句子（可省略，引擎会自动定位）"},
      "duration": 4.5（可选，覆盖自动配音时长，秒）,
      "transition": "${REGISTRY_TRANSITIONS.join(' | ')}（可选）"
    }
  ]
}

组件目录（orientation=${ori}，可用组件 ${compIds.length} 个）：
${componentCatalog(ori)}

布局预设（作用于内容区 main：${JSON.stringify(area.main)}，canvas ${area.canvas.w}×${area.canvas.h}）：
${layoutCatalog()}

动效：in ∈ [${MOTION_IN.join(', ')}]；out ∈ [${MOTION_OUT.join(', ')}]；默认 motion.in = "fade-up"。
主题：${REGISTRY_THEMES.join(' | ')}。转场：${REGISTRY_TRANSITIONS.join(' | ')}。

硬规则（违反会被引擎打回重写）：
1. **口播逐字摘自原文**：除最后一个 card.cta 外，beats[].text 必须从文章原文逐字摘抄整句（可按原文顺序删句/拼接，严禁改写、缩写、扩写、换词、概括、合并条目、调换顺序、改数字/序号/结论）。全片按原文从头到尾的顺序摘取；同一个原因的核心句+解释句可拼在同一 beat 或拆成连续 beat，但拼起来必须仍是原文原序原句。原文写「十条」就保留十条，不得压缩。
2. **口播长度**：每个 beat 20-160 字；常见 4-16 个 beat（条目多时按原文逐条拆，可超过 16 个但不要超过 30 个）。总时长 ≈ 口播字数 / 4.3 秒。
3. **第一个 beat**：text（或 visual.props 里的 text/highlight/sub/eyebrow 等文案）必须原样、连续出现 searchKeyword，不能拆开或改写。
4. **最后一个 beat 必须是 card.cta**：text 必须明示「这条视频全程由 AI 生成」并引导「想学 AI 出片，关注我」；props 用 {"headline": "…", "reason": "<收藏理由，≤60 字>", "keyword": "<searchKeyword>", "button": "关注", "action": "想学 AI 出片，关注我"}（reason/keyword 可省略，引擎会用 meta 兜底）。
5. **如实原文**：画面短文案 / props 里的文字尽量用原文词句，不得编造原文没有的数字、结论、数量；高亮词（highlight/hl）必须是本 beat text 里出现过的原样连续词；props 中所有字符串不要超过注册表里的 maxLength。
6. **画面多样性**：根据内容意图选组件，不要全片只用一种组件（≥4 个 beat 时至少用 3 种组件；相邻 beat 不要连续 3 次同一组件）；不要连续两 beat 使用完全相同的 props 文案。
7. **组件与素材**：props 必须符合该组件 props schema（不要写 schema 以外的字段，必填字段必须给）。media.image / media.screenshot / media.video 需要真实素材，只有文章本身有素材或你声明了 beat.assets 时才用；没有把握时不要用 media.* 组件（可用 icon.svg / text.* / card.* / chart.* / anim.* 替代）。assets 声明支持的 kind 与字段：
   - "screenshot"：{"id","kind":"screenshot","url":"https://…（或 file）","role":"evidence|illustration|decor|background|broll","license":"own","credit":"站点名"} —— 引擎用无头浏览器截网页
   - "icon"：{"id","kind":"icon","name":"lucide 图标名（如 rocket/check/trending-up）","tone":"cyan|blue|pink|green|yellow|red","role":"illustration|decor"} —— 引擎栅格化图标
   - "ai_image"：{"id","kind":"ai_image","prompt":"英文画面描述（具体主体/构图/风格/光线，不要出现品牌与文字）","role":"illustration|decor|background|broll"} —— AI 生图，role 只能取这四类，不能当 evidence；文章没有现成图片时优先用它配 media.image
   - "ai_video"：{"id","kind":"ai_video","prompt":"英文动态画面描述","duration":4,"role":"broll|background|illustration|decor"} —— AI 生成短视频（配 media.video，时长 3-6 秒）
   - "image"/"video"：{"id","kind","path|url|commons","role","license"} —— 本地/远程素材
   - "chart" / "inline"：内联图形，不需要外部素材
   有新组件 chart.line（折线趋势）、chart.pie（占比）、anim.counter（数字滚动）、anim.progress（进度条）、media.screenshot（可带 annotations 聚焦标注框）时优先用它们表达数据与演示，画面更有动感。
8. **合规**：不要出现「最/最优/最佳/顶级/绝对/100%/国家级/唯一/第一」等绝对化用语，不要出现网址、微信、二维码、私信领等导流内容；不要用营销品牌名，只写通用引导（关注我 / 先收藏这一条）。
9. **输出**：只输出完整 JSON，不要任何解释或代码块标记。

内容分析（analyst 输出）：
${JSON.stringify(analysis || {}, null, 1)}

文章原文：
<<<ARTICLE
${text}
ARTICLE>>>`;
}

/* ============================ 确定性组装 ============================ */
const strOf = (v) => (v === undefined || v === null ? '' : String(v));

/** 把 director 原始输出整理成结构干净的 plan + 校验错误列表 */
export function normalizePlan(raw) {
  const errs = [];
  const r = raw && typeof raw === 'object' && !Array.isArray(raw) ? raw : {};
  const beatsIn = Array.isArray(r.beats) ? r.beats : [];
  if (!beatsIn.length) errs.push('plan.beats 为空');
  const seen = new Set();
  const beats = beatsIn.map((b, i) => {
    if (!b || typeof b !== 'object' || Array.isArray(b)) {
      errs.push(`beats[${i}] 不是对象`);
      return null;
    }
    const v = b.visual && typeof b.visual === 'object' ? b.visual : null;
    if (!v) {
      errs.push(`beats[${i}] 缺少 visual（v3 必须用 visual.component + visual.props，不要用 scene 旧协议）`);
      return null;
    }
    let id = strOf(b.id).trim() || `b${i + 1}`;
    id = id.replace(/[^\w一-鿿-]+/g, '-').slice(0, 32) || `b${i + 1}`;
    if (seen.has(id)) id = `${id}-${i + 1}`;
    seen.add(id);
    const out = {
      id,
      intent: strOf(b.intent || v.intent).trim(),
      text: strOf(b.text).trim(),
      visual: {
        component: strOf(v.component).trim(),
        props: v.props && typeof v.props === 'object' && !Array.isArray(v.props) ? {...v.props} : {},
        ...(v.layout !== undefined ? {layout: v.layout} : {}),
        ...(v.motion !== undefined ? {motion: v.motion} : {}),
        ...(v.chapter ? {chapter: strOf(v.chapter)} : {}),
        ...(v.notes ? {notes: strOf(v.notes)} : {}),
      },
    };
    if (b.assets !== undefined) out.assets = Array.isArray(b.assets) ? b.assets.filter((x) => x && typeof x === 'object') : [];
    if (b.source && typeof b.source === 'object') out.source = b.source;
    if (b.duration !== undefined) out.duration = Number(b.duration);
    if (b.transition) out.transition = strOf(b.transition);
    for (const k of ['voice', 'rate', 'provider', 'tts', 'lang', 'sfx']) if (b[k] !== undefined) out[k] = b[k];
    return out;
  });
  return {
    plan: {
      title: strOf(r.title).trim(),
      theme: strOf(r.theme).trim(),
      searchKeyword: strOf(r.searchKeyword).trim(),
      saveReason: strOf(r.saveReason).trim(),
      publish: r.publish && typeof r.publish === 'object' ? r.publish : undefined,
      captions: r.captions && typeof r.captions === 'object' ? r.captions : undefined,
      beats: beats.filter(Boolean),
    },
    errs,
  };
}

function slugifyAscii(s) {
  const out = String(s || '')
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9_-]+/g, '-')
    .replace(/-+/g, '-')
    .replace(/^-+|-+$/g, '');
  if (!out) return 'fc-video';
  return /^[a-z0-9]/.test(out) ? out : `fc-${out}`;
}

function normSeries(series, title) {
  const s = series && typeof series === 'object' ? series : {};
  const episode = String(s.episode || 'S01E01');
  if (!/^S\d{2}E\d{2}$/.test(episode)) throw new Error(`series.episode 必须形如 S01E01（实际 "${episode}"）`);
  return {
    name: String(s.name || title),
    episode,
    ...(s.next ? {next: String(s.next)} : {}),
    ...(s.collection ? {collection: String(s.collection)} : {}),
    ...(s.total ? {total: Number(s.total)} : {}),
  };
}

const propTextOf = (props) => {
  if (!props || typeof props !== 'object') return '';
  const out = [];
  const walk = (v) => {
    if (typeof v === 'string') out.push(v);
    else if (Array.isArray(v)) v.forEach(walk);
    else if (v && typeof v === 'object') Object.values(v).forEach(walk);
  };
  walk(props);
  return out.join(' ');
};

/**
 * 确定性组装：plan + analysis → spec v3 + 错误列表（不抛错，便于 core 走修复重试）
 * opts: {orientation, defaults, source, title, article}
 */
export function buildV3Spec(rawPlan, analysis, opts = {}) {
  const {orientation, defaults = {}, source = '', title = '', article = ''} = opts;
  const ori = orientation === 'horizontal' ? 'horizontal' : orientation === 'vertical' ? 'vertical' : analysis?.orientation === 'horizontal' ? 'horizontal' : 'vertical';
  const conf = ORIENTATIONS[ori];
  const {plan, errs: normErrs} = normalizePlan(rawPlan);
  const errs = [...normErrs];
  if (!analysis || typeof analysis !== 'object') {
    return {spec: null, errs: ['缺少内容分析 analysis']};
  }

  const kw = String(plan.searchKeyword || analysis.searchKeyword || '').trim();
  const saveReason = String(plan.saveReason || analysis.saveReason || '').trim();
  const finalTitle = String(title || plan.title || analysis.title || '').trim();
  if (!finalTitle) errs.push('缺少 title');
  if (!kw) errs.push('缺少 searchKeyword（目标搜索词）');
  if (!saveReason) errs.push('缺少 saveReason（收藏理由）');

  const d = {theme: conf.theme, brand: {}, voice: 'zh-CN-YunjianNeural', rate: '+12%', disclosure: {marketing: true, ai: true}, series: {}, cover: {}, captions: {emphasis: ['AI']}, ...defaults};
  const structure = STRUCTURES[analysis.structure] ? analysis.structure : 'opinion';
  const theme = REGISTRY_THEMES.includes(plan.theme) ? plan.theme : (REGISTRY_THEMES.includes(d.theme) ? d.theme : conf.theme);
  if (plan.theme && !REGISTRY_THEMES.includes(plan.theme)) errs.push(`theme 未知 "${plan.theme}"，可选: ${REGISTRY_THEMES.join(', ')}`);

  // 标题缺搜索词时确定性补成「关键词｜标题」（与 v2 briefToSpec 一致），deliverName 保留原标题
  const searchTitle = !kw || finalTitle.includes(kw) ? finalTitle : `${kw}｜${finalTitle}`;

  // ---- 组装 beats ----
  const beats = plan.beats.map((b) => {
    const v = b.visual;
    if (!v.component) errs.push(`beat ${b.id} 缺少 visual.component`);
    const out = {
      id: b.id,
      text: b.text,
      visual: {...v},
      ...(b.assets !== undefined ? {assets: b.assets} : {}),
      ...(b.duration !== undefined && Number.isFinite(Number(b.duration)) ? {duration: Number(b.duration)} : {}),
      ...(b.transition ? {transition: b.transition} : {}),
      ...(b.voice ? {voice: b.voice} : {}),
      ...(b.rate ? {rate: b.rate} : {}),
      ...(b.provider ? {provider: b.provider} : {}),
      ...(b.tts ? {tts: b.tts} : {}),
      ...(b.lang ? {lang: b.lang} : {}),
      ...(b.sfx ? {sfx: b.sfx} : {}),
    };
    // source 定位：优先 plan 给的，其次在原文里找 beat.text
    const loc = locateInArticle(article, b.text);
    if (loc) out.source = {start: loc.start, end: loc.end, quote: loc.quote, ...(analysis.sources?.[0] ? {articleId: String(analysis.sources[0]).slice(0, 40)} : {})};
    else if (b.source && typeof b.source === 'object') out.source = b.source;
    return out;
  });

  // ---- 收藏终卡确定性修复：必须有 card.cta 且在最后 ----
  const idxCta = beats.findIndex((b) => b.visual.component === 'card.cta');
  if (idxCta >= 0 && idxCta !== beats.length - 1) {
    const [cta] = beats.splice(idxCta, 1);
    beats.push(cta);
  } else if (idxCta < 0 && beats.length) {
    const ctaBeats = beats.filter((b) => b.visual.component === 'card.cta');
    if (!ctaBeats.length) {
      beats.push({
        id: beats.some((b) => b.id === 'cta') ? 'cta-end' : 'cta',
        text: '这条视频全程由 AI 生成。觉得有用先收藏，想学 AI 出片，关注我。',
        visual: {
          component: 'card.cta',
          props: {headline: '先收藏，再慢慢看', ...(saveReason ? {reason: saveReason} : {}), ...(kw ? {keyword: kw} : {}), button: '关注', action: '想学 AI 出片，关注我'},
          layout: 'center',
          motion: {in: 'fade-up'},
        },
      });
    }
  }
  // 终卡缺省字段兜底
  const last = beats[beats.length - 1];
  if (last && last.visual.component === 'card.cta') {
    const p = last.visual.props;
    if (!p.keyword && kw) p.keyword = kw;
    if (!p.reason && saveReason) p.reason = saveReason;
    if (!p.headline) p.headline = '先收藏，再慢慢看';
    if (!p.button) p.button = '关注';
    if (!last.text) last.text = '这条视频全程由 AI 生成。想学 AI 出片，关注我。';
  }

  // ---- meta ----
  const brandIn = d.brand && typeof d.brand === 'object' ? d.brand : {};
  const brand = String(brandIn.name || '').trim() ? {name: brandIn.name, tagline: brandIn.tagline || '', footer: brandIn.footer || (kw ? `抖音搜索「${kw}」` : '')} : {name: '', tagline: brandIn.tagline || '', footer: brandIn.footer || ''};
  const coverLines = d.cover?.lines?.length
    ? d.cover.lines
    : [{text: searchTitle || kw || finalTitle, size: ori === 'horizontal' ? 120 : 150, ...(kw && searchTitle.includes(kw) ? {hl: kw} : {})}];
  let evidence = [];
  try {
    evidence = normEvidence((analysis.facts || []).map((f) => ({text: f.claim, source: f.source || source || '原文'}))).slice(0, 6);
  } catch {}
  if (!evidence.length) evidence = [{text: String(analysis.summary || analysis.thesis || searchTitle || finalTitle || kw || '原文').slice(0, 60), source: source || '文章原文'}];
  const series = normSeries(d.series, searchTitle || finalTitle);
  const specMeta = {
    title: searchTitle || finalTitle,
    slug: slugifyAscii(analysis.slug || finalTitle),
    deliverName: finalTitle,
    category: conf.category,
    tag: brand.name || STRUCTURES[structure].label,
    brand,
    voice: d.voice,
    rate: d.rate,
    theme,
    orientation: ori,
    structure,
    search: {keyword: kw, title: searchTitle || finalTitle, subtitle: saveReason},
    save: {reason: saveReason, sources: evidence},
    series,
    disclosure: {...(defaultSpecV3().meta.disclosure || {}), ...(d.disclosure || {})},
    cover: {
      ...(defaultSpecV3().meta.cover || {}),
      title: searchTitle || finalTitle,
      lines: coverLines,
      ...(brand.name ? {} : {footerSub: ''}),
      ...(d.cover || {}),
    },
    deliver: {
      dir: d.deliver?.dir || '~/桌面/video',
      file: d.deliver?.file || `${finalTitle}_${conf.suffix}.mp4`,
      cover: d.deliver?.cover || `${finalTitle}_${conf.suffix}_封面.png`,
    },
    intent: intentFromBrief({audience: analysis.audience, goal: analysis.goal, style: analysis.angle}, ori),
  };
  specMeta.cover.lines = coverLines;
  specMeta.cover.title = searchTitle || finalTitle;

  const capIn = {...(plan.captions || {}), ...(d.captions || {})};
  const baseEm = Array.isArray(d.captions?.emphasis) ? d.captions.emphasis : [];
  const rawEm = Array.isArray(plan.captions?.emphasis) ? plan.captions.emphasis : [];
  const emphasis = [...new Set([...baseEm, ...rawEm, ...(kw ? [kw] : [])])];
  const rawSpec = {
    specVersion: V3_VERSION,
    meta: specMeta,
    timing: {width: conf.width, height: conf.height},
    captions: {emphasis},
    pipeline: {engine: 'v3'},
    beats,
  };

  let spec = null;
  try {
    spec = materializeSpec(rawSpec, {plan: false});
  } catch (e) {
    errs.push(`spec 物化失败: ${e.message}`);
    return {spec: null, errs};
  }

  // ---- 协议校验（schema + registry props/layout/motion/assets 规则） ----
  try {
    errs.push(...validateSpec(spec));
  } catch (e) {
    errs.push(`spec 校验异常: ${e.message}`);
  }

  // ---- v3 业务校验 ----
  // 1) 口播忠实原文
  errs.push(...checkV3Verbatim(beats, article));
  // 2) CTA 合规（AI + 关注）
  const cta = beats[beats.length - 1];
  if (!cta || cta.visual.component !== 'card.cta') {
    errs.push('最后一个 beat 必须是 card.cta 收藏终卡');
  } else {
    const ctaTxt = `${cta.text || ''} ${JSON.stringify(cta.visual.props || {})}`;
    if (!/AI/i.test(ctaTxt)) errs.push('card.cta 必须明示这条视频由 AI 生成（text 或 props 含「AI」）');
    if (!/关注/.test(ctaTxt)) errs.push('card.cta 必须包含「关注」引导（想学 AI 出片，关注我）');
  }
  // 3) 搜索词硬规则
  if (kw) {
    const first = beats[0] || {};
    const firstTxt = `${first.text || ''} ${propTextOf(first.visual?.props)}`;
    if (!firstTxt.includes(kw)) errs.push(`第一个 beat 的 text 或 visual.props 必须原样连续出现 searchKeyword「${kw}」`);
    if (!emphasis.some((w) => String(w).includes(kw) || kw.includes(String(w)))) errs.push(`captions.emphasis 必须包含 searchKeyword「${kw}」`);
  }
  // 4) 多样性提醒（非阻断，记为 errs 让导演修一次）
  const compSeq = beats.map((b) => b.visual.component);
  if (beats.length >= 4 && new Set(compSeq).size < 3) errs.push(`画面组件过于单一（只用了 ${[...new Set(compSeq)].join(', ')}），≥4 个 beat 至少使用 3 种组件`);
  for (let i = 2; i < compSeq.length; i++) {
    if (compSeq[i] === compSeq[i - 1] && compSeq[i] === compSeq[i - 2]) {
      errs.push(`第 ${i - 1}-${i + 1} 个 beat 连续三次使用同一组件 ${compSeq[i]}，请换一种组件表达`);
    }
  }
  // 5) 资产规则（validateV3Beats 已覆盖大部分，这里补 assets 字段完整性）
  beats.forEach((b) => {
    for (const a of b.assets || []) {
      if (!a || typeof a !== 'object') continue;
      if (!a.id || !a.kind) errs.push(`beat ${b.id} 的 assets 项缺少 id/kind`);
      else if (!ASSET_KINDS.includes(a.kind)) errs.push(`beat ${b.id} 的 asset kind 未知 "${a.kind}"（可选 ${ASSET_KINDS.join(', ')}）`);
      if (a.role && !ASSET_ROLES.includes(a.role)) errs.push(`beat ${b.id} 的 asset role 未知 "${a.role}"（可选 ${ASSET_ROLES.join(', ')}）`);
      if (['ai_image', 'ai_video'].includes(a.kind) && !AI_MEDIA_ALLOWED_ROLES.includes(a.role || 'illustration')) {
        errs.push(`beat ${b.id} 的 AI 素材只能用于 ${AI_MEDIA_ALLOWED_ROLES.join('/')}，不能用 role="${a.role}"`);
      }
    }
  });

  const uniq = [...new Set(errs)];
  const clean = stripInternal(spec);
  delete clean.pipeline;
  return {spec: uniq.length ? null : clean, errs: uniq, candidate: clean, plan};
}

/** 修复提示：把校验错误回传给导演，只让它改错的地方 */
export function v3RepairPrompt(basePrompt, errs) {
  return `${basePrompt}\n\n---\n上一次输出没有通过引擎校验，请只修正下面列出的问题，其他已经通过的 beat（口播原文、顺序、visual 组件与 props）尽量原样保留，不要重写整份方案；修正后重新只输出完整 JSON（不要代码块、不要解释）：\n- ${errs.join('\n- ')}`;
}

/* ============================ 对外：内容分析/规划校验小工具 ============================ */
export function componentSignature(id) {
  const c = COMPONENT_BY_ID[id];
  if (!c) return null;
  return terse({type: 'object', required: c.propsSchema.required, properties: c.propsSchema.properties});
}

export const V3_GUIDE = {
  components: COMPONENTS.map((c) => ({id: c.id, category: c.category, summary: c.summary, intents: c.intents, orientation: c.orientation, requiresAssets: c.requiresAssets})),
  layouts: LAYOUT_PRESETS,
  areas: LAYOUT_AREAS,
  motion: {in: MOTION_IN, out: MOTION_OUT},
  themes: REGISTRY_THEMES,
  transitions: REGISTRY_TRANSITIONS,
  assets: {kinds: ASSET_KINDS, roles: ASSET_ROLES, aiMediaAllowedRoles: AI_MEDIA_ALLOWED_ROLES},
};
