import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import {
  metricsFile,
  loadMetrics,
  normalizePercent,
  deriveMetrics,
  durationBucket,
  recordMetrics,
  summarize,
  weeklyReport,
  abReport,
  abPlan,
  metricsOverview,
} from '../src/api.mjs';

function withTmp(fn) {
  const base = fs.mkdtempSync(path.join(os.tmpdir(), 'fc-metrics-'));
  const prev = process.env.FC_METRICS;
  process.env.FC_METRICS = path.join(base, 'state', 'metrics.json');
  try {
    return fn(base);
  } finally {
    if (prev === undefined) delete process.env.FC_METRICS;
    else process.env.FC_METRICS = prev;
    fs.rmSync(base, {recursive: true, force: true});
  }
}

function mkProject(base, name, meta = {}, beats = []) {
  const dir = path.join(base, name);
  fs.mkdirSync(path.join(dir, 'scripts'), {recursive: true});
  fs.writeFileSync(path.join(dir, 'fc.config.json'), JSON.stringify({slug: name, template: 'vertical-opinion'}));
  fs.writeFileSync(path.join(dir, 'scripts', 'spec.json'), JSON.stringify({
    specVersion: 2,
    meta: {title: meta.title || '测试标题', slug: name, structure: meta.structure || 'pitfall', search: {keyword: meta.keyword || '清单'}, save: {reason: '照做'}, ...meta, cover: {lines: [{text: meta.cover || '封面大字'}]}},
    beats: beats.length ? beats : [{id: 'b1', scene: 'HookText', text: meta.hook || '先存下来'}, {id: 'b9', scene: 'SaveCard', text: '收藏'}],
  }, null, 2));
  return dir;
}

test('normalizePercent / deriveMetrics / durationBucket', () => {
  assert.equal(normalizePercent(0.35), 0.35);
  assert.equal(normalizePercent('35%'), 0.35);
  assert.equal(normalizePercent(35), 0.35);
  assert.equal(normalizePercent(150), 1);
  assert.equal(normalizePercent(''), 0);
  const d = deriveMetrics({views: 1000, favorites: 50, comments: 10, follows: 20, fiveSecRetention: 0.6, completionRate: 0.3, searchShare: 0.2});
  assert.equal(d.favoriteRate, 0.05);
  assert.equal(d.commentRate, 0.01);
  assert.equal(d.followRate, 0.02);
  assert.equal(d.compositeScore, 0.3045);
  assert.equal(durationBucket(29.9), '<30s');
  assert.equal(durationBucket(30), '30-60s');
  assert.equal(durationBucket(60), '30-60s');
  assert.equal(durationBucket(61), '>60s');
  assert.equal(durationBucket(undefined), 'unknown');
});

test('recordMetrics：从工程补全字段、同 id 覆盖更新、非法 window 报错', () => {
  withTmp((base) => {
    assert.ok(metricsFile().endsWith(path.join('state', 'metrics.json')));
    const proj = mkProject(base, 'p1', {title: '三分钟清单', structure: 'sop', hook: '别写待办', cover: '清单法', keyword: '清单'});
    const r = recordMetrics({project: proj, window: '7d', durationSec: 45, metrics: {views: 1000, fiveSecRetention: '60%', completionRate: 30, favorites: 50, follows: 20, searchShare: '20%'}});
    assert.equal(r.created, true);
    const e = r.entry;
    assert.equal(e.title, '三分钟清单');
    assert.equal(e.template, 'vertical-opinion');
    assert.equal(e.structure, 'sop');
    assert.equal(e.hook, '别写待办');
    assert.equal(e.cover, '清单法');
    assert.equal(e.metrics.fiveSecRetention, 0.6);
    assert.equal(e.metrics.completionRate, 0.3);
    assert.equal(e.metrics.searchShare, 0.2);
    assert.equal(e.metrics.favoriteRate, 0.05);
    assert.equal(e.metrics.compositeScore, 0.3045);
    assert.ok(e.id.includes('p1:7d'));
    const r2 = recordMetrics({project: proj, window: '7d', durationSec: 45, metrics: {views: 2000, favorites: 200}});
    assert.equal(r2.created, false);
    assert.equal(loadMetrics().entries.length, 1);
    assert.equal(loadMetrics().entries[0].metrics.views, 2000);
    assert.equal(loadMetrics().entries[0].metrics.favoriteRate, 0.1);
    const r3 = recordMetrics({title: '手动片', template: 'horizontal-deck', structure: 'data', durationSec: 12, metrics: {views: 100}});
    assert.equal(r3.entry.id, '手动片:24h');
    assert.throws(() => recordMetrics({title: 'x', window: '30d'}), /window/);
    assert.throws(() => recordMetrics({metrics: {views: 1}}), /至少提供/);
    assert.throws(() => recordMetrics({title: 'x', abType: 'bad', variant: 'A'}), /abType/);
  });
});

test('summarize / weeklyReport：按模板/结构/时长聚合，同片取最新窗口，周报按时间过滤', () => {
  withTmp(() => {
    const now = Date.parse('2026-12-26T12:00:00Z');
    const old = new Date(now - 10 * 86400e3).toISOString();
    recordMetrics({title: 'A', template: 't1', structure: 'debunk', durationSec: 20, window: '24h', recordedAt: new Date(now - 3 * 86400e3).toISOString(), metrics: {views: 100, favorites: 1}});
    recordMetrics({title: 'A', template: 't1', structure: 'debunk', durationSec: 20, window: '7d', recordedAt: new Date(now - 3600e3).toISOString(), metrics: {views: 1000, favorites: 100, fiveSecRetention: 0.8}});
    recordMetrics({title: 'B', template: 't2', structure: 'data', durationSec: 70, recordedAt: new Date(now - 2 * 86400e3).toISOString(), metrics: {views: 500, favorites: 10, fiveSecRetention: 0.4}});
    recordMetrics({title: 'Old', template: 't3', structure: 'opinion', durationSec: 40, recordedAt: old, metrics: {views: 9999}});
    const s = summarize(loadMetrics().entries);
    assert.equal(s.count, 3);
    assert.deepEqual(s.summaries.template.map((x) => x.key).sort(), ['t1', 't2', 't3']);
    assert.equal(s.summaries.template.find((x) => x.key === 't1').count, 1, 'A 的 24h 不应重复计');
    assert.equal(s.summaries.duration.find((x) => x.key === '<30s').views, 1000);
    assert.equal(s.summaries.duration.find((x) => x.key === '>60s').views, 500);
    assert.equal(s.summaries.duration.find((x) => x.key === '30-60s').count, 1);
    const rep = weeklyReport({days: 7, now});
    assert.equal(rep.count, 3);
    assert.equal(rep.recordedTotal, 4);
    assert.equal(rep.top[0].title, 'A');
    assert.ok(rep.summaries.structure.find((x) => x.key === 'debunk'));
  });
});

test('abReport：按变体聚合、样本 ≥3 给胜出；不足给提示', () => {
  withTmp(() => {
    for (let i = 0; i < 3; i++) {
      recordMetrics({title: `体A${i}`, abType: 'hook', variant: 'A', window: '7d', metrics: {views: 100, favorites: 10, fiveSecRetention: 0.6}});
      recordMetrics({title: `体B${i}`, abType: 'hook', variant: 'B', window: '7d', metrics: {views: 100, favorites: 2, fiveSecRetention: 0.3}});
    }
    const rep = abReport('hook');
    assert.equal(rep.count, 6);
    assert.equal(rep.variants.length, 2);
    assert.equal(rep.variants.find((v) => v.variant === 'A').count, 3);
    assert.equal(rep.winner, 'A');
    const cover = abReport('cover');
    assert.equal(cover.count, 0);
    assert.equal(cover.winner, null);
    assert.match(cover.recommendation, /暂无/);
    // 样本不足
    recordMetrics({title: '单条', abType: 'cover', variant: 'C', metrics: {views: 100}});
    const c2 = abReport('cover');
    assert.equal(c2.winner, null);
    assert.match(c2.recommendation, /样本不足/);
    assert.throws(() => abReport('other'), /abType/);
  });
});

test('abPlan：输出 3 版 hook + 3 版封面到 out/ab-plan.json', () => {
  withTmp((base) => {
    const proj = mkProject(base, 'plan', {title: '三分钟做完一件事', keyword: '清单', hook: '每天都很忙？', cover: '三分钟', structure: 'pitfall'});
    const res = abPlan(proj);
    assert.equal(res.file, path.join(proj, 'out', 'ab-plan.json'));
    assert.ok(fs.existsSync(res.file));
    const plan = JSON.parse(fs.readFileSync(res.file, 'utf8'));
    assert.equal(plan.variants.hook.length, 3);
    assert.equal(plan.variants.cover.length, 3);
    assert.equal(plan.variants.hook[0].text, '每天都很忙？');
    assert.match(plan.variants.hook[1].text, /清单/);
    assert.ok(plan.variants.cover.every((v) => v.lines.length >= 1));
    assert.equal(res.plan.keyword, '清单');
    assert.throws(() => abPlan(path.join(base, 'nope')), /spec\.json/);
    const custom = abPlan(proj, {out: path.join(base, 'custom.json')});
    assert.ok(fs.existsSync(custom.file));
  });
});

test('metricsOverview：汇总 entries/summaries/report/ab', () => {
  withTmp(() => {
    recordMetrics({title: '片1', template: 't1', structure: 'case', durationSec: 40, metrics: {views: 100, favorites: 5}});
    const o = metricsOverview({});
    assert.equal(o.total, 1);
    assert.equal(o.entries.length, 1);
    assert.equal(o.report.count, 1);
    assert.ok(o.ab.hook && o.ab.cover);
    assert.ok(o.summaries.template.find((x) => x.key === 't1'));
  });
});
