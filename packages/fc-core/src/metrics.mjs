// 数据回流与复盘（P1-8）：发布后 24h/3d/7d 指标录入 → 按模板/结构/hook/封面/时长聚合 → 周报 + A/B
// 存储位置默认 KIT/.state/metrics.json，可用 FC_METRICS 覆盖（测试隔离用）
import path from 'node:path';
import {KIT, readJson, writeJson, ensureDir} from '../pipeline/common.mjs';

export const WINDOWS = ['24h', '3d', '7d'];
export const AB_TYPES = ['hook', 'cover'];

const PERCENT_FIELDS = ['fiveSecRetention', 'completionRate', 'searchShare'];
const COUNT_FIELDS = ['views', 'likes', 'comments', 'favorites', 'shares', 'follows'];
const METRIC_FIELDS = [...COUNT_FIELDS, ...PERCENT_FIELDS];

export function metricsFile() {
  return process.env.FC_METRICS || path.join(KIT, '.state', 'metrics.json');
}

function nowIso() {
  return new Date().toISOString();
}

export function loadMetrics() {
  const data = readJson(metricsFile(), {version: 1, entries: []});
  if (!data || typeof data !== 'object' || !Array.isArray(data.entries)) return {version: 1, entries: [], updatedAt: null};
  return {version: 1, ...data};
}

export function saveMetrics(store) {
  const file = metricsFile();
  ensureDir(path.dirname(file));
  writeJson(file, {version: 1, ...store, updatedAt: nowIso()});
  return file;
}

/** 百分比归一：0.35 / "35%" / 35 → 0.35（夹在 0..1） */
export function normalizePercent(v) {
  if (v === undefined || v === null || v === '') return 0;
  let n = typeof v === 'string' ? Number(v.trim().replace(/%$/, '')) : Number(v);
  if (!Number.isFinite(n)) return 0;
  if (typeof v === 'string' && /%$/.test(v.trim())) n = n / 100;
  else if (n > 1) n = n / 100;
  return +Math.max(0, Math.min(1, n)).toFixed(4);
}

function normalizeCount(v) {
  const n = Number(v);
  return Number.isFinite(n) && n >= 0 ? Math.max(0, Math.round(n)) : 0;
}

export function normalizeMetrics(m = {}) {
  const out = {};
  for (const k of COUNT_FIELDS) out[k] = normalizeCount(m[k]);
  for (const k of PERCENT_FIELDS) out[k] = normalizePercent(m[k]);
  return out;
}

/** 派生率 + 综合分（0..1）：留存 .35 + 收藏率 .25 + 完播 .20 + 搜索占比 .10 + 涨粉率 .10 */
export function deriveMetrics(m = {}) {
  const n = normalizeMetrics(m);
  const views = n.views || 0;
  const favoriteRate = views ? +(n.favorites / views).toFixed(4) : normalizePercent(m.favoriteRate);
  const commentRate = views ? +(n.comments / views).toFixed(4) : 0;
  const followRate = views ? +(n.follows / views).toFixed(4) : normalizePercent(m.followRate);
  const compositeScore = +(
    n.fiveSecRetention * 0.35 +
    favoriteRate * 0.25 +
    n.completionRate * 0.2 +
    n.searchShare * 0.1 +
    followRate * 0.1
  ).toFixed(4);
  return {...n, favoriteRate, commentRate, followRate, compositeScore};
}

export function durationBucket(sec) {
  const n = Number(sec);
  if (!Number.isFinite(n) || n <= 0) return 'unknown';
  if (n < 30) return '<30s';
  if (n <= 60) return '30-60s';
  return '>60s';
}

function enrichFromProject(input) {
  if (!input.project) return {};
  const spec = readJson(path.join(input.project, 'scripts', 'spec.json'), null);
  if (!spec) return {};
  const cfg = readJson(path.join(input.project, 'fc.config.json'), {});
  const meta = spec.meta || {};
  const first = spec.beats?.[0] || {};
  const firstText = [first.text, first.props?.title, first.props?.sub].filter(Boolean).join(' ') || null;
  const coverLine = (meta.cover?.lines || []).map((l) => (typeof l === 'string' ? l : l?.text || '')).filter(Boolean)[0] || meta.cover?.title || null;
  return {
    title: input.title || meta.title || null,
    slug: input.slug || meta.slug || cfg.slug || null,
    template: input.template || cfg.template || meta.template || null,
    structure: input.structure || meta.structure || null,
    hook: input.hook || firstText,
    cover: input.cover || coverLine,
  };
}

function entryId(e) {
  const base = e.project || e.slug || e.title || 'unknown';
  const ab = e.abType && e.variant ? `:${e.abType}=${e.variant}` : '';
  return `${base}:${e.window}${ab}`;
}

/** 录入/更新一条指标；同一 id（工程/slug/标题 + 窗口 + A/B变体）覆盖更新 */
export function recordMetrics(input = {}) {
  if (!input || typeof input !== 'object') throw new Error('指标必须是对象');
  const enriched = enrichFromProject(input);
  const title = input.title || enriched.title;
  if (!input.project && !input.slug && !title) throw new Error('至少提供 project / slug / title 之一');
  const window = input.window || '24h';
  if (!WINDOWS.includes(window)) throw new Error(`window 可选: ${WINDOWS.join('|')}`);
  const abType = input.abType || (input.variant ? 'hook' : null);
  if (abType && !AB_TYPES.includes(abType)) throw new Error(`abType 可选: ${AB_TYPES.join('|')}`);
  const rawMetrics = input.metrics && typeof input.metrics === 'object' ? input.metrics : Object.fromEntries(METRIC_FIELDS.filter((k) => input[k] !== undefined).map((k) => [k, input[k]]));
  const derived = deriveMetrics(rawMetrics);
  const entry = {
    id: input.id || null,
    slug: input.slug || enriched.slug || null,
    project: input.project || null,
    title: title || null,
    template: input.template || enriched.template || null,
    structure: input.structure || enriched.structure || null,
    hook: input.hook || enriched.hook || null,
    cover: input.cover || enriched.cover || null,
    durationSec: input.durationSec !== undefined ? Number(input.durationSec) : null,
    publishedAt: input.publishedAt || null,
    recordedAt: input.recordedAt || nowIso(),
    window,
    variant: input.variant || null,
    abType: abType || null,
    metrics: derived,
    note: input.note || '',
  };
  if (entry.id === null) entry.id = entryId(entry);
  const store = loadMetrics();
  const idx = store.entries.findIndex((e) => e.id === entry.id);
  const created = idx < 0;
  if (created) store.entries.push(entry);
  else store.entries[idx] = {...store.entries[idx], ...entry};
  saveMetrics(store);
  return {entry, created, file: metricsFile(), total: store.entries.length};
}

function avg(list, fn) {
  if (!list.length) return 0;
  return +(list.reduce((s, x) => s + (Number(fn(x)) || 0), 0) / list.length).toFixed(4);
}

function aggregateGroup(entries) {
  return {
    count: entries.length,
    views: avg(entries, (e) => e.metrics?.views),
    fiveSecRetention: avg(entries, (e) => e.metrics?.fiveSecRetention),
    completionRate: avg(entries, (e) => e.metrics?.completionRate),
    favoriteRate: avg(entries, (e) => e.metrics?.favoriteRate),
    commentRate: avg(entries, (e) => e.metrics?.commentRate),
    searchShare: avg(entries, (e) => e.metrics?.searchShare),
    followRate: avg(entries, (e) => e.metrics?.followRate),
    compositeScore: avg(entries, (e) => e.metrics?.compositeScore),
  };
}

/** 按维度聚合：template / structure / hook / cover / duration（同一片优先取最新窗口，默认 7d，避免重复计数） */
export function summarize(entries, {window = null} = {}) {
  const byKey = new Map();
  for (const e of entries || []) {
    const k = `${e.project || e.slug || e.title || e.id}|${e.variant ? `${e.abType || 'hook'}:${e.variant}` : ''}`;
    const prev = byKey.get(k);
    if (!prev) {
      byKey.set(k, e);
      continue;
    }
    if (window) {
      if (e.window === window && prev.window !== window) byKey.set(k, e);
      else if (window === '7d' || window === '3d') {
        const rank = {['24h']: 0, ['3d']: 1, ['7d']: 2};
        if ((rank[e.window] ?? -1) > (rank[prev.window] ?? -1)) byKey.set(k, e);
      }
    } else {
      const rank = {'24h': 0, '3d': 1, '7d': 2};
      if ((rank[e.window] ?? -1) > (rank[prev.window] ?? -1)) byKey.set(k, e);
    }
  }
  const uniq = [...byKey.values()];
  const dims = {
    template: (e) => e.template || 'unknown',
    structure: (e) => e.structure || 'unknown',
    hook: (e) => e.hook || 'unknown',
    cover: (e) => e.cover || 'unknown',
    duration: (e) => durationBucket(e.durationSec),
  };
  const out = {};
  for (const [dim, fn] of Object.entries(dims)) {
    const groups = new Map();
    for (const e of uniq) {
      const k = fn(e);
      if (!groups.has(k)) groups.set(k, []);
      groups.get(k).push(e);
    }
    out[dim] = [...groups.entries()]
      .map(([key, list]) => ({key, ...aggregateGroup(list)}))
      .sort((a, b) => b.compositeScore - a.compositeScore || b.views - a.views);
  }
  return {count: uniq.length, summaries: out, entries: uniq};
}

function inRange(iso, fromMs, toMs) {
  const t = Date.parse(iso || '');
  if (!Number.isFinite(t)) return false;
  return t >= fromMs && t <= toMs;
}

/** 周报：最近 days 天（按 recordedAt/publishedAt）录入的指标聚合 + 头部/尾部片 */
export function weeklyReport({days = 7, now = Date.now(), window = null} = {}) {
  const toMs = typeof now === 'number' ? now : Date.parse(now);
  const fromMs = toMs - days * 86400 * 1000;
  const all = loadMetrics().entries;
  const entries = all.filter((e) => inRange(e.recordedAt || e.publishedAt, fromMs, toMs));
  const s = summarize(entries, {window});
  const ranked = s.entries
    .slice()
    .sort((a, b) => (b.metrics?.compositeScore || 0) - (a.metrics?.compositeScore || 0))
    .map((e) => ({id: e.id, title: e.title, template: e.template, structure: e.structure, window: e.window, compositeScore: e.metrics?.compositeScore ?? 0, metrics: e.metrics}));
  return {
    from: new Date(fromMs).toISOString(),
    to: new Date(toMs).toISOString(),
    days,
    count: entries.length,
    recordedTotal: all.length,
    summaries: s.summaries,
    top: ranked.slice(0, 5),
    bottom: ranked.slice(-5).reverse(),
    entries: s.entries,
  };
}

/** A/B 报告：按 abType（hook|cover）分变体聚合，给出胜出变体 */
export function abReport(type = 'hook') {
  const abType = type || 'hook';
  if (!AB_TYPES.includes(abType)) throw new Error(`abType 可选: ${AB_TYPES.join('|')}`);
  const entries = loadMetrics().entries.filter((e) => e.abType === abType && e.variant);
  const latestByKey = new Map();
  const rank = {'24h': 0, '3d': 1, '7d': 2};
  for (const e of entries) {
    const k = `${e.project || e.slug || e.title || e.id}|${e.variant}`;
    const prev = latestByKey.get(k);
    if (!prev || (rank[e.window] ?? -1) > (rank[prev.window] ?? -1)) latestByKey.set(k, e);
  }
  const uniq = [...latestByKey.values()];
  const variants = new Map();
  for (const e of uniq) {
    const v = e.variant;
    if (!variants.has(v)) variants.set(v, []);
    variants.get(v).push(e);
  }
  const rows = [...variants.entries()]
    .map(([variant, list]) => ({variant, ...aggregateGroup(list)}))
    .sort((a, b) => b.compositeScore - a.compositeScore || b.count - a.count);
  const minCount = 3;
  const eligible = rows.filter((r) => r.count >= minCount);
  const winner = eligible[0] || null;
  return {
    type: abType,
    count: uniq.length,
    variants: rows,
    winner: winner ? winner.variant : null,
    recommendation: winner
      ? `变体 ${winner.variant} 领先（综合分 ${winner.compositeScore}，样本 ${winner.count}），可放量`
      : rows.length
        ? `样本不足（每组需 ≥${minCount} 条才能判定胜负），当前 ${rows.map((r) => `${r.variant}:${r.count}`).join(' ')}`
        : '暂无 A/B 数据：先 fc metrics plan <project> 生成 3 版 hook / 3 版封面，发布时带 variant 录入',
  };
}

/** 生成 3 版 hook + 3 版封面 A/B 方案 → <project>/out/ab-plan.json */
export function abPlan(project, {out = null} = {}) {
  const dir = path.resolve(project);
  const spec = readJson(path.join(dir, 'scripts', 'spec.json'), null);
  if (!spec) throw new Error(`找不到 ${path.join(dir, 'scripts', 'spec.json')}`);
  const meta = spec.meta || {};
  const kw = meta.search?.keyword || meta.title || '这件事';
  const title = meta.title || kw;
  const saveReason = meta.save?.reason || '先存下来，用的时候照着做';
  const first = spec.beats?.[0] || {};
  const origHook = first.text || first.props?.title || meta.hook || title;
  const coverLines = (meta.cover?.lines || []).map((l) => (typeof l === 'string' ? l : l?.text || '')).filter(Boolean);
  const variants = {
    hook: [
      {id: 'A', label: '原版', text: origHook},
      {id: 'B', label: '反常识/痛点提问', text: `${kw}？90% 的人第一步就做错了`},
      {id: 'C', label: '数字清单', text: `${kw}：3 个立刻能用的方法`},
    ],
    cover: [
      {id: 'A', label: '原版', lines: coverLines.length ? coverLines : [title]},
      {id: 'B', label: '搜索词 + 数字', lines: [kw, '3 步搞定']},
      {id: 'C', label: '收藏理由', lines: [kw, saveReason.slice(0, 12)]},
    ],
  };
  const plan = {
    project: dir,
    slug: meta.slug || null,
    title,
    keyword: kw,
    generatedAt: nowIso(),
    variants,
    usage: '同一标题/结构分别发布 A/B/C 变体，录入指标时带 --abType=hook|cover --variant=A|B|C；每组 ≥3 条再看 fc metrics ab',
  };
  const file = out ? path.resolve(out) : path.join(dir, 'out', 'ab-plan.json');
  ensureDir(path.dirname(file));
  writeJson(file, plan);
  return {file, plan};
}

/** 汇总给 studio /api/metrics 用 */
export function metricsOverview({days = 30, now = Date.now()} = {}) {
  const all = loadMetrics().entries;
  const report = weeklyReport({days: 7, now});
  return {
    total: all.length,
    entries: all,
    summaries: summarize(all).summaries,
    report,
    ab: {hook: abReport('hook'), cover: abReport('cover')},
  };
}
