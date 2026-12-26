// fc-brain — brief（创作意图）→ 合法的 spec v2（竖屏/横屏），只依赖 fc-spec
import {defaultSpec, mergeDeep, materializeSpec, validateSpec, stripInternal, SPEC_VERSION, SCENES, SCENE_BY_NAME, TRANSITION_NAMES} from '../../fc-spec/src/index.mjs';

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

/** 内容结构：所有结构最后都落到 SaveCard / HSaveCard 收藏终卡 */
export const STRUCTURES = {
  opinion: {label: '观点', pointsTitle: '核心要点', kicker: '观点'},
  debunk: {label: '反常识', pointsTitle: '反常识要点', kicker: '反常识'},
  case: {label: '案例拆解', pointsTitle: '拆解路径', kicker: '案例拆解'},
  pitfall: {label: '避坑清单', pointsTitle: '避坑清单', kicker: '避坑清单'},
  sop: {label: 'SOP', pointsTitle: 'SOP 步骤', kicker: 'SOP'},
  data: {label: '数据解读', pointsTitle: '数据解读', kicker: '数据解读'},
  counter: {label: '怼观点', pointsTitle: '逐条反驳', kicker: '怼观点'},
};
export const STRUCTURE_NAMES = Object.keys(STRUCTURES);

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

/** 证据必填：每条必须有 text + source；字符串写法 "证据｜来源" */
export function normEvidence(evidence) {
  if (!Array.isArray(evidence) || !evidence.length) throw new Error('brief 缺少 evidence（证据/来源，至少 1 条，形如 {text, source} 或 "证据｜来源"）');
  return evidence.map((e, i) => {
    let text = '';
    let source = '';
    if (typeof e === 'string') {
      const parts = e.split(/\s*[｜|]\s*/);
      if (parts.length >= 2 && parts[0].trim() && parts.slice(1).join('｜').trim()) {
        text = parts[0].trim();
        source = parts.slice(1).join('｜').trim();
      } else {
        text = e.trim();
      }
    } else if (e && typeof e === 'object') {
      text = String(e.text || e.t || e.claim || '').trim();
      source = String(e.source || e.src || e.from || e.url || '').trim();
    }
    if (!text) throw new Error(`brief.evidence[${i}] 缺少证据文本 text`);
    if (!source) throw new Error(`brief.evidence[${i}] 缺少来源 source（用 {text, source} 或 "证据｜来源"）`);
    return {text, source};
  });
}

function normStat(s) {
  if (s === undefined || s === null || s === '') return null;
  if (typeof s === 'number') return Number.isFinite(s) ? {value: s} : null;
  if (typeof s === 'string') {
    const m = s.trim().match(/^([^\d-]*)(-?[\d.]+)(.*)$/);
    if (!m) return null;
    return {prefix: m[1].trim(), value: Number(m[2]), suffix: m[3].trim()};
  }
  if (typeof s !== 'object' || Array.isArray(s)) return null;
  const raw = s.value ?? s.v;
  const value = Number(raw);
  if (raw === undefined || raw === null || raw === '' || !Number.isFinite(value)) return null;
  return {
    ...(s.label ? {label: String(s.label)} : {}),
    value,
    ...(s.prefix ? {prefix: String(s.prefix)} : {}),
    ...(s.suffix ? {suffix: String(s.suffix)} : {}),
    ...(s.sub ? {sub: String(s.sub)} : {}),
    ...(s.desc ? {desc: String(s.desc)} : {}),
    ...(s.kw ? {kw: String(s.kw)} : {}),
    ...(s.decimals !== undefined ? {decimals: Number(s.decimals)} : {}),
  };
}

function normSeries(brief, title) {
  const s = brief.series && typeof brief.series === 'object' ? brief.series : {};
  const episode = String(s.episode || brief.episode || 'S01E01');
  if (!/^S\d{2}E\d{2}$/.test(episode)) throw new Error(`brief.series.episode 必须形如 S01E01（实际 "${episode}"）`);
  return {
    name: String(s.name || brief.seriesName || title),
    episode,
    ...(s.next ? {next: String(s.next)} : {}),
    ...(s.collection ? {collection: String(s.collection)} : {}),
    ...(s.total ? {total: Number(s.total)} : {}),
  };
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

function normSide(s, fallbackLabel) {
  const o = s && typeof s === 'object' ? s : {t: s};
  return {
    label: o.label || fallbackLabel || '',
    t: o.t || o.text || o.title || '',
    ...(o.d || o.desc ? {d: o.d || o.desc} : {}),
    ...(o.hl ? {hl: o.hl} : {}),
    ...(o.kw ? {kw: o.kw} : {}),
    ...(o.img ? {img: o.img} : {}),
  };
}

function saveParts(brief, specMeta, evidence) {
  return {
    heading: brief.saveHeading || '先收藏 · 照着做',
    reason: specMeta.save.reason,
    keyword: specMeta.search.keyword,
    sources: evidence,
    series: specMeta.series,
  };
}

function saveBeat(orientation, brief, specMeta, evidence) {
  const isH = orientation === 'horizontal';
  return {
    id: 'save',
    scene: isH ? 'HSaveCard' : 'SaveCard',
    text: brief.saveText || `先收藏这条，${specMeta.save.reason}。抖音搜索「${specMeta.search.keyword}」，下期见。`,
    props: saveParts(brief, specMeta, evidence),
    transition: 'fade',
  };
}

function ensureSaveLast(beats, orientation, brief, specMeta, evidence) {
  const isSave = (b) => b.scene === 'SaveCard' || b.scene === 'HSaveCard';
  const kept = beats.filter((b) => !isSave(b));
  const sb = saveBeat(orientation, brief, specMeta, evidence);
  if (kept.some((b) => b.id === sb.id)) sb.id = 'saveCard';
  kept.push(sb);
  return kept;
}

const SAVE_SCENES = new Set(['SaveCard', 'HSaveCard']);
/** 分镜 beats 的 brief 级校验：场景合法且匹配 orientation、text 必填、props/transition/id 合法、不手写收藏终卡 */
function validateStoryboardBeats(beats, orientation) {
  if (!Array.isArray(beats)) throw new Error('brief 校验失败: beats 必须是数组');
  if (!beats.length) throw new Error('brief 校验失败: beats 为空数组（给 beats 就至少 1 个；不写 beats 才走 hook/points 固定模板）');
  const errs = [];
  const ids = new Set();
  const allNames = SCENES.map((s) => s.name).join(', ');
  beats.forEach((b, i) => {
    const tag = `beats[${i}]`;
    if (!b || typeof b !== 'object' || Array.isArray(b)) {
      errs.push(`${tag} 必须是对象`);
      return;
    }
    if (typeof b.scene !== 'string' || !b.scene.trim()) {
      errs.push(`${tag} 缺少 scene（必须是具体场景名，如 HookText）`);
      return;
    }
    const sc = b.scene;
    const label = `${tag}(${sc})`;
    if (SAVE_SCENES.has(sc)) {
      errs.push(`${label} 不要手写收藏终卡：SaveCard/HSaveCard 会自动补在最后（内容来自 saveReason/searchKeyword/series/evidence）`);
      return;
    }
    const info = SCENE_BY_NAME[sc];
    if (!info) {
      errs.push(`${label} 未知场景，可选: ${allNames}`);
      return;
    }
    if (info.orientation && info.orientation !== orientation) {
      errs.push(`${label} 是${info.orientation === 'horizontal' ? '横屏' : '竖屏'}场景，当前 orientation=${orientation}`);
    }
    if (typeof b.text !== 'string' || !b.text.trim()) errs.push(`${label} 缺少 text（口播稿/字幕源，必填）`);
    if (b.props !== undefined && (typeof b.props !== 'object' || b.props === null || Array.isArray(b.props))) errs.push(`${label} props 必须是对象`);
    if (b.transition !== undefined && !TRANSITION_NAMES.includes(b.transition)) errs.push(`${label} 未知 transition "${b.transition}"，可选: ${TRANSITION_NAMES.join(', ')}`);
    if (b.id !== undefined) {
      const id = String(b.id);
      if (ids.has(id)) errs.push(`${label} id "${id}" 重复`);
      ids.add(id);
    }
    if (b.sfx !== undefined && typeof b.sfx !== 'string') errs.push(`${label} sfx 必须是字符串`);
  });
  if (errs.length) throw new Error(`brief 校验失败:\n  - ${errs.join('\n  - ')}`);
}
function buildBeats(brief, orientation, specMeta, evidence) {
  const structure = specMeta.structure;
  const kw = specMeta.search.keyword;
  const searchTitle = specMeta.search.title;
  if (brief.beats !== undefined) validateStoryboardBeats(brief.beats, orientation);
  if (Array.isArray(brief.beats) && brief.beats.length) {
    const out = brief.beats.map((b, i) => ({
      id: b.id || `b${i + 1}`,
      scene: b.scene || 'auto',
      text: b.text || '',
      props: b.props || {},
      ...(b.transition ? {transition: b.transition} : {}),
      ...(b.voice ? {voice: b.voice} : {}),
      ...(b.rate ? {rate: b.rate} : {}),
      ...(b.sfx ? {sfx: b.sfx} : {}),
    }));
    return ensureSaveLast(out, orientation, brief, specMeta, evidence);
  }
  const title = brief.title;
  const hook = brief.hook && typeof brief.hook === 'object' ? brief.hook : {text: brief.hook || title};
  const points = normPoints(brief.points);
  const quote = normQuote(brief.quote);
  const cta = normCta(brief.cta);
  const brandName = specMeta.brand?.name || 'FC引擎';
  const beats = [];

  if (orientation === 'horizontal') {
    const rawLines = Array.isArray(hook.lines) && hook.lines.length ? hook.lines : [hook.title || searchTitle];
    const hookLines = rawLines.map((l) => {
      const o = typeof l === 'string' ? {text: l} : {text: l.text || l.t || '', ...(l.hl ? {hl: l.hl} : {}), ...(l.size ? {size: l.size} : {})};
      if (!o.hl && kw && o.text.includes(kw)) o.hl = kw;
      return o;
    });
    const hasKwInLines = hookLines.some((l) => l.text.includes(kw));
    const sub = hook.sub || (hasKwInLines ? '' : `搜索「${kw}」`);
    beats.push({
      id: 'hook',
      scene: 'HTitle',
      text: hook.text || hook.title || brief.hookLine || brief.hook || `${searchTitle}`,
      props: {index: hook.index || '01', tag: hook.tag || specMeta.tag || brandName, lines: hookLines, ...(sub ? {sub} : {})},
      transition: 'fade',
    });
    if (points.length) {
      beats.push({
        id: 'points',
        scene: 'HPoints',
        text: brief.pointsText || points.map((p, i) => `${['第一', '第二', '第三', '第四', '第五', '第六'][i] || `第${i + 1}`}，${p.t}${p.d ? `：${p.d}` : ''}`).join('；') + '。',
        props: {
          kicker: brief.pointsKicker || STRUCTURES[structure].kicker,
          title: brief.pointsTitle || STRUCTURES[structure].pointsTitle,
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
    return ensureSaveLast(beats, orientation, brief, specMeta, evidence);
  }

  // vertical
  const rawLines = Array.isArray(hook.titleLines) && hook.titleLines.length ? hook.titleLines : [searchTitle];
  const hookLines = rawLines.map((l) => {
    const o = typeof l === 'string' ? {text: l, size: 128} : {text: l.text || l.t || '', ...(l.hl ? {hl: l.hl} : {}), ...(l.size ? {size: l.size} : {})};
    if (!o.hl && kw && o.text.includes(kw)) o.hl = kw;
    return o;
  });
  const hasKwInLines = hookLines.some((l) => l.text.includes(kw));
  const sub = hook.sub || (hasKwInLines ? '' : `搜索「${kw}」`);
  beats.push({
    id: 'hook',
    scene: 'HookText',
    text: hook.text || hook.title || brief.hookLine || brief.hook || `${searchTitle}`,
    props: {
      ...(hook.pills ? {pills: asStringArray(hook.pills)} : {pills: [specMeta.tag || brandName]}),
      titleLines: hookLines,
      ...(sub ? {sub, ...(hook.subKw ? {subKw: hook.subKw} : sub.includes(kw) ? {subKw: kw, subHl: kw} : {})} : hook.subKw ? {subKw: hook.subKw} : {}),
      ...(hook.chips ? {chips: hook.chips} : {}),
    },
    transition: 'fade',
  });

  const used = new Set();
  // 反常识 / 怼观点：先上左右对比
  if (structure === 'debunk' || structure === 'counter') {
    const src = brief.compare && typeof brief.compare === 'object' ? brief.compare : null;
    let cmp = null;
    if (src) {
      cmp = {heading: src.heading || (structure === 'debunk' ? '你以为 vs 其实' : '对方说 vs 其实'), left: normSide(src.left, structure === 'debunk' ? '你以为' : '常见说法'), right: normSide(src.right, structure === 'debunk' ? '其实' : '我的看法')};
    } else if (structure === 'debunk' && (brief.myth || brief.truth)) {
      cmp = {heading: brief.compareHeading || '你以为 vs 其实', left: normSide({t: brief.myth || '', d: brief.mythDesc || ''}, '你以为'), right: normSide({t: brief.truth || '', d: brief.truthDesc || ''}, '其实')};
    } else if (structure === 'counter' && (brief.theirs || brief.rebuttal)) {
      cmp = {heading: brief.compareHeading || '对方说 vs 其实', left: normSide({t: brief.theirs || '', d: brief.theirsDesc || ''}, '常见说法'), right: normSide({t: brief.rebuttal || '', d: brief.rebuttalDesc || ''}, '我的看法')};
    } else if (points.length >= 2) {
      cmp = {heading: structure === 'debunk' ? '你以为 vs 其实' : '对方说 vs 其实', left: normSide({t: points[0].t, d: points[0].d}, structure === 'debunk' ? '你以为' : '常见说法'), right: normSide({t: points[1].t, d: points[1].d}, structure === 'debunk' ? '其实' : '我的看法')};
      used.add(0);
      used.add(1);
    }
    if (cmp && cmp.left.t && cmp.right.t) {
      beats.push({
        id: 'compare',
        scene: 'Compare',
        text: brief.compareText || `${cmp.left.label ? `${cmp.left.label}：` : ''}${cmp.left.t}。${cmp.right.label ? `${cmp.right.label}：` : ''}${cmp.right.t}。`,
        props: {heading: cmp.heading, left: cmp.left, right: cmp.right},
        transition: 'wipe',
      });
    }
  }

  const rest = points.filter((_, i) => !used.has(i));
  if (rest.length) {
    beats.push({
      id: 'points',
      scene: 'Checklist',
      text: brief.pointsText || rest.map((p, i) => `${['第一', '第二', '第三', '第四', '第五', '第六'][i] || `第${i + 1}`}，${p.t}${p.d ? `：${p.d}` : ''}`).join('；') + '。',
      props: {heading: brief.pointsTitle || STRUCTURES[structure].pointsTitle, items: rest.map((p) => ({t: p.t, ...(p.d ? {d: p.d} : {}), ...(p.kw ? {kw: p.kw} : {})}))},
      transition: 'push-left',
    });
  }

  // 数据解读 / 案例 / SOP：有数字就上 StatNumber
  const chartBars = brief.chart && Array.isArray(brief.chart.bars) ? brief.chart.bars.filter((b) => b && Number.isFinite(Number(b.value ?? b.v))) : [];
  let stat = normStat(brief.stat);
  if (!stat && (structure === 'data' || structure === 'case') && chartBars.length) {
    const b0 = chartBars[0];
    stat = {label: brief.chart?.title || STRUCTURES[structure].label, value: Number(b0.value ?? b0.v), ...(b0.label ? {sub: String(b0.label)} : {})};
  }
  if (structure === 'data' && !stat) throw new Error('brief.structure="data" 需要 brief.stat（如 {label, value, suffix}）或 brief.chart.bars');
  if (stat) {
    beats.push({
      id: 'stat',
      scene: 'StatNumber',
      text: brief.statText || `${stat.label ? `${stat.label}：` : ''}${stat.prefix || ''}${stat.value}${stat.suffix || ''}${stat.sub ? `，${stat.sub}` : ''}。`,
      props: {...stat, ...(stat.kw ? {} : kw && (stat.sub || '').includes(kw) ? {kw} : {})},
      transition: 'zoom',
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
  return ensureSaveLast(beats, orientation, brief, specMeta, evidence);
}

/**
 * brief（JSON 对象）→ 合法 spec v2
 * 必填: title / evidence（证据+来源）/ saveReason（收藏理由）/ searchKeyword（目标搜索词）
 * 可选: orientation(vertical|horizontal) / structure(opinion|debunk|case|pitfall|sop|data|counter) /
 *       theme / slug / audience/style/goal / brand / voice / rate / search / series / save /
 *       hook / points / quote / stat / chart / compare / myth/truth / theirs/rebuttal / cta / beats / disclosure
 */
export function briefToSpec(brief, {orientation} = {}) {
  if (!brief || typeof brief !== 'object' || Array.isArray(brief)) throw new Error('brief 必须是 JSON 对象');
  if (!brief.title || typeof brief.title !== 'string') throw new Error('brief 缺少 title');
  const ori = orientation || brief.orientation || 'vertical';
  const conf = ORIENTATIONS[ori];
  if (!conf) throw new Error(`未知 orientation "${ori}"，可选: ${Object.keys(ORIENTATIONS).join(', ')}`);
  const structure = brief.structure || brief.meta?.structure || 'opinion';
  if (!STRUCTURES[structure]) throw new Error(`未知 structure "${structure}"，可选: ${STRUCTURE_NAMES.join(', ')}`);
  const evidence = normEvidence(brief.evidence ?? brief.sources);
  const saveReason = String(brief.saveReason ?? brief.save?.reason ?? '').trim();
  if (!saveReason) throw new Error('brief 缺少 saveReason（收藏理由：用户为什么要把这条存下来）');
  const kw = String(brief.searchKeyword ?? brief.search?.keyword ?? '').trim();
  if (!kw) throw new Error('brief 缺少 searchKeyword（目标搜索词：用户会在抖音搜什么）');

  const slug = brief.slug ? slugifyAscii(brief.slug) : slugifyAscii(brief.title);
  const title = brief.title;
  const searchTitle = String(brief.search?.title || brief.searchTitle || (title.includes(kw) ? title : `${kw}｜${title}`));
  const searchSubtitle = String(brief.search?.subtitle || brief.searchSubtitle || saveReason);
  const series = normSeries(brief, title);
  const brandIn = brief.brand && typeof brief.brand === 'object' ? brief.brand : {};
  const base = defaultSpec();
  const brand = {...base.meta.brand, ...brandIn};
  const theme = brief.theme || conf.theme;
  const deliverName = brief.deliverName || `FC引擎_${title}`;
  const coverLines = brief.cover?.lines?.length
    ? brief.cover.lines
    : [{text: searchTitle, size: ori === 'horizontal' ? 120 : 150, ...(searchTitle.includes(kw) ? {hl: kw} : {})}];
  const specMeta = {
    title: searchTitle,
    slug,
    deliverName,
    category: brief.category || conf.category,
    tag: brief.tag || brand.name || 'FC引擎',
    brand,
    voice: brief.voice || base.meta.voice,
    rate: brief.rate || base.meta.rate,
    theme,
    structure,
    search: {keyword: kw, title: searchTitle, subtitle: searchSubtitle},
    save: {reason: saveReason, sources: evidence},
    series,
    disclosure: {...base.meta.disclosure, ...(brief.disclosure || {})},
    cover: {
      ...base.meta.cover,
      title: searchTitle,
      lines: coverLines,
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
  specMeta.cover.lines = coverLines;
  specMeta.cover.title = searchTitle;

  const beats = buildBeats(brief, ori, specMeta, evidence);
  const captionIn = brief.captions && typeof brief.captions === 'object' ? brief.captions : {};
  const captions = {...captionIn, emphasis: [...new Set([...(Array.isArray(captionIn.emphasis) ? captionIn.emphasis : []), kw])]};
  const raw = {
    specVersion: SPEC_VERSION,
    meta: specMeta,
    timing: {width: conf.width, height: conf.height, ...(brief.timing || {})},
    captions,
    audio: brief.audio || undefined,
    assets: brief.assets || undefined,
    beats,
  };
  const merged = mergeDeep({...base, meta: specMeta, timing: {...base.timing, ...raw.timing}, assets: base.assets}, {
    captions,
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
const SCENE_GUIDE = {
  HookText: '开场钩子：{pills:["标签"], titleLines:[{text:"第一行",size:132},{text:"第二行",hl:"高亮词",size:150}], sub:"底部一句", subKw:"关键词"}（行内写 hl 高亮；默认字号 132/118，一行超 8 个汉字可降到 110-120）',
  Checklist: '要点清单 2-4 条（超过 4 条自动变紧凑）：{heading:"标题", items:[{t:"要点标题", d:"一句解释", kw:"该条口播里出现的词"}]}',
  StatNumber: '单个大数字（占比/金额/倍数）：{label:"标签", value:20, suffix:"%", sub:"一句解读"}',
  Compare: '左右两栏对照：{heading:"你以为 vs 其实", left:{label:"你以为", t:"左标题", d:"解释"}, right:{label:"其实", t:"右标题", d:"解释"}}',
  Quote: '金句页（竖屏 lines 是字符串数组，第二行自动黄色）：{lines:["第一行","第二行"], source:"出处"}（默认 92px，行太长可给 size 降低）',
  Chapter: '章节过渡页：{num:"01", title:"章节标题", hl:"高亮词", sub:"副标题"}',
  Recap: '回顾页（网格总结）：{heading:"回顾", items:[{t:"要点", d:"解释"}]}',
  PointsImage: '全幅图片逐图切镜（图片须已在工程 public/ 下）：{heading:"标题", items:[{img:"img/a.jpg", t:"标题", d:"解释", pos:"50% 50%"}]}',
  Broll: '视频素材当背景（工程 public/ 下 mp4）：{video:"video/fc-intro.mp4", title:"叠字", hl:"高亮", sub:"副句"}',
  Cta: '结尾行动号召：{pill:"小标签", title:"想学 AI 出片，关注我", titleSize:104, lines:[{t:"补充口播/字幕", kw:"高亮词"}], button:"关注 FC引擎", flash:true}（title 默认 124px，超过 8 个汉字请给 titleSize 96-108）',
  HTitle: '横屏片头：{index:"01", tag:"标签", lines:[{text:"第一行",size:120},{text:"第二行",hl:"高亮"}], sub:"副句"}',
  HPoints: '横屏要点：{kicker:"观点", title:"标题", items:[{tag:"01", title:"要点", desc:"解释"}]}',
  HCode: '横屏代码：{file:"a.mjs", lang:"js", lines:["代码行"], highlight:[1,2]}',
  HChart: '横屏条形图：{kicker:"数据", title:"标题", bars:[{label:"A", value:10},{label:"B", value:20}], source:"来源"}',
  HQuote: '横屏金句：{lines:[{text:"第一行",size:84},{text:"第二行",size:84}], by:"出处"}',
  HCta: '横屏结尾：{kicker:"关注", lines:[{text:"行动号召"}], button:"关注 FC引擎"}',
};
function sceneCatalog(orientation) {
  return SCENES.filter((s) => s.orientation === orientation)
    .map((s) => {
      const guide = s.name === 'SaveCard' || s.name === 'HSaveCard' ? '收藏终卡：自动补在最后，不要写进 beats' : SCENE_GUIDE[s.name] || '';
      return `- ${s.name}｜${s.summary}｜${guide}`;
    })
    .join('\n');
}
export function promptTemplate() {
  const vertical = sceneCatalog('vertical');
  const horizontal = sceneCatalog('horizontal');
  return `你是 FC 引擎的 brief 生成器：把一篇文章/素材拆成可直接出片的「分镜 beats」。只输出一个 JSON 对象（不要 markdown 代码块），必须通过 fc-brain 的 brief 校验：
{
  "title": "作品标题（必填；尽量含目标搜索词）",
  "orientation": "vertical | horizontal（默认 vertical）",
  "structure": "opinion 观点 | debunk 反常识 | case 案例拆解 | pitfall 避坑清单 | sop SOP | data 数据解读 | counter 怼观点（默认 opinion；只记录到 meta，不决定分镜顺序）",
  "theme": "dark | paper | violet | gold（可选，竖屏默认 dark，横屏默认 gold）",
  "slug": "英文 slug（可选，自动从 title 生成）",
  "audience": "目标受众", "style": "表达风格", "goal": "传播目标",
  "evidence": [{"text": "原文里的事实/数据/例子（不要编）", "source": "来源（必须具体：作者/文章/平台/时间）"}],
  "saveReason": "收藏理由（必填）：用户为什么要把这条存下来，一句话",
  "searchKeyword": "目标搜索词（必填）：用户会在抖音搜索的词",
  "search": {"title": "搜索向标题（可选）", "subtitle": "副标题（可选）"},
  "series": {"name": "系列名（可选，默认标题）", "episode": "S01E01", "next": "下集预告一句（不要带「下期：」前缀）", "collection": "合集名（可选）", "total": 10},
  "brand": {"name": "品牌名", "tagline": "一句话定位", "footer": "底部引导语（如 抖音搜索「搜索词」）"},
  "voice": "zh-CN-YunjianNeural（可选）", "rate": "+12%（可选）",
  "disclosure": {"marketing": true, "ai": true},
  "cover": {"lines": [{"text": "第一行", "size": 104}, {"text": "主打词", "size": 170, "hl": "主打词"}, {"text": "副行", "size": 58}], "footerA": "…", "footerB": "…", "footerSub": "抖音搜索「搜索词」"},
  "captions": {"emphasis": ["需要字幕高亮的词"]},
  "publish": {"titles": ["发布标题（第一个=title，可多给 1-2 个备选）"], "description": "发布文案 80-150 字（含 searchKeyword 与 AI 生成声明）", "hashtags": ["#搜索词", "#AI出片"], "pinnedComment": "置顶评论一句（收藏引导）"},
  "beats": [
    {"id": "hook", "scene": "HookText", "text": "口播稿（也是字幕源）", "props": {"pills": ["标签"], "titleLines": [{"text": "第一行", "size": 132}, {"text": "第二行", "hl": "高亮词", "size": 150}]}, "transition": "fade"}
  ]
}
beats 规则（核心）：
1. 每个 beat 一个镜头：{id, scene, text, props, transition?, voice?, rate?, sfx?}。scene 必须显式写、且匹配 orientation。
2. text 是口播稿 + 字幕唯一来源（必填非空）：写自然短口播，一句一个意思；不要写「画面显示……」之类的说明。
3. props 原样透传给场景组件，字段见下方场景目录；高亮词（hl/titleHl/kw）必须是 text 里出现过的词。
4. 不要手写 SaveCard/HSaveCard：引擎会自动在最后补收藏终卡（内容来自 saveReason/searchKeyword/series/evidence）。
5. 合规：不要出现「最/最优/最佳/顶级/绝对/100%/国家级」等绝对化用语（QC 会拦），「第一/首个」也尽量避开（会被提醒）；数字和事实只用 evidence 里有的。
6. 选场景看内容，不要套固定顺序：钩子→HookText/HTitle；多个要点/步骤/避坑→Checklist（2-4 条，更多拆成多个 beat）；关键数字/占比/价格→StatNumber；观念反差/对比→Compare；金句/原话→Quote；章节切换→Chapter；总结回顾→Recap；已有图片素材→PointsImage；已有视频素材→Broll；结尾→Cta（title 写 CTA，lines 写补充句/AI 声明）。每个 beat 口播 20-90 字；常见 4-8 个 beat（总时长约 = 口播字数 / 4.3 秒）。
7. transition 可选 push-left | push-right | push-up | zoom | whip | wipe | fade（不写则按场景默认）。

场景目录（orientation=vertical）：
${vertical}
场景目录（orientation=horizontal）：
${horizontal}

示例（竖屏，beats 自由分镜）：
{
  "title": "三分钟做完一件事",
  "orientation": "vertical",
  "structure": "opinion",
  "evidence": [{"text": "一张纸写完清单，实测 3 分钟", "source": "个人实测 2026-12"}],
  "saveReason": "照着清单做，三分钟搞定",
  "searchKeyword": "三分钟做完一件事",
  "beats": [
    {"id": "hook", "scene": "HookText", "text": "三分钟做完一件事，你信吗？", "props": {"pills": ["实测"], "titleLines": [{"text": "三分钟", "size": 132}, {"text": "做完一件事", "hl": "三分钟", "size": 132}]}, "transition": "fade"},
    {"id": "points", "scene": "Checklist", "text": "先列清单，一张纸写完；再动手，只做一件。", "props": {"heading": "两步走", "items": [{"t": "先列清单", "d": "一张纸写完", "kw": "先列清单"}, {"t": "再动手", "d": "只做一件事", "kw": "再动手"}]}, "transition": "push-left"},
    {"id": "quote", "scene": "Quote", "text": "慢就是快，少即是多。", "props": {"lines": ["慢就是快", "少即是多"], "source": "老话"}, "transition": "zoom"},
    {"id": "cta", "scene": "Cta", "text": "这条视频由 AI 生成。想学 AI 出片，关注我。", "props": {"pill": "AI 出片", "title": "想学 AI 出片，关注我", "titleSize": 104, "lines": [{"t": "这条视频由 AI 生成", "kw": "AI 生成"}], "button": "关注 FC引擎", "flash": true}, "transition": "fade"}
  ]
}

旧字段（不写 beats 时才走，按 structure 套固定顺序，不推荐）：hook / points / quote / stat / compare / chart / cta 等。
输出后运行：fc brief <project> --from brief.json（会校验 scene/text/props 与 orientation 一致性），或 fc-brain brief.json --out spec.json。`;
}


/** 文章 → 分镜 brief 的完整 LLM 提示词：在分镜模板后追加文章任务约定（固定 metadata、AI 声明 CTA、只输出 JSON） */
export function articlePromptTemplate({article, orientation = 'vertical', source = '', title = ''} = {}) {
  const text = String(article || '').trim();
  if (!text) throw new Error('articlePromptTemplate: 文章内容为空');
  const ori = orientation === 'horizontal' ? 'horizontal' : 'vertical';
  const isH = ori === 'horizontal';
  const ctaScene = isH ? 'HCta' : 'Cta';
  const ctaProps = isH
    ? '{kicker:"AI 出片", lines:[{text:"这条视频全程由 AI 生成"},{text:"想学 AI 出片，关注我"}], button:"关注 FC引擎"}'
    : '{pill:"AI 出片", title:"想学 AI 出片，关注我", titleSize:104, lines:[{t:"这条视频全程由 AI 生成", kw:"AI 生成"}], button:"关注 FC引擎", flash:true}';
  return `${promptTemplate()}

========================================
下面是「文章 → 分镜 brief」任务，只输出一个 JSON 对象（不要 markdown 代码块，不要任何解释文字）：
${title ? `- 作品标题指定为: ${title}（引擎会强制采用，必须原样写进 title 和 search.title，也必须含 searchKeyword）\n` : ''}- orientation 固定为 "${ori}"，scene 必须从上面 orientation=${ori} 的场景目录里选。
- 搜索词是搜索流量入口，QC 会按连续子串原样检查：① title 必须原样包含 searchKeyword，并带一个差异化角度/后缀（别只写「搜索词：主题」，例如「搜索词：主题凭什么赚钱」），避免与同题旧片重名；② 第一个 beat 的 text 口播（或 props 里的 title/sub/titleLines/lines 大字）必须原样、连续出现 searchKeyword，不能拆开或改写（比如 searchKeyword 是「A的B」就不能拆成「A」+「B」或写成「A的都是什么B」）；③ cover.lines 第一行必须原样包含 searchKeyword；④ captions.emphasis 必须包含 searchKeyword 或含它的词。
- 文章里的事实/数字/观点只能来自原文，不要编；evidence 2-4 条（别超过 4 条，收藏终卡要排版），每条 {text, source}；text 每条 ≤ 50 字，source 要短（≤ 18 字，形如「作者 · 平台 · 日期」，不要带书名号/长标题/括号）；${source ? `source 优先用 "${source}"；` : ''}原文没写的来源不要编。
- saveReason：一句话 15-25 字（收藏理由，收藏终卡上排版空间有限，别写 30 字以上）。
- 不要输出 hook / points / quote / stat / compare / chart / cta 等旧字段；只写 beats。
- 不要输出 brand / voice / rate / disclosure / series / cover.footerA / cover.footerB / cover.footerSub（引擎固定合并）。
- 不要用 Broll / PointsImage / HCode 场景（工程里没有素材）。
- 总共 4-7 个 beats，每个口播 20-60 字，全片口播 180-260 字（约 40-60 秒，别写长）；口播稿口语化、一句一个意思；高亮词必须是 text 里出现过的词。
- 最后一个 beat 必须是 ${ctaScene}：text 必须明示「这条视频全程由 AI 生成」并引导「想学 AI 出片，关注我」；props 用 ${ctaProps}。
- cover.lines 三行：第一行大标题（size 104 左右，必须原样包含 searchKeyword）、第二行主打词（size 170 左右，带 hl）、第三行副行（size 58 左右）。
- publish（发布文案，单独出 publish.md）：{"titles": [标题, 可再给 1-2 个备选，第一个必须与 title 完全相同], "description": "80-150 字发布文案，必须含 searchKeyword 并明示 AI 生成", "hashtags": ["#话题1", ... 4-8 个，每个 # 开头不含空格，必含 #搜索词 与 #AI出片], "pinnedComment": "置顶评论一句，引导收藏/关注"}。文案只能基于原文与 brief 事实，不要编数据；不要出现网址、微信/二维码/私信领、绝对化用语（最/第一/顶级/唯一/100%/稳赚等）。
- 合规：不要出现「最/最优/最佳/顶级/绝对/100%/国家级」等绝对化用语，「第一/首个」也尽量避开。
${source ? `- 本文来源: ${source}\n` : ''}文章原文：
<<<ARTICLE
${text}
ARTICLE>>>`;
}
