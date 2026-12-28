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
  const brandName = String(specMeta.brand?.name || '').trim();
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
        text: brief.ctaText || [cta.title, ...cta.lines.map((l) => l.t)].filter(Boolean).join('。') || (brandName ? `关注${brandName}，获取更多内容。` : '关注我，获取更多内容。'),
        props: {
          kicker: cta.pill || '关注',
          lines: lines.map((l) => ({text: l.t})),
          button: cta.button || (brandName ? `关注 ${brandName}` : '关注我'),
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
      text: brief.ctaText || [cta.title, ...cta.lines.map((l) => l.t)].filter(Boolean).join('。') || (brandName ? `关注${brandName}，获取更多内容。` : '关注我，获取更多内容。'),
      props: {
        pill: cta.pill || '关注',
        title: cta.title || (brandName ? `关注 ${brandName}` : '关注我'),
        ...(lines.length ? {lines} : {}),
        button: cta.button || (brandName ? `关注 ${brandName}` : '关注我'),
        ...(cta.flash !== undefined ? {flash: cta.flash} : {}),
      },
      transition: 'fade',
    });
  }
  return ensureSaveLast(beats, orientation, brief, specMeta, evidence);
}

/* ================= 文档流（vertical-doc / meta.docreel） ================= */

const DOCREEL_TYPES = new Set(['docTiles', 'docQuote', 'docStat', 'docTerminal', 'docSave']);
const DOCREEL_COLORS = ['#FEA5FE', '#95AAFE', '#00C3FF', '#FFD166'];
const DOCREEL_SCENE_CHAPTER = {
  HookText: '开场', Checklist: '要点', StatNumber: '数据', Quote: '金句', Compare: '对比',
  Chapter: '章节', Recap: '回顾', Cta: '行动', SaveCard: '收藏关注',
  HTitle: '开场', HPoints: '要点', HCode: '拆解', HChart: '数据', HQuote: '金句', HCta: '行动', HSaveCard: '收藏关注',
};
const DOCREEL_SAVE_FILES = [
  {name: 'video.mp4', sub: '成片 · 1080×1920', color: '#00C3FF'},
  {name: 'cover.png', sub: '封面（已拼进片头）', color: '#FEA5FE'},
  {name: 'script.md', sub: '分镜脚本', color: '#95AAFE'},
  {name: 'subtitles.srt', sub: '字幕时间轴', color: '#FFD166'},
  {name: 'publish.md', sub: '发布文案 · 话题', color: '#35C838'},
  {name: 'qc-report.json', sub: '质检报告', color: '#8BE6FF'},
];

function docreelPad2(n) { return String(n).padStart(2, '0'); }
function docreelNoBrand(s) {
  if (typeof s !== 'string') return s;
  return s.replace(/\s*FC\s*引擎\s*/gi, '').replace(/[ \t]{2,}/g, ' ').trim();
}
function docreelSanitize(v) {
  if (typeof v === 'string') return docreelNoBrand(v);
  if (Array.isArray(v)) return v.map(docreelSanitize);
  if (v && typeof v === 'object') {
    const out = {};
    for (const [k, val] of Object.entries(v)) out[k] = docreelSanitize(val);
    return out;
  }
  return v;
}
function docreelSavePropsDefault() {
  return {
    headline: '想学 [[g|AI]] 出片', headlineAt: 0.1,
    big: '[[g|关注我]]', bigAt: 1.53,
    label: '这条视频的全部交付物 · 全程 AI 生成', labelAt: 0.23,
    filesAt: 0.3, fileGap: 0.13,
    files: DOCREEL_SAVE_FILES.map((f) => ({...f})),
    follow: '关注我', followAt: 1.53,
    saveBtn: '先收藏这一条', saveAt: 2.16,
    brand: null, brandAt: 1.68,
  };
}
function docreelIsSave(b) { return b && (b.scene === 'SaveCard' || b.scene === 'HSaveCard'); }
function docreelSplitBeats(beats) {
  const all = Array.isArray(beats) ? beats.filter((b) => b && typeof b === 'object' && b.id) : [];
  const nonSave = all.filter((b) => !docreelIsSave(b));
  const save = all.find(docreelIsSave) || null;
  return {all, nonSave, save};
}
function docreelDefaultChapters(beats) {
  const {all} = docreelSplitBeats(beats);
  const chapters = {};
  const hasChapter = all.some((b) => b.scene === 'Chapter' || b.scene === 'HChapter');
  if (!hasChapter) {
    all.forEach((b, i) => {
      chapters[b.id] = `${docreelPad2(i + 1)} / ${DOCREEL_SCENE_CHAPTER[b.scene] || '内容'}`;
    });
    return chapters;
  }
  let chapterNo = 0;
  let current = DOCREEL_SCENE_CHAPTER.HookText;
  for (const b of all) {
    if (b.scene === 'Chapter' || b.scene === 'HChapter') {
      chapterNo += 1;
      const p = b.props && typeof b.props === 'object' ? b.props : {};
      const title = docreelNoBrand(String(p.title || p.heading || '').replace(/[。！？!?，,；;：:].*$/, '')).trim();
      current = `${docreelPad2(chapterNo)} / ${Array.from(title).slice(0, 6).join('') || '章节'}`;
      chapters[b.id] = current;
    } else if (docreelIsSave(b)) {
      chapters[b.id] = DOCREEL_SCENE_CHAPTER[b.scene] || '收藏关注';
    } else if (b.scene === 'Cta' || b.scene === 'HCta') {
      chapters[b.id] = DOCREEL_SCENE_CHAPTER[b.scene] || '行动';
    } else if (b.scene === 'Recap') {
      if (chapterNo > 0) current = `${docreelPad2(chapterNo)} / 回顾`;
      else current = DOCREEL_SCENE_CHAPTER.Recap;
      chapters[b.id] = current;
    } else {
      chapters[b.id] = current;
    }
  }
  return chapters;
}
function docreelShortLabel(s, max = 3) {
  const t = docreelNoBrand(String(s ?? ''))
    .replace(/^[\s#*\-•·、，,。.!！?？"'“”‘’()（）【】\[\]]+/, '')
    .replace(/^第[一二三四五六七八九十\d]+[，,、.．:：\s]*/, '')
    .replace(/[，,。.!！?？:：；;].*$/, '')
    .trim();
  return Array.from(t).slice(0, max).join('') || '要点';
}
function docreelShortSentence(s, max = 18) {
  const t = docreelNoBrand(String(s || '').replace(/\s+/g, ' ').trim());
  return Array.from(t).slice(0, max).join('');
}
/** 按标点/长度折行，避免终端长句被硬截断 */
function docreelWrapText(s, max = 28) {
  const t = docreelNoBrand(String(s || '').replace(/\s+/g, ' ').trim());
  if (!t) return [];
  const chars = Array.from(t);
  if (chars.length <= max) return [t];
  const parts = t.match(/[^，,、；;：:。！？!?]+[，,、；;：:。！？!?]?/g) || [t];
  const lines = [];
  let cur = '';
  for (const part of parts) {
    if (Array.from(cur + part).length <= max) { cur += part; continue; }
    if (cur) { lines.push(cur); cur = ''; }
    const pc = Array.from(part);
    if (pc.length <= max) { cur = part; continue; }
    for (let i = 0; i < pc.length; i += max) lines.push(pc.slice(i, i + max).join(''));
  }
  if (cur) lines.push(cur);
  return lines;
}
function docreelTilePos(j) {
  return [j % 2 === 0 ? 60 : 560, 270 + Math.floor(j / 2) * 380];
}
function docreelDefaultTiles(nonSave) {
  const labels = [];
  const push = (s) => {
    const l = docreelShortLabel(s);
    if (l && l !== '要点' && !labels.includes(l)) labels.push(l);
  };
  // 有 Chapter 的文章优先用章节名（门槛 / 流量 / 发行端 / 成本 这类短标签）
  for (const b of nonSave) {
    if (labels.length >= 4) break;
    if (b.scene === 'Chapter' || b.scene === 'HChapter') {
      const p = b.props && typeof b.props === 'object' ? b.props : {};
      push(p.title || p.heading || '');
    }
  }
  if (labels.length < 2) {
    for (const b of nonSave.slice(1)) {
      if (labels.length >= 4) break;
      const p = b.props && typeof b.props === 'object' ? b.props : {};
      if (Array.isArray(p.items)) for (const it of p.items) {
        if (labels.length >= 4) break;
        if (it) push(typeof it === 'string' ? it : it.t || it.title || '');
      }
      if (labels.length < 4 && (p.heading || p.title)) push(p.heading || p.title);
    }
  }
  if (labels.length < 2) {
    for (const b of nonSave) { if (labels.length >= 2) break; push(b.props?.heading || b.props?.title || b.text || ''); }
  }
  for (const f of ['拆解', '结论', '行动', '要点']) { if (labels.length >= 2) break; if (!labels.includes(f)) labels.push(f); }
  return labels.slice(0, 4).map((label, j) => {
    const [left, top] = docreelTilePos(j);
    return {num: docreelPad2(j + 1), label, at: +(0.3 + j * 0.45).toFixed(2), left, top, color: DOCREEL_COLORS[j % DOCREEL_COLORS.length]};
  });
}
function docreelQuoteProps(b) {
  const p = b.props && typeof b.props === 'object' ? b.props : {};
  const lines = Array.isArray(p.lines) ? p.lines.map((l) => (typeof l === 'string' ? l : l?.text || l?.t || '')).filter(Boolean) : [];
  let line1 = lines[0] || '';
  let line2hl = lines[1] || '';
  if (!line1) {
    const parts = String(b.text || '').split(/[，,。.!！?？；;\n]/).map((s) => s.trim()).filter(Boolean);
    line1 = parts[0] || b.text || '';
    line2hl = parts[1] || line1;
  }
  line1 = Array.from(docreelNoBrand(line1)).slice(0, 20).join('');
  let line2pre = p.line2pre;
  if (line2pre === undefined) {
    const m = String(line2hl).match(/^(所以[，,]?|但是[，,]?|其实[，,]?|因为[，,]?|而是[，,]?)/);
    if (m) { line2pre = m[1]; line2hl = String(line2hl).slice(m[1].length); }
    else line2pre = '';
  }
  const line2At = 1.3;
  const hl = Array.from(docreelNoBrand(String(line2hl || ''))).slice(0, 20).join('') || line1;
  return {
    line1, line1At: 0.1, barAt: 0.5, barW: 760,
    line2pre, line2At, line2hl: hl,
    markAt: +(line2At + 0.25).toFixed(2),
    ...(p.source || p.by ? {attr: `— ${docreelNoBrand(String(p.source || p.by))}`, attrAt: 1.8} : {}),
  };
}
function docreelStatProps(b, nonSave) {
  const p = b.props && typeof b.props === 'object' ? b.props : {};
  let value = p.value;
  if (typeof value !== 'number' || !Number.isFinite(value)) {
    const m = String(b.text || '').match(/(\d+(?:\.\d+)?)/);
    value = m ? Number(m[1]) : nonSave.length;
  }
  const sub = docreelNoBrand(p.sub || '') || docreelShortSentence(b.text, 18);
  const lines = String(b.text || '').split(/[。；;\n]/).map((s) => s.trim()).filter(Boolean);
  const footnote = docreelNoBrand(p.footnote || lines[lines.length - 1] || '');
  return {
    label: docreelNoBrand(p.label || 'DATA · 原文数据'),
    value,
    suffix: p.suffix ?? '',
    countAt: 0.25, countDur: 1.0, pulseAt: 1.6,
    sub,
    barsAt: 0.4,
    bars: Array.isArray(p.bars) && p.bars.length
      ? p.bars.map((x) => ({...x, label: docreelNoBrand(x?.label)}))
      : [{label: '此前', display: '1×'}, {label: '现在', grow: true}],
    ...(footnote ? {footnote: Array.from(footnote).slice(0, 26).join('')} : {}),
  };
}
function docreelTerminalProps(b, brief) {
  const p = b.props && typeof b.props === 'object' ? b.props : {};
  const heading = docreelNoBrand(p.heading || p.title || '拆解要点');
  let rawLines = [];
  if (Array.isArray(p.items) && p.items.length) {
    let prevD = '';
    for (const it of p.items.slice(0, 4)) {
      if (typeof it === 'string') { rawLines.push(it); continue; }
      const t = docreelNoBrand(it?.t || it?.title || '');
      const d = docreelNoBrand(it?.d || it?.desc || '');
      if (t) rawLines.push(t);
      if (d && d !== t && d !== prevD) rawLines.push(d);
      prevD = d;
    }
  } else if (p.left || p.right) {
    rawLines = [p.left, p.right].filter((x) => x && typeof x === 'object').map((side) => {
      const label = docreelNoBrand(String(side.label || ''));
      const body = docreelNoBrand(String(side.t || side.d || ''));
      return label && body ? `${label}：${body}` : (body || label);
    }).filter(Boolean);
  } else if (Array.isArray(p.lines) && p.lines.length) {
    rawLines = p.lines.map((l) => (typeof l === 'string' ? l : l?.text || l?.t || '')).filter(Boolean);
  } else {
    rawLines = String(b.text || '').split(/[。！？；;\n]/).map((s) => s.trim()).filter((s) => s.length >= 4);
  }
  const lines = [];
  for (const s of rawLines) {
    for (const chunk of docreelWrapText(s, 28)) {
      if (chunk && lines.length < 9) lines.push(chunk);
    }
  }
  if (!lines.length) lines.push(docreelShortSentence(b.text || brief.title || '文章拆解', 28));
  let stageLabels = null;
  if (Array.isArray(p.items) && p.items.length) {
    stageLabels = p.items.map((it) => (typeof it === 'string' ? it : it?.t || it?.title || ''));
  } else if (p.left || p.right) {
    stageLabels = [p.left, p.right].filter((x) => x && x.label).map((x) => x.label);
  }
  const stages = stageLabels && stageLabels.length
    ? stageLabels.slice(0, 5).map((s, j, arr) => ({
        label: docreelShortLabel(s || `步骤${j + 1}`, 6),
        at: +(0.15 + j * 0.55).toFixed(2),
        ...(j === arr.length - 1 ? {hot: true} : {}),
      }))
    : [{label: '读原文', at: 0.15}, {label: '抓要点', at: 1.0, hot: true}];
  return {
    title: heading,
    windowTitle: 'article.md — 拆解',
    cmd: p.cmd || '$ fc create article.md',
    cmdAt: 0.15, cmdDur: 0.55,
    lines: lines.map((text, j) => ({
      at: +(0.75 + j * 0.42).toFixed(2),
      text,
      ...(j === lines.length - 1 ? {cursor: true} : {}),
    })),
    stages,
  };
}

/** 根据 beats 生成一套确定性的 meta.docreel（LLM 没给 docreel 时兜底，保证文章链路一定走文档流） */
export function docreelFromBeats(beats, brief = {}) {
  const {all, nonSave} = docreelSplitBeats(beats);
  if (nonSave.length < 2) throw new Error('docreel: beats 至少需要开场 + Cta 两个正片镜头');
  const first = nonSave[0];
  const cta = nonSave[nonSave.length - 1];
  const middle = nonSave.slice(1);
  const shots = [{
    type: 'docTiles',
    from: `@${first.id}`,
    to: `@${middle[0].id}`,
    fadeIn: 0.1, fadeOut: 0.08,
    props: {tiles: docreelDefaultTiles(nonSave)},
  }];
  for (let i = 0; i < middle.length; i++) {
    const b = middle[i];
    if (b.id === cta.id) break;
    const nextId = middle[i + 1]?.id || cta.id;
    const from = `@${b.id}`;
    const to = `@${nextId}`;
    if (b.scene === 'Quote' || (Array.isArray(b.props?.lines) && b.props.lines.length && b.scene !== 'Cta')) {
      shots.push({type: 'docQuote', from, to, fadeIn: 0.08, fadeOut: 0.08, props: docreelQuoteProps(b)});
    } else if (b.scene === 'StatNumber' || typeof b.props?.value === 'number') {
      shots.push({type: 'docStat', from, to, fadeIn: 0.08, fadeOut: 0.08, props: docreelStatProps(b, nonSave)});
    } else {
      shots.push({type: 'docTerminal', from, to, fadeIn: 0.08, fadeOut: 0.08, props: docreelTerminalProps(b, brief)});
    }
  }
  shots.push({
    type: 'docSave',
    from: `@${cta.id}`,
    to: '@end+0.5',
    fadeIn: 0.08, fadeOut: 0,
    props: docreelSavePropsDefault(),
  });
  return {chapters: docreelDefaultChapters(all), shots};
}

function docreelNormalizeTiles(props) {
  const p = {...props};
  if (!Array.isArray(p.tiles)) return p;
  p.tiles = p.tiles.map((t, j) => {
    const o = t && typeof t === 'object' ? {...t} : {label: String(t ?? '')};
    const [dl, dt] = docreelTilePos(j);
    return {
      ...o,
      num: String(o.num ?? docreelPad2(j + 1)),
      label: docreelShortLabel(o.label || '要点', 3),
      at: o.at ?? +(0.3 + j * 0.45).toFixed(2),
      left: Number.isFinite(o.left) ? o.left : dl,
      top: Number.isFinite(o.top) ? o.top : dt,
      color: typeof o.color === 'string' && /^#[0-9a-fA-F]{3,8}$/.test(o.color) ? o.color : DOCREEL_COLORS[j % DOCREEL_COLORS.length],
    };
  });
  return p;
}
function docreelNormalizeQuote(props) {
  const p = {...props};
  p.line1At = p.line1At ?? 0.1;
  p.barAt = p.barAt ?? 0.5;
  if (!Number.isFinite(p.barW)) p.barW = 760;
  p.line2pre = p.line2pre ?? '';
  p.line2At = p.line2At ?? 1.3;
  p.markAt = p.markAt ?? (typeof p.line2At === 'number' ? +(p.line2At + 0.25).toFixed(2) : 1.55);
  if (p.attr !== undefined && p.attrAt === undefined) p.attrAt = typeof p.line2At === 'number' ? +(p.line2At + 0.5).toFixed(2) : 1.8;
  return p;
}
function docreelNormalizeStat(props) {
  const p = {...props};
  p.value = typeof p.value === 'number' ? p.value : Number(p.value);
  if (!Number.isFinite(p.value)) p.value = 0;
  p.suffix = p.suffix ?? '';
  p.countAt = p.countAt ?? 0.25;
  p.countDur = p.countDur ?? 1.0;
  p.pulseAt = p.pulseAt ?? 1.6;
  p.barsAt = p.barsAt ?? 0.4;
  if (Array.isArray(p.bars)) {
    p.bars = p.bars.map((b) => {
      const o = b && typeof b === 'object' ? {...b} : {label: String(b ?? '')};
      if (o.grow === undefined && o.display === undefined) o.display = '1×';
      return o;
    });
  }
  return p;
}
function docreelNormalizeTerminal(props) {
  const p = {...props};
  if (typeof p.title !== 'string' || !p.title.trim()) p.title = '拆解要点';
  if (typeof p.windowTitle !== 'string' || !p.windowTitle.trim()) p.windowTitle = 'article.md — 拆解';
  if (typeof p.cmd !== 'string' || !p.cmd.trim()) p.cmd = '$ fc create article.md';
  p.cmdAt = p.cmdAt ?? 0.15;
  p.cmdDur = p.cmdDur ?? 0.55;
  if (!Array.isArray(p.lines)) p.lines = [];
  p.lines = p.lines.map((l, j) => {
    if (typeof l === 'string') return {at: +(0.75 + j * 0.42).toFixed(2), text: l};
    const o = l && typeof l === 'object' ? {...l} : {text: String(l ?? '')};
    o.at = o.at ?? +(0.75 + j * 0.42).toFixed(2);
    if (typeof o.text !== 'string') o.text = String(o.text ?? '');
    return o;
  }).filter((l) => l.text.trim());
  if (!Array.isArray(p.stages) || !p.stages.length) {
    p.stages = [{label: '读原文', at: 0.15}, {label: '抓要点', at: 1.0, hot: true}];
  } else {
    p.stages = p.stages.map((s, j) => {
      if (typeof s === 'string') return {label: s, at: +(0.15 + j * 0.55).toFixed(2)};
      const o = s && typeof s === 'object' ? {...s} : {label: String(s ?? '')};
      o.at = o.at ?? +(0.15 + j * 0.55).toFixed(2);
      if (typeof o.label !== 'string' || !o.label.trim()) o.label = `步骤${j + 1}`;
      return o;
    });
  }
  return p;
}

/** 归一化 LLM 给的 docreel：补齐默认 props/时间、固定 docSave 在最后、清掉品牌字眼；不合法直接抛错让重试 */
export function normalizeDocReel(input, beats, brief = {}, {template = ''} = {}) {
  const {all, nonSave} = docreelSplitBeats(beats);
  if (nonSave.length < 2) throw new Error('docreel: beats 至少需要开场 + Cta 两个正片 beat（SaveCard 自动附加，不用写进 beats）');
  if (input === undefined || input === null) return docreelFromBeats(beats, brief);
  if (typeof input !== 'object' || Array.isArray(input)) throw new Error('brief.docreel 必须是对象 {chapters?, shots:[...]}');
  const src = docreelSanitize(input);
  const first = nonSave[0];
  const cta = nonSave[nonSave.length - 1];
  const chapters = {...docreelDefaultChapters(all)};
  if (src.chapters && typeof src.chapters === 'object' && !Array.isArray(src.chapters)) {
    for (const [k, v] of Object.entries(src.chapters)) {
      if (all.some((b) => b.id === k) && typeof v === 'string' && v.trim()) chapters[k] = v.trim();
    }
  }
  const shotsIn = Array.isArray(src.shots) ? src.shots : [];
  if (!shotsIn.length) throw new Error('brief.docreel.shots 必须是非空数组');
  const shots = [];
  let saveIn = null;
  for (const s of shotsIn) {
    if (!s || typeof s !== 'object' || Array.isArray(s)) throw new Error('brief.docreel.shots 每项必须是 {type, from, to, props}');
    if (s.type === 'docStage') throw new Error('brief.docreel: 文章链路没有截图素材，不能用 docStage（只用 docTiles / docQuote / docStat / docTerminal / docSave）');
    if (s.type === 'docSave') { saveIn = s; continue; }
    if (!DOCREEL_TYPES.has(s.type)) throw new Error(`brief.docreel: 未知镜头类型 "${s.type}"，可选: docTiles, docQuote, docStat, docTerminal, docSave`);
    const rawProps = s.props && typeof s.props === 'object' && !Array.isArray(s.props) ? {...s.props} : {};
    let props;
    if (s.type === 'docTiles') props = docreelNormalizeTiles(rawProps);
    else if (s.type === 'docQuote') props = docreelNormalizeQuote(rawProps);
    else if (s.type === 'docStat') props = docreelNormalizeStat(rawProps);
    else props = docreelNormalizeTerminal(rawProps);
    shots.push({
      type: s.type,
      from: s.from,
      to: s.to,
      fadeIn: typeof s.fadeIn === 'number' && s.fadeIn >= 0 ? s.fadeIn : 0.08,
      fadeOut: typeof s.fadeOut === 'number' && s.fadeOut >= 0 ? s.fadeOut : 0.08,
      props,
    });
  }
  if (shots.length < 2) throw new Error('brief.docreel.shots 除 docSave 外至少需要 2 个镜头（开场 + 至少一个中段）');
  // 首尾锚点固定：从第一个正片 beat 开始，到 Cta beat 结束；缺失的 from/to 用相邻镜头衔接
  shots[0].from = `@${first.id}`;
  shots[shots.length - 1].to = `@${cta.id}`;
  for (let i = 1; i < shots.length; i++) if (shots[i].from == null || shots[i].from === '') shots[i].from = shots[i - 1].to ?? null;
  for (let i = shots.length - 2; i >= 0; i--) if (shots[i].to == null || shots[i].to === '') shots[i].to = shots[i + 1].from ?? null;
  for (const s of shots) {
    if (s.from == null) s.from = `@${first.id}`;
    if (s.to == null) s.to = `@${cta.id}`;
  }
  const defaults = docreelSavePropsDefault();
  const saveRaw = saveIn && saveIn.props && typeof saveIn.props === 'object' && !Array.isArray(saveIn.props) ? saveIn.props : {};
  const saveProps = {...defaults, ...saveRaw, brand: null};
  if (!Array.isArray(saveProps.files) || !saveProps.files.length) saveProps.files = defaults.files;
  saveProps.files = saveProps.files.map((f, j) => {
    if (typeof f === 'string') return {name: docreelNoBrand(f), sub: '', color: DOCREEL_COLORS[j % DOCREEL_COLORS.length]};
    const o = f && typeof f === 'object' ? {...f} : {};
    return {...o, name: docreelNoBrand(String(o.name || `file-${j + 1}`)), sub: docreelNoBrand(String(o.sub || ''))};
  });
  saveProps.headline = docreelNoBrand(String(saveProps.headline || '')) || defaults.headline;
  saveProps.big = docreelNoBrand(String(saveProps.big || '')) || defaults.big;
  saveProps.label = docreelNoBrand(String(saveProps.label ?? defaults.label));
  saveProps.follow = docreelNoBrand(String(saveProps.follow ?? defaults.follow));
  saveProps.saveBtn = docreelNoBrand(String(saveProps.saveBtn ?? defaults.saveBtn));
  for (const k of ['headlineAt', 'bigAt', 'labelAt', 'filesAt', 'fileGap', 'followAt', 'saveAt', 'brandAt']) {
    if (saveProps[k] === undefined) saveProps[k] = defaults[k];
  }
  shots.push({
    type: 'docSave',
    from: `@${cta.id}`,
    to: '@end+0.5',
    fadeIn: typeof saveIn?.fadeIn === 'number' && saveIn.fadeIn >= 0 ? saveIn.fadeIn : 0.08,
    fadeOut: 0,
    props: saveProps,
  });
  return {chapters, shots};
}

/**
 * brief（JSON 对象）→ 合法 spec v2
 * 必填: title / evidence（证据+来源）/ saveReason（收藏理由）/ searchKeyword（目标搜索词）
 * 可选: orientation(vertical|horizontal) / structure(opinion|debunk|case|pitfall|sop|data|counter) /
 *       theme / slug / audience/style/goal / brand / voice / rate / search / series / save /
 *       hook / points / quote / stat / chart / compare / myth/truth / theirs/rebuttal / cta / beats / disclosure
 */
export function briefToSpec(brief, {orientation, template} = {}) {
  if (!brief || typeof brief !== 'object' || Array.isArray(brief)) throw new Error('brief 必须是 JSON 对象');
  if (!brief.title || typeof brief.title !== 'string') throw new Error('brief 缺少 title');
  const ori = orientation || brief.orientation || 'vertical';
  const conf = ORIENTATIONS[ori];
  if (!conf) throw new Error(`未知 orientation "${ori}"，可选: ${Object.keys(ORIENTATIONS).join(', ')}`);
  const tpl = template === true ? '' : String(template || '').trim();
  const wantDocReel = tpl === 'vertical-doc' || brief.docreel !== undefined;
  if (tpl === 'vertical-doc' && ori !== 'vertical') throw new Error('模板 vertical-doc 只支持竖屏（orientation=vertical）');
  if (wantDocReel && ori !== 'vertical') throw new Error('meta.docreel 只支持竖屏（横屏请用 H* 场景）');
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
  const mergedBrand = {...base.meta.brand, ...brandIn};
  // brand.name 为空时不继承 defaultSpec 里的 fcloop 默认品牌
  const brand = String(mergedBrand.name || '').trim() ? mergedBrand : {name: '', tagline: brandIn.tagline || '', footer: brandIn.footer || ''};
  const theme = brief.theme || conf.theme;
  const deliverName = brief.deliverName || title;
  const coverLines = brief.cover?.lines?.length
    ? brief.cover.lines
    : [{text: searchTitle, size: ori === 'horizontal' ? 120 : 150, ...(searchTitle.includes(kw) ? {hl: kw} : {})}];
  const specMeta = {
    title: searchTitle,
    slug,
    deliverName,
    category: brief.category || conf.category,
    tag: brief.tag || brand.name || STRUCTURES[structure].label,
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
      // 没填品牌时不要继承 defaultSpec 里的「抖音搜索「fcloop」」落款
      ...(String(brand.name || '').trim() ? {} : {footerSub: ''}),
      ...(brief.cover || {}),
    },
    deliver: {
      dir: brief.deliver?.dir || '~/桌面/video',
      file: brief.deliver?.file || `${title}_${conf.suffix}.mp4`,
      cover: brief.deliver?.cover || `${title}_${conf.suffix}_封面.png`,
    },
    intent: intentFromBrief(brief, ori),
    ...(brief.ttsProvider ? {ttsProvider: brief.ttsProvider} : {}),
  };
  specMeta.cover.lines = coverLines;
  specMeta.cover.title = searchTitle;

  const beats = buildBeats(brief, ori, specMeta, evidence);
  if (wantDocReel) specMeta.docreel = normalizeDocReel(brief.docreel, beats, brief, {template: tpl});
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
  Checklist: '要点清单 2-4 条（超过 4 条自动变紧凑）：{heading:"标题", items:[{t:"要点标题", d:"一句解释", kw:"该条口播里原样出现、不超过 11 字、不含标点的词"}]}',
  StatNumber: '单个大数字（占比/金额/倍数）：{label:"标签", value:20, suffix:"%", sub:"一句解读"}',
  Compare: '左右两栏对照：{heading:"你以为 vs 其实", left:{label:"你以为", t:"左标题", d:"解释"}, right:{label:"其实", t:"右标题", d:"解释"}}',
  Quote: '金句页（竖屏 lines 是字符串数组，第二行自动黄色）：{lines:["第一行","第二行"], source:"出处"}（默认 92px，行太长可给 size 降低）',
  Chapter: '章节过渡页：{num:"01", title:"章节标题", hl:"高亮词", sub:"副标题"}',
  Recap: '回顾页（网格总结）：{heading:"回顾", items:[{t:"要点", d:"解释"}]}',
  PointsImage: '全幅图片逐图切镜（图片须已在工程 public/ 下）：{heading:"标题", items:[{img:"img/a.jpg", t:"标题", d:"解释", pos:"50% 50%"}]}',
  Broll: '视频素材当背景（工程 public/ 下 mp4）：{video:"video/fc-intro.mp4", title:"叠字", hl:"高亮", sub:"副句"}',
  Cta: '结尾行动号召：{pill:"小标签", title:"想学 AI 出片，关注我", titleSize:104, lines:[{t:"补充口播/字幕", kw:"高亮词"}], button:"关注我", flash:true}（title 默认 124px，超过 8 个汉字请给 titleSize 96-108）',
  HTitle: '横屏片头：{index:"01", tag:"标签", lines:[{text:"第一行",size:120},{text:"第二行",hl:"高亮"}], sub:"副句"}',
  HPoints: '横屏要点：{kicker:"观点", title:"标题", items:[{tag:"01", title:"要点", desc:"解释"}]}',
  HCode: '横屏代码：{file:"a.mjs", lang:"js", lines:["代码行"], highlight:[1,2]}',
  HChart: '横屏条形图：{kicker:"数据", title:"标题", bars:[{label:"A", value:10},{label:"B", value:20}], source:"来源"}',
  HQuote: '横屏金句：{lines:[{text:"第一行",size:84},{text:"第二行",size:84}], by:"出处"}',
  HCta: '横屏结尾：{kicker:"关注", lines:[{text:"行动号召"}], button:"关注我"}',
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
  return `你是短视频分镜 brief 生成器：把一篇文章/素材拆成可直接出片的「分镜 beats」。只输出一个 JSON 对象（不要 markdown 代码块），必须通过 fc-brain 的 brief 校验：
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
    {"id": "cta", "scene": "Cta", "text": "这条视频由 AI 生成。想学 AI 出片，关注我。", "props": {"pill": "AI 出片", "title": "想学 AI 出片，关注我", "titleSize": 104, "lines": [{"t": "这条视频由 AI 生成", "kw": "AI 生成"}], "button": "关注我", "flash": true}, "transition": "fade"}
  ]
}

旧字段（不写 beats 时才走，按 structure 套固定顺序，不推荐）：hook / points / quote / stat / compare / chart / cta 等。
输出后运行：fc brief <project> --from brief.json（会校验 scene/text/props 与 orientation 一致性），或 fc-brain brief.json --out spec.json。`;
}


/** 文章 → 分镜 brief 的完整 LLM 提示词：在分镜模板后追加文章任务约定（固定 metadata、AI 声明 CTA、只输出 JSON） */
export function articlePromptTemplate({article, orientation = 'vertical', source = '', title = '', template = ''} = {}) {
  const text = String(article || '').trim();
  if (!text) throw new Error('articlePromptTemplate: 文章内容为空');
  const ori = orientation === 'horizontal' ? 'horizontal' : 'vertical';
  const isH = ori === 'horizontal';
  const isDocReel = !isH && template === 'vertical-doc';
  const ctaScene = isH ? 'HCta' : 'Cta';
  const ctaProps = isH
    ? '{kicker:"AI 出片", lines:[{text:"这条视频全程由 AI 生成"},{text:"想学 AI 出片，关注我"}], button:"关注我"}'
    : '{pill:"AI 出片", title:"想学 AI 出片，关注我", titleSize:104, lines:[{t:"这条视频全程由 AI 生成", kw:"AI 生成"}], button:"关注我", flash:true}';
  return `${promptTemplate()}

========================================
下面是「文章 → 分镜 brief」任务，只输出一个 JSON 对象（不要 markdown 代码块，不要任何解释文字）：
${title ? `- 作品标题指定为: ${title}（引擎会强制采用，必须原样写进 title 和 search.title，也必须含 searchKeyword）\n` : ''}- orientation 固定为 "${ori}"，scene 必须从上面 orientation=${ori} 的场景目录里选。
- 搜索词是搜索流量入口，QC 会按连续子串原样检查：① title 必须原样包含 searchKeyword，并带一个差异化角度/后缀（优先直接使用文章原标题；后缀只能取原文词句，别只写「搜索词：主题」，也绝不能编造原文没有的数量/结论，例如原文写「十个原因」就不能改成「4个坑」）；② 第一个 beat 的 text 口播（或 props 里的 title/sub/titleLines/lines 大字）必须原样、连续出现 searchKeyword，不能拆开或改写（比如 searchKeyword 是「A的B」就不能拆成「A」+「B」或写成「A的都是什么B」）；③ cover.lines 第一行必须原样包含 searchKeyword；④ captions.emphasis 必须包含 searchKeyword 或含它的词。
- **忠实原文（硬规则，引擎逐句校验）**：beats[].text 口播（最后一个 ${ctaScene} 除外）必须逐字摘自原文——只能整句照抄、按原文顺序拼接或删去整句；严禁改写、缩写、扩写、换词、概括、合并条目、调换顺序、改动数字/序号/结论。原文写「十个原因」就必须逐条保留十个原因，不能概括成「4个坑」或自造分类、标题、数量。整条 beats 按原文从头到尾的先后顺序摘取：hook 只摘原文开头句，不要提前使用后文句子；照抄时逐字复制（不要凭记忆重写、不要漏字如把「不是说」写成「不是」），除了删去整句不要改任何一个字。引擎会在原文中逐句查找，找不到或顺序不对会打回重试。
- 文章里的事实/数字/观点只能来自原文，不要编；画面短标签 / cover / saveReason / publish 也只能用原文词句或原文关键词，不得添加原文没有的说法、结论、数字；evidence 2-4 条（别超过 4 条，收藏终卡要排版），每条 {text, source}；text 每条 ≤ 50 字，source 要短（≤ 18 字，形如「作者 · 平台 · 日期」，不要带书名号/长标题/括号）；${source ? `source 优先用 "${source}"；` : ''}原文没写的来源不要编。
- saveReason：一句话 15-25 字（收藏理由，收藏终卡上排版空间有限，别写 30 字以上）。
- 不要输出 hook / points / quote / stat / compare / chart / cta 等旧字段；只写 beats${isDocReel ? '（不要输出 docreel：文档流镜头由引擎按 beats 逐条自动生成）' : ''}。
- 不要输出 brand / voice / rate / disclosure / series / cover.footerA / cover.footerB / cover.footerSub（引擎固定合并）。
- 不要用 Broll / PointsImage / HCode 场景（工程里没有素材）。
- 总共 4-30 个 beats（原文条目多时按原文顺序逐条拆，如十个原因就十条，不得压缩成更少条目；尽量保留原文全部句子，每个原因的核心句、解释句、举例句都拆进对应 beat，不要只留标题句或把多段合并成一句）；每个口播照抄原文整句（20-160 字），全片口播长度随原文内容，不硬卡 40-60 秒；不要做口语化改写；高亮词必须是 text 里出现过的词。
- Checklist / Compare / Recap / StatNumber 的 kw 必须是该 beat 的 text 里原样、连续出现的词，≤11 字且不含标点/空格（字幕会按标点切分，含标点或太长会找不到，QC 直接打回）；props 的 t / d / heading / label 也用原文词句，不要自造简称或概括。
- 最后一个 beat 必须是 ${ctaScene}：text 必须明示「这条视频全程由 AI 生成」并引导「想学 AI 出片，关注我」；props 用 ${ctaProps}。
${isDocReel ? `- 【文档流 vertical-doc】画面由引擎按 beats 逐条自动生成文档流镜头（meta.docreel.shots），每 1-2 个 beat 一个镜头；不要输出 docreel 字段。为了让自动镜头信息清楚，每个 beat 的 props 尽量按下面写（都用原文词句，不要自造简称或概括）：
  - Chapter：{title:"2-6字章节名"}；Checklist / Recap：{heading, items:[{t, d, kw}]}；Compare：{heading, left:{label,t,d}, right:{label,t,d}}；Quote：{lines:["原文金句第一行", "原文金句第二行"], source?}；StatNumber：{label, value, suffix?, sub, footnote?}（value 必须是原文数字）。
  - 文案不要出现任何品牌名称或营销字样（只写通用引导：关注我 / 先收藏这一条）。` : ''}
- cover.lines 三行：第一行大标题（size 104 左右，必须原样包含 searchKeyword）、第二行主打词（size 170 左右，带 hl）、第三行副行（size 58 左右）。
- publish（发布文案，单独出 publish.md）：{"titles": [标题, 可再给 1-2 个备选，第一个必须与 title 完全相同], "description": "80-150 字发布文案，必须含 searchKeyword 并明示 AI 生成", "hashtags": ["#话题1", ... 4-8 个，每个 # 开头不含空格，必含 #搜索词 与 #AI出片], "pinnedComment": "置顶评论一句，引导收藏/关注"}。文案只能基于原文与 brief 事实、优先引用原文原句/原词，不要编数据或改写原意；不要出现网址、微信/二维码/私信领、绝对化用语（最/第一/顶级/唯一/100%/稳赚等）。
- 合规：不要出现「最/最优/最佳/顶级/绝对/100%/国家级」等绝对化用语，「第一/首个」也尽量避开。
${source ? `- 本文来源: ${source}\n` : ''}文章原文：
<<<ARTICLE
${text}
ARTICLE>>>`;
}

export {analystPrompt, normalizeAnalysis, directorPrompt, normalizePlan, buildV3Spec, v3RepairPrompt, checkV3Verbatim, componentCatalog, layoutCatalog, componentSignature, verbatimNorm as v3VerbatimNorm, locateInArticle, V3_GUIDE, renderPromptTemplate, KNOWLEDGE_DIR, PROMPTS_DIR} from './v3.mjs';
