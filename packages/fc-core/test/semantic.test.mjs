import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import {
  DEFAULT_THRESHOLD,
  tokens,
  isIntentRef,
  parseIntent,
  semanticScore,
  rankCandidates,
  normalizeCandidate,
  matchVideoManifest,
} from '../pipeline/semantic.mjs';
import {imgRef} from '../pipeline/assets.mjs';
import {resolveProps} from '../pipeline/timeline.mjs';
import {seoCheck} from '../pipeline/qc.mjs';

test('tokens：中文 bigram + 短词整段 + 英文单词', () => {
  const t = tokens('办公室 AI 出片');
  assert.ok(t.includes('ai'));
  assert.ok(t.includes('出片'));
  assert.ok(t.includes('办公室'));
  assert.ok(t.includes('办公'));
  assert.ok(!tokens('办公室里的人').includes('办公室里的人'));
  const short = tokens('电脑');
  assert.ok(short.includes('电脑'));
  assert.ok(tokens('AI-Video 2026').includes('video'));
});

test('isIntentRef / parseIntent：字符串与对象两种写法', () => {
  assert.equal(isIntentRef('intent:办公室'), true);
  assert.equal(isIntentRef('img/a.png'), false);
  assert.equal(isIntentRef({url: 'http://x'}), false);
  assert.equal(isIntentRef({intent: '办公室', keywords: '人,工位'}), true);
  assert.equal(isIntentRef({intent: 'x', commons: 'x'}), false);
  const a = parseIntent('intent:办公室里的人');
  assert.equal(a.intent, '办公室里的人');
  assert.equal(a.threshold, DEFAULT_THRESHOLD);
  assert.equal(a.fallback, 'none');
  const b = parseIntent({intent: '办公室', keywords: ['人', '工位'], provider: 'pexels,local', threshold: 0.5, fallback: 'keyword'});
  assert.deepEqual(b.keywords, ['人', '工位']);
  assert.deepEqual(b.provider, ['pexels', 'local']);
  assert.equal(b.threshold, 0.5);
  assert.equal(b.fallback, 'keyword');
  assert.equal(b.query, '办公室 人 工位');
});

test('semanticScore / rankCandidates：语义覆盖打分、同义词、阈值剔除', () => {
  const info = parseIntent({intent: '办公室里的人', threshold: 0.3});
  const good = {title: '办公室里的人在工作'};
  const bad = {title: '海边的日落'};
  assert.equal(semanticScore(info, good), 1);
  assert.equal(semanticScore(info, bad), 0);
  const r = rankCandidates(info, [bad, {title: '办公室'}, good]);
  assert.equal(r.best.candidate.title, '办公室里的人在工作');
  assert.equal(r.bestScore, 1);
  assert.equal(r.ranked[0].candidate.title, '办公室里的人在工作');
  const low = parseIntent({intent: '办公室里的人', threshold: 0.95});
  assert.equal(rankCandidates(low, [{title: '办公室'}]).best, null);
  const syn = parseIntent('intent:电脑');
  assert.ok(semanticScore(syn, {title: 'laptop on desk'}) >= 0.5);
  const exact = semanticScore(parseIntent('intent:办公室里的人'), {title: 'x', intent: '办公室里的人'});
  assert.equal(exact, 1);
});

test('normalizeCandidate：缺 url 抛错；保留来源/许可', () => {
  assert.throws(() => normalizeCandidate({title: 'x'}), /url/);
  const c = normalizeCandidate({id: 1, title: 'T', description: 'D', tags: 'a,b', download: 'https://x/1.jpg', license: 'Pexels License', photographer: 'Bob'}, {source: 'pexels', media: 'image'});
  assert.equal(c.source, 'pexels');
  assert.equal(c.url, 'https://x/1.jpg');
  assert.deepEqual(c.tags, ['a', 'b']);
  assert.equal(c.credit, 'Bob');
  assert.equal(c.media, 'image');
});

test('matchVideoManifest：数组/对象清单按语义匹配，阈值以下返回 null', () => {
  const manifest = [
    {file: 'video/a.mp4', title: '办公室 同事 开会', tags: ['office'], license: 'Pexels License'},
    {file: 'video/b.mp4', title: '海边日落', tags: ['sea'], license: 'Pexels License'},
  ];
  const hit = matchVideoManifest(manifest, '办公室里的人 工位');
  assert.equal(hit.file, 'video/a.mp4');
  assert.ok(hit.score >= 0.15);
  assert.equal(matchVideoManifest(manifest, '办公室里的人', {existsFn: (f) => f === 'video/b.mp4'}), null);
  const obj = {videos: manifest};
  assert.equal(matchVideoManifest(obj, '海边日落').file, 'video/b.mp4');
  assert.equal(matchVideoManifest([], 'x'), null);
});

test('imgRef：manifest 的 fallback none 才返回 null（spec 里的 fallback 是意图策略）', () => {
  const spec = {assets: {images: {a: {out: 'a'}, b: {out: 'b', fallback: 'none'}, c: {intent: 'x'}}}};
  assert.equal(imgRef(spec, 'a', {a: {out: 'a'}}), 'img/a.jpg');
  assert.equal(imgRef(spec, 'a', {a: {fallback: 'none'}}), null);
  // b 的 intent 策略是 fallback:'none'，但 manifest 未标记降级 → 正常出图
  assert.equal(imgRef(spec, 'b', {}), 'img/b.jpg');
  assert.equal(imgRef(spec, 'b', {b: {out: 'b', intentScore: 0.8}}), 'img/b.jpg');
  assert.equal(imgRef(spec, 'b', {b: {out: null, fallback: 'none'}}), null);
  assert.equal(imgRef(spec, 'c', {}), 'img/c.jpg');
  assert.equal(imgRef(spec, 'img/x.png', {}), 'img/x.png');
  assert.equal(imgRef(spec, {url: 'https://x'}), null);
});

test('resolveProps：图片语义未匹配 → PointsImage 降级 Checklist；Broll 无语义匹配 → Quote', () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'fc-sem-'));
  try {
    fs.mkdirSync(path.join(root, 'public', 'img'), {recursive: true});
    fs.writeFileSync(path.join(root, 'public', 'img', 'manifest.json'), JSON.stringify({
      p1: {out: 'p1', source: 'local'},
      p2: {out: null, fallback: 'none', reason: 'semantic-mismatch'},
    }));
    fs.mkdirSync(path.join(root, 'public', 'video'), {recursive: true});
    fs.writeFileSync(path.join(root, 'public', 'video', 'office.mp4'), 'x');
    fs.writeFileSync(path.join(root, 'public', 'video_manifest.json'), JSON.stringify([
      {file: 'video/office.mp4', title: '办公室 同事 开会', license: 'Pexels License'},
    ]));
    const spec = {assets: {images: {p1: {out: 'p1'}, p2: {intent: '海边的日落'}}}};
    const ok = resolveProps(root, spec, 'PointsImage', {heading: 'H', items: [{t: 'a', img: 'p1'}, {t: 'b', img: 'p1'}]});
    assert.equal(ok.scene, 'PointsImage');
    assert.equal(ok.props.items[0].img, 'img/p1.jpg');
    const deg = resolveProps(root, spec, 'PointsImage', {heading: 'H', items: [{t: 'a', img: 'p1'}, {t: 'b', img: 'p2'}]});
    assert.equal(deg.scene, 'Checklist');
    assert.equal(deg.props._degradedFrom, 'PointsImage');
    assert.equal(deg.props.items[0].t, 'a');
    assert.equal(deg.props.items[1].img, undefined);
    const hook = resolveProps(root, spec, 'HookText', {title: 'T', image: 'p2'});
    assert.equal(hook.props.image, null);
    const brollOk = resolveProps(root, spec, 'Broll', {intent: '办公室里的人'}, {text: '办公室里的人'});
    assert.equal(brollOk.scene, 'Broll');
    assert.equal(brollOk.props.video, 'video/office.mp4');
    assert.ok(brollOk.props._matched.score >= 0.15);
    const brollDeg = resolveProps(root, spec, 'Broll', {intent: '海边的日落', title: '日落'}, {text: '海边的日落'});
    assert.equal(brollDeg.scene, 'Quote');
    assert.equal(brollDeg.props._degradedFrom, 'Broll');
    assert.deepEqual(brollDeg.props.lines, ['日落']);
  } finally {
    fs.rmSync(root, {recursive: true, force: true});
  }
});

test('seoCheck：新 spec 严格校验，旧 spec 只提醒', () => {
  const legacy = {meta: {title: '旧片'}, beats: [{id: 'b1', scene: 'Cta', text: 'x'}]};
  const l = [];
  seoCheck(legacy, (level, msg) => l.push({level, msg}));
  assert.equal(l.length, 1);
  assert.equal(l[0].level, 'warn');

  const good = {
    meta: {title: '三分钟做完一件事', structure: 'pitfall', search: {keyword: '三分钟做完一件事', title: '三分钟做完一件事'}, save: {reason: '照着做'}, series: {name: '效率', episode: 'S01E01', next: '下集讲复盘'}},
    captions: {emphasis: ['三分钟做完一件事']},
    beats: [{id: 'b1', scene: 'HookText', props: {title: '三分钟做完一件事'}, text: '三分钟做完一件事'}, {id: 'b2', scene: 'SaveCard', props: {reason: '照着做'}, text: '收藏'}],
  };
  const g = [];
  seoCheck(good, (level, msg) => g.push({level, msg}));
  assert.equal(g.filter((x) => x.level === 'block').length, 0, JSON.stringify(g));

  const bad = structuredClone(good);
  bad.beats.pop();
  bad.meta.title = '别的方法';
  bad.meta.search.title = '别的方法';
  bad.meta.save = {};
  delete bad.captions.emphasis;
  const b = [];
  seoCheck(bad, (level, msg) => b.push({level, msg}));
  const blocks = b.filter((x) => x.level === 'block').map((x) => x.msg).join('\n');
  assert.match(blocks, /收藏终卡/);
  assert.match(blocks, /标题未包含目标搜索词/);
  assert.match(blocks, /收藏理由/);
  assert.match(blocks, /字幕关键词高亮/);
});
