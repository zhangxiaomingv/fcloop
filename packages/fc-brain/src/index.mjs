// fc-brain — brief（创作意图）→ 合法的 spec v2（竖屏/横屏），只依赖 fc-spec
import {defaultSpec, mergeDeep, materializeSpec, validateSpec, stripInternal, SPEC_VERSION} from '../../fc-spec/src/index.mjs';

export const ORIENTATIONS = {
  vertical: {
    theme: 'dark',
    width: 1080,
    height: 1920,
    suffix: '竖屏',
    category: '观点',
    defaultStyle: '口播观点',
  },
  horizontal: {
    theme: 'gold',
    width: 1920,
    height: 1080,
    suffix: '横屏',
    category: '演示',
    defaultStyle: '专业演示',
  },
};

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

function asStringArray(v) {
  if (v === undefined || v === null) return [];
  if (Array.isArray(v)) return v.map((x) => (typeof x === 'string' ? x : x?.t || x?.text || '')).filter(Boolean);
  return [String(v)];
}

function normPoints(points) {
  if (!Array.isArray(points)) return [];
  return points
    .map((p, i) => {
      if (typeof p === 'string') return {t: p, tag: String(i + 1)};
      if (!p || typeof p !== 'object') return null;
      const t = p.t || p.title || p.text || '';
      if (!t) return null;
      return {t, d: p.d || p.desc || p.description || '', kw: p.kw || p.hl || '', tag: p.tag || String(i + 1)};
    })
    .filter(Boolean);
}

function normQuote(quote) {
  if (!quote) return null;
  if (typeof quote === 'string') return {lines: [quote], by: ''};
  const lines = asStringArray(quote.lines || quote.text);
  if (!lines.length) return null;
  return {lines, by: quote.by || quote.source || quote.credit || ''};
}

function normCta(cta) {
  if (!cta) return null;
  if (typeof cta === 'string') return {title: cta, lines: [], button: ''};
  const title = cta.title || cta.text || '';
  const lines = Array.isArray(cta.lines)
    ? cta.lines.map((l) => (typeof l === 'string' ? {t: l} : {t: l.t || l.text || '', d: l.d || l.desc || '', hl: l.hl || '', kw: l.kw || ''})).filter((l) => l.t)
    : [];
  if (!title && !lines.length) return null;
  return {title, lines, button: cta.button || '', pill: cta.pill || '', flash: cta.flash, sub: cta.sub || ''};
}

/** 把 brief 里的可选意图整理成 meta.intent（audience/style/goal 全为字符串） */
export function intentFromBrief(brief = {}, orientation = 'vertical') {
  const base = ORIENTATIONS[orientation] || ORIENTATIONS.vertical;
  const i = brief.intent && typeof brief.intent === 'object' ? brief.intent : {};
  return {
    audience: String(i.audience || brief.audience || brief.target || '泛内容用户'),
    style: String(i.style || brief.style || base.defaultStyle),
    goal: String(i.goal || brief.goal || '认知与转化'),
  };
}

function buildBeats(brief, orientation, specMeta) {
  if (Array.isArray(brief.beats) && brief.beats.length) {
    return brief.beats.map((b, i) => ({
      id: b.id || `b${i + 1}`,
      scene: b.scene || 'auto',
      text: b.text || '',
      props: b.props || {},
      ...(b.transition ? {transition: b.transition} : {}),
      ...(b.voice ? {voice: b.voice} : {}),
      ...(b.rate ? {rate: b.rate} : {}),
      ...(b.sfx ? {sfx: b.sfx} : {}),
    }));
  }
  const title = brief.title;
  const hook = brief.hook && typeof brief.hook === 'object' ? brief.hook : {text: brief.hook || title};
  const hookText = hook.text || hook.title || brief.hookLine || brief.hook || title;
  const points = normPoints(brief.points);
  const quote = normQuote(brief.quote);
  const cta = normCta(brief.cta);
  const brandName = specMeta.brand?.name || 'FC引擎';
  const beats = [];

  if (orientation === 'horizontal') {
    const hookLines = (Array.isArray(hook.lines) && hook.lines.length ? hook.lines : [hook.title || title]).map((l) =>
      typeof l === 'string' ? {text: l, size: 108} : {text: l.text, ...(l.hl ? {hl: l.hl} : {}), ...(l.size ? {size: l.size} : {})}
    );
    beats.push({
      id: 'hook',
      scene: 'HTitle',
      text: hookText,
      props: {index: hook.index || '01', tag: hook.tag || specMeta.tag || brandName, lines: hookLines},
      transition: 'fade',
    });
    if (points.length) {
      beats.push({
        id: 'points',
        scene: 'HPoints',
        text: brief.pointsText || points.map((p, i) => `${['第一', '第二', '第三', '第四', '第五', '第六'][i] || `第${i + 1}`}，${p.t}${p.d ? `：${p.d}` : ''}`).join('；') + '。',
        props: {
          kicker: brief.pointsKicker || '要点',
          title: brief.pointsTitle || '核心要点',
          items: points.map((p) => ({tag: p.tag, title: p.t, desc: p.d || ''})),
        },
        transition: 'push-left',
      });
    }
    if (quote) {
      beats.push({
        id: 'quote',
        scene: 'HQuote',
        text: brief.quoteText || quote.lines.join('，'),
        props: {lines: quote.lines.map((l) => ({text: l, size: 84})), ...(quote.by ? {by: quote.by} : {})},
        transition: 'zoom',
      });
    }
    const chart = brief.chart || (Array.isArray(brief.stats) && brief.stats.length ? {bars: brief.stats} : null);
    if (chart && Array.isArray(chart.bars) && chart.bars.length) {
      const bars = chart.bars
        .map((b) => ({label: String(b.label ?? b.t ?? ''), value: Number(b.value ?? b.v)}))
        .filter((b) => b.label && Number.isFinite(b.value));
      if (bars.length) {
        beats.push({
          id: 'chart',
          scene: 'HChart',
          text: chart.text || `关键数据：${bars.map((b) => `${b.label} ${b.value}`).join('，')}。`,
          props: {kicker: chart.kicker || '数据', title: chart.title || brief.title, bars, highlight: chart.highlight || bars[bars.length - 1].label, ...(chart.source ? {source: chart.source} : {})},
          transition: 'push-up',
        });
      }
    }
    if (cta) {
      const lines = cta.lines.length ? cta.lines : cta.title ? [{t: cta.title}] : [];
      beats.push({
        id: 'cta',
        scene: 'HCta',
        text: brief.ctaText || [cta.title, ...cta.lines.map((l) => l.t)].filter(Boolean).join('。') || `关注${brandName}，获取更多内容。`,
        props: {
          kicker: cta.pill || '关注',
          lines: lines.map((l) => ({text: l.t})),
          button: cta.button || `关注 ${brandName}`,
          ...(cta.sub ? {sub: cta.sub} : {}),
        },
        transition: 'fade',
      });
    }
    return beats;
  }

  // vertical
  const hookLines = (Array.isArray(hook.titleLines) && hook.titleLines.length ? hook.titleLines : [title]).map((l) =>
    typeof l === 'string' ? {text: l, size: 128} : {text: l.text, ...(l.hl ? {hl: l.hl} : {}), ...(l.size ? {size: l.size} : {})}
  );
  beats.push({
    id: 'hook',
    scene: 'HookText',
    text: hookText,
    props: {
      ...(hook.pills ? {pills: asStringArray(hook.pills)} : {pills: [specMeta.tag || brandName]}),
      titleLines: hookLines,
      ...(hook.sub ? {sub: hook.sub, ...(hook.subKw ? {subKw: hook.subKw} : {})} : {}),
      ...(hook.chips ? {chips: hook.chips} : {}),
    },
    transition: 'fade',
  });
  if (points.length) {
    beats.push({
      id: 'points',
      scene: 'Checklist',
      text: brief.pointsText || points.map((p, i) => `${['第一', '第二', '第三', '第四', '第五', '第六'][i] || `第${i + 1}`}，${p.t}${p.d ? `：${p.d}` : ''}`).join('；') + '。',
      props: {heading: brief.pointsTitle || '核心要点', items: points.map((p) => ({t: p.t, ...(p.d ? {d: p.d} : {}), ...(p.kw ? {kw: p.kw} : {})}))},
      transition: 'push-left',
    });
  }
  if (quote) {
    beats.push({
      id: 'quote',
      scene: 'Quote',
      text: brief.quoteText || quote.lines.join('，'),
      props: {lines: quote.lines, ...(quote.by ? {source: quote.by} : {})},
      transition: 'zoom',
    });
  }
  if (cta) {
    const lines = cta.lines.length ? cta.lines : cta.title ? [{t: cta.title}] : [];
    beats.push({
      id: 'cta',
      scene: 'Cta',
      text: brief.ctaText || [cta.title, ...cta.lines.map((l) => l.t)].filter(Boolean).join('。') || `关注${brandName}，获取更多内容。`,
      props: {
        pill: cta.pill || '关注',
        title: cta.title || `关注 ${brandName}`,
        ...(lines.length ? {lines} : {}),
        button: cta.button || `关注 ${brandName}`,
        ...(cta.flash !== undefined ? {flash: cta.flash} : {}),
      },
      transition: 'fade',
    });
  }
  return beats;
}

/**
 * brief（JSON 对象）→ 合法 spec v2
 * 必填: title；可选: orientation(vertical|horizontal) / theme / slug / audience/style/goal /
 *       brand / voice / rate / hook / points / quote / cta / chart / beats / disclosure
 */
export function briefToSpec(brief, {orientation} = {}) {
  if (!brief || typeof brief !== 'object' || Array.isArray(brief)) throw new Error('brief 必须是 JSON 对象');
  if (!brief.title || typeof brief.title !== 'string') throw new Error('brief 缺少 title');
  const ori = orientation || brief.orientation || 'vertical';
  const conf = ORIENTATIONS[ori];
  if (!conf) throw new Error(`未知 orientation "${ori}"，可选: ${Object.keys(ORIENTATIONS).join(', ')}`);

  const slug = brief.slug ? slugifyAscii(brief.slug) : slugifyAscii(brief.title);
  const title = brief.title;
  const brandIn = brief.brand && typeof brief.brand === 'object' ? brief.brand : {};
  const base = defaultSpec();
  const brand = {...base.meta.brand, ...brandIn};
  const theme = brief.theme || conf.theme;
  const deliverName = brief.deliverName || `FC引擎_${title}`;
  const specMeta = {
    title,
    slug,
    deliverName,
    category: brief.category || conf.category,
    tag: brief.tag || brand.name || 'FC引擎',
    brand,
    voice: brief.voice || base.meta.voice,
    rate: brief.rate || base.meta.rate,
    theme,
    disclosure: {...base.meta.disclosure, ...(brief.disclosure || {})},
    cover: {
      ...base.meta.cover,
      title,
      lines: brief.cover?.lines || [{text: title, size: ori === 'horizontal' ? 120 : 150}],
      ...(brief.cover || {}),
    },
    deliver: {
      dir: brief.deliver?.dir || '~/桌面/video',
      file: brief.deliver?.file || `FC引擎_${title}_${conf.suffix}.mp4`,
      cover: brief.deliver?.cover || `FC引擎_${title}_${conf.suffix}_封面.png`,
    },
    intent: intentFromBrief(brief, ori),
    ...(brief.ttsProvider ? {ttsProvider: brief.ttsProvider} : {}),
  };
  // cover.lines 优先 brief.cover.lines；若 brief.cover 自带同名字段上面的展开会覆盖，避免误覆盖 title
  if (brief.cover && Array.isArray(brief.cover.lines) && brief.cover.lines.length) specMeta.cover.lines = brief.cover.lines;
  specMeta.cover.title = title;

  const beats = buildBeats(brief, ori, specMeta);
  const raw = {
    specVersion: SPEC_VERSION,
    meta: specMeta,
    timing: {width: conf.width, height: conf.height, ...(brief.timing || {})},
    captions: brief.captions || undefined,
    audio: brief.audio || undefined,
    assets: brief.assets || undefined,
    beats,
  };
  const merged = mergeDeep({...base, meta: specMeta, timing: {...base.timing, ...raw.timing}, assets: base.assets}, {
    ...(brief.captions ? {captions: brief.captions} : {}),
    ...(brief.audio ? {audio: brief.audio} : {}),
    ...(brief.assets ? {assets: brief.assets} : {}),
  });
  merged.beats = beats;
  merged.specVersion = SPEC_VERSION;
  const spec = materializeSpec(merged);
  const errs = validateSpec(spec);
  if (errs.length) throw new Error(`brief 生成的 spec 校验失败:\n  - ${errs.join('\n  - ')}`);
  return stripInternal(spec);
}

/** 给 LLM / 人看的 brief 提示词模板 */
export function promptTemplate() {
  return `你是 FC 引擎的 brief 生成器。只输出一个 JSON 对象（不要 markdown 代码块），字段如下：
{
  "title": "作品标题（必填）",
  "orientation": "vertical | horizontal（默认 vertical）",
  "theme": "dark | paper | violet | gold（可选，竖屏默认 dark，横屏默认 gold）",
  "slug": "英文 slug（可选，自动从 title 生成）",
  "audience": "目标受众", "style": "表达风格", "goal": "传播目标",
  "brand": {"name": "品牌名", "tagline": "一句话定位", "footer": "引导语"},
  "voice": "zh-CN-YunjianNeural（可选）", "rate": "+12%（可选）",
  "hook": "开场钩子口播（15-40 字）",
  "points": [{"t": "要点标题", "d": "一句解释"}],
  "quote": {"lines": ["金句"], "by": "出处（可选）"},
  "cta": {"title": "行动号召", "button": "关注 FC引擎"},
  "chart": {"title": "图表标题", "bars": [{"label": "A", "value": 10}]},
  "beats": "（可选）直接给 beats 数组则忽略上面 hook/points/quote/cta"
}
竖屏会生成 HookText → Checklist → Quote → Cta；横屏生成 HTitle → HPoints → HQuote → [HChart] → HCta。
输出后可用：fc-brain brief.json --out spec.json，再 fc spec validate <project> 校验。`;
}
