import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import {
  COMPONENTS,
  COMPONENT_IDS,
  COMPONENT_BY_ID,
  LAYOUT_AREAS,
  LAYOUT_PRESETS,
  MOTION_IN,
  MOTION_OUT,
  ASSET_KINDS,
  ASSET_ROLES,
  REGISTRY_THEMES,
  REGISTRY_TRANSITIONS,
  defaultSpecV3,
  validateSpec,
  isV3Spec,
} from '../../fc-spec/src/index.mjs';
import {
  componentCatalog,
  layoutCatalog,
  normalizeAnalysis,
  normalizePlan,
  buildV3Spec,
  checkV3Verbatim,
} from '../../fc-brain/src/index.mjs';
import {articleToV3, writeV3Project} from '../src/api.mjs';
import {expandV3Assets, v3AssetDecls, isVideoAsset, videoExt} from '../pipeline/assets.mjs';
import {buildScriptMd, publishFromSpec} from '../pipeline/bundle.mjs';
import {resolveVisualProps} from '../pipeline/timeline.mjs';
import {runQc} from '../pipeline/qc.mjs';

const ARTICLE = 'AI 出片正在改变内容生产。过去做一条视频要三天，现在用 AI 引擎十分钟就能完成。第一步，把文章拆成口播稿。第二步，给口播配画面和字幕。第三步，一键渲染成片。';

const ANALYSIS_RAW = {
  title: 'AI 出片十分钟成片',
  summary: 'AI 引擎把做视频从三天缩短到十分钟，分三步完成。',
  structure: 'sop',
  thesis: 'AI 出片改变内容生产',
  angle: '用三步流程讲清楚',
  audience: '内容创作者',
  goal: '涨粉收藏',
  searchKeyword: 'AI 出片',
  saveReason: '三步流程照着做就能出片',
  keyPoints: [{point: '过去做一条视频要三天', detail: '现在用 AI 引擎十分钟就能完成', quote: '现在用 AI 引擎十分钟就能完成'}],
  facts: [{claim: '过去做一条视频要三天，现在用 AI 引擎十分钟就能完成', detail: '', source: '原文'}],
  numbers: [{label: '制作周期', value: 10, unit: '分钟', note: '过去要三天'}],
  quotes: [{text: '过去做一条视频要三天，现在用 AI 引擎十分钟就能完成。', context: ''}],
  steps: [{title: '把文章拆成口播稿', text: '第一步'}, {title: '给口播配画面和字幕', text: '第二步'}, {title: '一键渲染成片', text: '第三步'}],
  comparisons: [],
  examples: [],
  sources: [],
  chapters: ['钩子', '三步'],
};

const PLAN_RAW = {
  title: 'AI 出片十分钟成片',
  theme: 'dark',
  beats: [
    {id: 'hook', intent: 'hook', text: 'AI 出片正在改变内容生产。', visual: {component: 'text.headline', props: {text: 'AI 出片正在改变内容生产', highlight: 'AI 出片', sub: '过去三天 现在十分钟'}, layout: 'center', motion: 'fade-up'}},
    {id: 'b1', intent: 'data', text: '过去做一条视频要三天，现在用 AI 引擎十分钟就能完成。', visual: {component: 'card.stat', props: {value: 10, unit: '分钟', label: '制作周期', note: '过去要三天'}, layout: 'center', motion: 'zoom-in'}},
    {id: 'b2', intent: 'steps', text: '第一步，把文章拆成口播稿。第二步，给口播配画面和字幕。第三步，一键渲染成片。', visual: {component: 'flow.steps', props: {title: '三步出片', steps: [{title: '拆口播稿'}, {title: '配画面字幕'}, {title: '渲染成片'}]}, layout: 'center', motion: 'fade-up'}},
    {id: 'cta', intent: 'cta', text: '这条视频全程由 AI 生成。觉得有用先收藏，想学 AI 出片，关注我。', visual: {component: 'card.cta', props: {headline: '先收藏，再慢慢看', reason: '三步流程照着做就能出片', keyword: 'AI 出片', button: '关注', action: '想学 AI 出片，关注我'}, layout: 'center', motion: 'fade-up'}},
  ],
};

function analysisOf(raw = ANALYSIS_RAW) {
  const {analysis, errs} = normalizeAnalysis(raw, {article: ARTICLE});
  assert.deepEqual(errs, []);
  return analysis;
}

function specOf(plan = PLAN_RAW, opts = {}) {
  const r = buildV3Spec(plan, analysisOf(), {orientation: 'vertical', article: ARTICLE, ...opts});
  assert.deepEqual(r.errs, []);
  assert.ok(r.spec);
  return r.spec;
}

function mockFetch(directorResponses) {
  let n = 0;
  const fetchImpl = async (url, init) => {
    const body = JSON.parse(init.body);
    const isAnalyst = String(body.messages?.[0]?.content || '').includes('内容分析师');
    let obj;
    if (isAnalyst) obj = ANALYSIS_RAW;
    else {
      obj = directorResponses[Math.min(n, directorResponses.length - 1)];
      n++;
    }
    return {
      ok: true,
      status: 200,
      text: async () => JSON.stringify({model: 'mock-model', stop_reason: 'end_turn', usage: {output_tokens: 100}, content: [{type: 'text', text: JSON.stringify(obj)}]}),
    };
  };
  return {fetchImpl, calls: () => n};
}

/* ---------------- 注册表 / spec v3 ---------------- */

test('组件注册表：19 个组件 + 版式/动效/主题/转场/素材枚举自洽', () => {
  assert.equal(COMPONENT_IDS.length, 19);
  for (const id of ['chart.line', 'chart.pie', 'anim.counter', 'anim.progress']) assert.ok(COMPONENT_IDS.includes(id), id);
  for (const c of COMPONENTS) {
    assert.equal(c.propsSchema?.type, 'object', c.id);
    assert.ok(Array.isArray(c.requiresAssets), c.id);
    assert.ok(COMPONENT_BY_ID[c.id]);
  }
  assert.ok(LAYOUT_PRESETS.center && LAYOUT_PRESETS.full);
  assert.equal(LAYOUT_AREAS.vertical.canvas.w, 1080);
  assert.equal(LAYOUT_AREAS.horizontal.canvas.w, 1920);
  assert.ok(MOTION_IN.includes('fade-up') && MOTION_OUT.includes('zoom-out'));
  assert.ok(REGISTRY_THEMES.includes('dark') && REGISTRY_THEMES.includes('gold'));
  assert.ok(REGISTRY_TRANSITIONS.includes('push-left'));
  assert.ok(ASSET_KINDS.includes('image') && ASSET_KINDS.includes('ai_image') && ASSET_KINDS.includes('ai_video'));
  assert.ok(ASSET_ROLES.includes('illustration') && ASSET_ROLES.includes('background'));
  assert.equal(defaultSpecV3().specVersion, 3);
  assert.ok(isV3Spec(defaultSpecV3()));
  assert.ok(componentCatalog('vertical').includes('text.headline'));
  assert.ok(componentCatalog('horizontal').includes('media.video'));
  assert.ok(layoutCatalog().includes('center'));
});

test('spec v3 校验：合法方案通过（竖屏/横屏），非法 layout/motion/素材声明被拒', () => {
  const v = specOf();
  assert.deepEqual(validateSpec(v), []);
  assert.equal(v.meta.orientation, 'vertical');
  assert.equal(v.timing.width, 1080);
  assert.equal(v.beats[0].visual.component, 'text.headline');
  assert.equal(v.beats[0].scene, 'text.headline');

  const h = specOf(PLAN_RAW, {orientation: 'horizontal'});
  assert.equal(h.meta.orientation, 'horizontal');
  assert.equal(h.timing.width, 1920);
  assert.deepEqual(validateSpec(h), []);

  const badLayout = specOf();
  badLayout.beats[0].visual.layout = {preset: 'not-a-layout'};
  assert.ok(validateSpec(badLayout).some((e) => /layout/i.test(e)));

  const badMotion = specOf();
  badMotion.beats[0].visual.motion = {in: 'spin'};
  assert.ok(validateSpec(badMotion).some((e) => /motion/i.test(e)));

  const undeclared = specOf();
  undeclared.beats[1].visual = {component: 'media.image', props: {asset: 'pic1', caption: '说明'}, layout: 'center', motion: {in: 'fade'}};
  assert.ok(validateSpec(undeclared).some((e) => /pic1|素材|assets/.test(e)));

  const aiEvidence = specOf();
  aiEvidence.beats[1].visual = {component: 'media.image', props: {asset: 'ai1'}, layout: 'center', motion: {in: 'fade'}};
  aiEvidence.beats[1].assets = [{id: 'ai1', kind: 'ai_image', role: 'evidence', prompt: '一张图'}];
  assert.ok(validateSpec(aiEvidence).some((e) => /ai_image|evidence|AI/.test(e)));
});

test('fc-brain：口播忠实度 / 内容分析校验 / 确定性 CTA 补全', () => {
  assert.deepEqual(checkV3Verbatim(specOf().beats, ARTICLE), []);
  assert.ok(checkV3Verbatim([{id: 'x', text: 'AI 出片彻底改变了内容生产。'}], ARTICLE).length > 0);

  const badA = normalizeAnalysis({title: 'x'}, {article: ARTICLE});
  assert.ok(badA.errs.some((e) => e.includes('summary')));
  assert.ok(badA.errs.some((e) => e.includes('searchKeyword')));
  assert.ok(badA.errs.some((e) => e.includes('saveReason')));
  assert.ok(badA.errs.some((e) => e.includes('keyPoints')));

  const noCta = {...PLAN_RAW, beats: PLAN_RAW.beats.slice(0, 3)};
  const r = buildV3Spec(noCta, analysisOf(), {orientation: 'vertical', article: ARTICLE});
  assert.deepEqual(r.errs, []);
  const last = r.spec.beats[r.spec.beats.length - 1];
  assert.equal(last.visual.component, 'card.cta');
  assert.ok(/AI/.test(last.text) && /关注/.test(last.text));
  assert.equal(last.visual.props.keyword, 'AI 出片');

  const rewritten = JSON.parse(JSON.stringify(PLAN_RAW));
  rewritten.beats[1].text = '做视频从三天缩短到十分钟。';
  const r2 = buildV3Spec(rewritten, analysisOf(), {orientation: 'vertical', article: ARTICLE});
  assert.equal(r2.spec, null);
  assert.ok(r2.errs.some((e) => e.includes('逐字摘自原文')));

  const norm = normalizePlan(PLAN_RAW);
  assert.equal(norm.plan.beats.length, 4);
  assert.ok(normalizePlan({}).errs.length > 0);
});

/* ---------------- articleToV3 / writeV3Project ---------------- */

test('articleToV3：mock LLM 两阶段 + 首次不合规自动修复重试', async () => {
  const bad = JSON.parse(JSON.stringify(PLAN_RAW));
  bad.beats[1].text = '做视频从三天缩短到十分钟。';
  const {fetchImpl, calls} = mockFetch([bad, PLAN_RAW]);
  const res = await articleToV3(ARTICLE, {orientation: 'vertical', fetchImpl});
  assert.equal(calls(), 2);
  assert.equal(res.attempts, 2);
  assert.equal(res.spec.specVersion, 3);
  assert.deepEqual(res.spec.beats.map((b) => b.visual.component), ['text.headline', 'card.stat', 'flow.steps', 'card.cta']);
  assert.ok(res.publish.description.includes('AI 出片'));
  assert.ok(res.publish.hashtags.length > 0);
  assert.equal(res.model, 'mock-model');

  const h = await articleToV3(ARTICLE, {orientation: 'horizontal', fetchImpl: mockFetch([PLAN_RAW]).fetchImpl});
  assert.equal(h.spec.meta.orientation, 'horizontal');
  assert.equal(h.spec.timing.height, 1080);
});

test('writeV3Project：自动 fc new、写入 analysis/plan/publish、改 engine=v3、旧 spec 备份', async () => {
  const base = fs.mkdtempSync(path.join(os.tmpdir(), 'fc-v3-write-'));
  const dir = path.join(base, 'proj');
  try {
    const {fetchImpl} = mockFetch([PLAN_RAW]);
    const res = await articleToV3(ARTICLE, {orientation: 'vertical', fetchImpl});
    const w = await writeV3Project(dir, res);
    assert.equal(w.ok, true);
    assert.equal(w.created, true);
    assert.equal(w.backup, null);
    for (const f of ['spec.json', 'content-analysis.json', 'director-plan.json', 'publish.json']) {
      assert.ok(fs.existsSync(path.join(dir, 'scripts', f)), `缺 scripts/${f}`);
    }
    const spec = JSON.parse(fs.readFileSync(path.join(dir, 'scripts', 'spec.json'), 'utf8'));
    assert.equal(spec.specVersion, 3);
    assert.deepEqual(validateSpec(spec), []);
    const cfg = JSON.parse(fs.readFileSync(path.join(dir, 'fc.config.json'), 'utf8'));
    assert.equal(cfg.engine, 'v3');
    assert.equal(cfg.structure, 'sop');
    assert.equal(cfg.slug, spec.meta.slug);

    const w2 = await writeV3Project(dir, res);
    assert.equal(w2.created, false);
    assert.ok(fs.existsSync(path.join(dir, 'scripts', 'spec.bak.json')));
  } finally {
    fs.rmSync(base, {recursive: true, force: true});
  }
});

/* ---------------- assets / timeline ---------------- */

test('expandV3Assets：图片/本地素材转 fetch 声明，AI 素材走执行器，视频进 videoDecls，缺源跳过', () => {
  const spec = defaultSpecV3();
  spec.beats = [
    {id: 'b1', text: 'x', visual: {component: 'media.image', props: {asset: 'pic1'}}, assets: [
      {id: 'pic1', kind: 'image', role: 'illustration', file: 'assets/x.jpg', license: 'cc0', credit: 'me'},
      {id: 'url1', kind: 'image', role: 'evidence', url: 'https://example.com/a.png', license: 'own'},
      {id: 'ai1', kind: 'ai_image', role: 'illustration', prompt: '一张图'},
      {id: 'ai2', kind: 'ai_image', role: 'illustration'},
      {id: 'shot1', kind: 'screenshot', role: 'evidence', url: 'https://example.com/page', credit: 'example.com'},
      {id: 'shot2', kind: 'screenshot', role: 'evidence'},
      {id: 'ico1', kind: 'icon', role: 'illustration', name: 'rocket', tone: 'cyan'},
      {id: 'ico2', kind: 'icon', role: 'illustration'},
      {id: 'vid1', kind: 'video', role: 'broll', path: 'assets/v.mp4'},
      {id: 'aiv1', kind: 'ai_video', role: 'broll', prompt: '海浪', duration: 4},
      {id: 'aiv2', kind: 'ai_video', role: 'broll'},
    ]},
    {id: 'b2', text: 'y', visual: {component: 'media.video', props: {asset: 'vid2'}}, assets: [{id: 'vid2', kind: 'video', role: 'broll', url: 'https://example.com/v.webm'}]},
  ];
  const decls = v3AssetDecls(spec);
  assert.equal(decls.length, 12);
  const imgs = {};
  const {videoDecls} = expandV3Assets(spec, imgs);
  assert.equal(imgs.v3_pic1.file, 'assets/x.jpg');
  assert.equal(imgs.v3_pic1.license, 'cc0');
  assert.equal(imgs.v3_pic1.focus, undefined);
  assert.equal(imgs.v3_url1.url, 'https://example.com/a.png');
  assert.equal(imgs.v3_url1.license, 'own');
  // ai_image：有 prompt 走执行器；无 prompt 跳过（timeline 降级）
  assert.equal(imgs.v3_ai1._exec, 'ai_image');
  assert.equal(imgs.v3_ai1.prompt, '一张图');
  assert.equal(imgs.v3_ai2, undefined);
  // screenshot / icon 执行器
  assert.equal(imgs.v3_shot1._exec, 'screenshot');
  assert.equal(imgs.v3_shot1.url, 'https://example.com/page');
  assert.equal(imgs.v3_shot1.w, 1620);
  assert.equal(imgs.v3_shot2, undefined);
  assert.equal(imgs.v3_ico1._exec, 'icon');
  assert.equal(imgs.v3_ico1.name, 'rocket');
  assert.equal(imgs.v3_ico2, undefined);
  assert.deepEqual(videoDecls.map(([k]) => k), ['v3_vid1', 'v3_aiv1', 'v3_vid2']);
  assert.equal(videoDecls.find(([k]) => k === 'v3_aiv1')[1]._exec, 'ai_video');
  assert.equal(isVideoAsset({kind: 'ai_video'}), true);
  assert.equal(isVideoAsset({kind: 'video'}), true);
  assert.equal(isVideoAsset({kind: 'image', path: 'a.mp4'}), true);
  assert.equal(isVideoAsset({kind: 'image', path: 'a.jpg'}), false);
  assert.equal(videoExt({kind: 'video', url: 'https://x/v.webm?t=1'}), 'webm');
  assert.equal(videoExt({kind: 'video'}), 'mp4');

  // 非 v3 spec 不展开
  const v2 = {beats: [{id: 'b1', scene: 'HookText', text: 'x', props: {}}]};
  const out2 = {};
  const r2 = expandV3Assets(v2, out2);
  assert.equal(r2.videoDecls.length, 0);
  assert.deepEqual(out2, {});
});

test('resolveVisualProps：manifest 定位 src / 缺素材降级 text.quote / 常规组件透传', () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'fc-v3-tl-'));
  try {
    fs.mkdirSync(path.join(root, 'public', 'img'), {recursive: true});
    fs.mkdirSync(path.join(root, 'public', 'video'), {recursive: true});
    fs.writeFileSync(path.join(root, 'public', 'img', 'v3_pic1.jpg'), 'x');
    fs.writeFileSync(path.join(root, 'public', 'video', 'v3_vid1.mp4'), 'x');
    const manifest = {
      v3_pic1: {out: 'img/v3_pic1.jpg', type: 'image'},
      v3_vid1: {out: 'video/v3_vid1.mp4', type: 'video'},
      v3_gone: {out: null, fallback: 'none', reason: 'fetch-failed'},
    };
    fs.writeFileSync(path.join(root, 'public', 'img', 'manifest.json'), JSON.stringify(manifest));
    const spec = defaultSpecV3();

    const imgItem = {id: 'b1', text: '这是一段口播文本，用来检验降级时候摘取片段的行为是否正确。', visual: {component: 'media.image', props: {asset: 'pic1', caption: '配图说明'}, layout: 'center', motion: {in: 'fade'}}, assets: [{id: 'pic1', kind: 'image', role: 'illustration', query: 'x'}]};
    const r1 = resolveVisualProps(root, spec, imgItem);
    assert.equal(r1.visual.component, 'media.image');
    assert.equal(r1.visual.props.src, 'img/v3_pic1.jpg');
    assert.equal(r1.degraded, undefined);

    const vidItem = {id: 'b2', text: '视频口播。', visual: {component: 'media.video', props: {asset: 'vid1'}, layout: 'center'}, assets: [{id: 'vid1', kind: 'video', role: 'broll', path: 'x.mp4'}]};
    const r2 = resolveVisualProps(root, spec, vidItem, manifest);
    assert.equal(r2.visual.component, 'media.video');
    assert.equal(r2.visual.props.src, 'video/v3_vid1.mp4');

    const goneItem = {id: 'b3', text: '素材没有解析成功时的这一句口播文字会被截取成引用卡正文内容超过四十个字吗我们来看看截取长度到底是多少吧。', visual: {component: 'media.image', props: {asset: 'gone', caption: '很长的配图说明文字'.repeat(5)}, layout: 'center'}, assets: [{id: 'gone', kind: 'image', role: 'illustration', query: 'x'}]};
    const r3 = resolveVisualProps(root, spec, goneItem, manifest);
    assert.equal(r3.visual.component, 'text.quote');
    assert.equal(r3.scene, 'text.quote');
    assert.equal(r3.degraded.from, 'media.image');
    assert.equal(r3.visual.props._degradedFrom, 'media.image');
    assert.ok([...r3.visual.props.text].length <= 40);
    assert.ok(r3.visual.props.cite && [...r3.visual.props.cite].length <= 40);
    assert.deepEqual(validateSpec({...spec, beats: [{...spec.beats[0], ...goneItem, visual: r3.visual}]}).filter((e) => /text\.quote/.test(e)), []);

    const txtItem = {id: 'b4', text: '标题句。', visual: {component: 'text.headline', props: {text: '标题', highlight: '标题'}, layout: 'center', motion: {in: 'fade-up'}}};
    const r4 = resolveVisualProps(root, spec, txtItem);
    assert.equal(r4.visual.component, 'text.headline');
    assert.equal(r4.visual.props.text, '标题');
    assert.equal(r4.degraded, undefined);
  } finally {
    fs.rmSync(root, {recursive: true, force: true});
  }
});

/* ---------------- QC v3 ---------------- */

test('runQc v3：合规扫描覆盖 visual.props；media 素材缺失阻断；降级不阻断', () => {
  const base = fs.mkdtempSync(path.join(os.tmpdir(), 'fc-v3-qc-'));
  try {
    const mk = (spec, manifest, imgBytes = 9000) => {
      const root = path.join(base, `r${Math.random().toString(36).slice(2, 8)}`);
      fs.mkdirSync(path.join(root, 'public', 'img'), {recursive: true});
      fs.mkdirSync(path.join(root, 'scripts'), {recursive: true});
      fs.mkdirSync(path.join(root, 'out'), {recursive: true});
      fs.writeFileSync(path.join(root, 'public', 'img', 'manifest.json'), JSON.stringify(manifest));
      if (manifest.v3_pic1) fs.writeFileSync(path.join(root, 'public', 'img', 'v3_pic1.jpg'), Buffer.alloc(imgBytes, 1));
      fs.writeFileSync(path.join(root, 'scripts', 'spec.json'), JSON.stringify(spec));
      return root;
    };

    // 1) visual.props 的绝对化用语必须被合规扫描抓到
    const s1 = specOf();
    s1.beats[0].visual.props.text = '全网第一的 AI 出片工具';
    s1.meta.title = 'AI 出片十分钟成片';
    const r1 = mk(s1, {});
    const rep1 = runQc(r1, s1, {force: true, updateLedger: false});
    assert.equal(rep1.ok, false);
    assert.ok(rep1.items.some((i) => i.level === 'block' && i.msg.includes('合规文案命中') && i.msg.includes('全网第一')));
    process.exitCode = 0;

    // 2) media.image 声明了素材但 manifest 没有 → block
    const s2Plan = JSON.parse(JSON.stringify(PLAN_RAW));
    s2Plan.beats[1] = {id: 'pic', intent: 'explain', text: '现在用 AI 引擎十分钟就能完成。', visual: {component: 'media.image', props: {asset: 'pic1', caption: '流程示意'}, layout: 'center', motion: 'fade'}, assets: [{id: 'pic1', kind: 'image', role: 'illustration', query: '流程'}]};
    const s2 = buildV3Spec(s2Plan, analysisOf(), {orientation: 'vertical', article: ARTICLE}).spec;
    assert.ok(s2);
    const r2 = mk(s2, {});
    const rep2 = runQc(r2, s2, {force: true, updateLedger: false});
    assert.equal(rep2.ok, false);
    assert.ok(rep2.items.some((i) => i.level === 'block' && i.msg.includes('v3_pic1') && i.msg.includes('未在 manifest 中解析')));
    process.exitCode = 0;

    // 3) manifest 解析成功且文件足够大 + 有来源/许可 → 不阻断（成片缺失只 warn）
    const r3 = mk(s2, {v3_pic1: {out: 'img/v3_pic1.jpg', type: 'image', source: 'url', license: 'own'}});
    const rep3 = runQc(r3, s2, {force: true, updateLedger: false});
    assert.equal(rep3.ok, true, rep3.items.filter((i) => i.level === 'block').map((i) => i.msg).join(' | '));
    assert.ok(rep3.items.some((i) => i.level === 'info' && i.msg.includes('素材引用 1 处')));

    // 4) 素材 fallback none（fetch-failed）→ 走组件降级，不阻断
    const r4 = mk(s2, {v3_pic1: {out: null, fallback: 'none', reason: 'fetch-failed', error: 'HTTP 403'}});
    const rep4 = runQc(r4, s2, {force: true, updateLedger: false});
    assert.equal(rep4.ok, true, rep4.items.filter((i) => i.level === 'block').map((i) => i.msg).join(' | '));
    assert.ok(rep4.items.some((i) => i.level === 'info' && i.msg.includes('走组件降级')));
    assert.ok(rep4.items.some((i) => i.level === 'info' && i.msg.includes('语义未匹配降级 1 处')));

    // 5) v3 素材缺来源追溯 / 缺 license → block
    const r5 = mk(s2, {v3_pic1: {out: 'img/v3_pic1.jpg', type: 'image'}});
    const rep5 = runQc(r5, s2, {force: true, updateLedger: false});
    assert.equal(rep5.ok, false);
    assert.ok(rep5.items.some((i) => i.level === 'block' && i.msg.includes('v3_pic1') && i.msg.includes('缺少来源追溯')));
    assert.ok(rep5.items.some((i) => i.level === 'block' && i.msg.includes('v3_pic1') && i.msg.includes('缺少许可标注')));
    process.exitCode = 0;

    // 6) AI 素材 role 越权（evidence）→ block；合法 illustration 通过
    const s6 = JSON.parse(JSON.stringify(s2));
    s6.beats[1].assets = [{id: 'pic1', kind: 'ai_image', role: 'evidence', prompt: 'a robot'}];
    const aiEntry = {out: 'img/v3_pic1.jpg', type: 'image', source: 'ai_image', license: 'ai-generated', provider: 'pollinations', prompt: 'a robot'};
    const r6 = mk(s6, {v3_pic1: aiEntry});
    const rep6 = runQc(r6, s6, {force: true, updateLedger: false});
    assert.equal(rep6.ok, false);
    assert.ok(rep6.items.some((i) => i.level === 'block' && i.msg.includes('用途不合规')));
    process.exitCode = 0;

    s6.beats[1].assets[0].role = 'illustration';
    const r6b = mk(s6, {v3_pic1: aiEntry});
    const rep6b = runQc(r6b, s6, {force: true, updateLedger: false});
    assert.equal(rep6b.ok, true, rep6b.items.filter((i) => i.level === 'block').map((i) => i.msg).join(' | '));
  } finally {
    fs.rmSync(base, {recursive: true, force: true});
  }
});

/* ---------------- 交付打包 v3 ---------------- */

test('buildScriptMd / publishFromSpec：v3 spec 按组件与 visual.props 生成脚本与发布兜底', () => {
  const spec = specOf();
  const md = buildScriptMd(spec);
  assert.ok(md.includes('text.headline'), '脚本分镜标题用组件名');
  assert.ok(md.includes('AI 出片正在改变内容生产'), '脚本包含画面文字');
  assert.ok(md.includes('AI 出片十分钟成片'));

  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'fc-v3-bundle-'));
  try {
    const pub = publishFromSpec(root, spec);
    assert.equal(pub.titles[0], 'AI 出片十分钟成片');
    assert.ok(pub.description.includes('三步流程照着做就能出片'), 'meta.save.reason 回填 saveReason');
  } finally {
    fs.rmSync(root, {recursive: true, force: true});
  }
});
