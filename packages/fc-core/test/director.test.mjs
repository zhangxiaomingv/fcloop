import test from 'node:test';
import assert from 'node:assert/strict';
import {normalizeGeneratedRequests, buildV4Spec} from '../src/api.mjs';
import {normalizeAnalysis, buildV3Spec, componentCatalog} from '../../fc-brain/src/index.mjs';
import {validateSpec, generatedMap} from '../../fc-spec/src/index.mjs';

const ARTICLE = 'AI 出片正在改变内容生产。过去做一条视频要三天，现在用 AI 引擎十分钟就能完成。第一步，把文章拆成口播稿。第二步，给口播配画面和字幕。第三步，一键渲染成片。';

const ANALYSIS = normalizeAnalysis({
  title: 'AI 出片十分钟成片',
  summary: 'AI 引擎把做视频从三天缩短到十分钟，分三步完成。',
  structure: 'sop',
  thesis: 'AI 出片改变内容生产',
  angle: '用三步流程讲清楚',
  audience: '内容创作者',
  goal: '涨粉收藏',
  searchKeyword: 'AI 出片',
  saveReason: '三步流程照着做就能出片',
  keyPoints: [{point: '过去做一条视频要三天'}],
  facts: [{claim: '过去做一条视频要三天，现在用 AI 引擎十分钟就能完成', source: '原文'}],
}, {article: ARTICLE, quality: 'seo'}).analysis;

const GEN_REQ = {
  id: 'gen.time-pillars',
  name: 'time-pillars',
  description: '三根时间柱对比过去三天与现在十分钟',
  propsSchema: {
    type: 'object',
    required: ['title', 'items'],
    additionalProperties: false,
    properties: {title: {type: 'string'}, items: {type: 'array'}, highlight: {type: 'string'}},
  },
  defaults: {title: '', items: []},
};

function v4Raw(overrides = {}) {
  return {
    title: 'AI 出片十分钟成片',
    theme: 'dark',
    searchKeyword: 'AI 出片',
    saveReason: '三步流程照着做就能出片',
    creative_direction: {logline: 'AI 让出片从三天变十分钟', tone: '克制有力'},
    narrative: {structure: 'sop', hook: '三天变十分钟', thesis: '三步出片', acts: [{id: 'act-1', title: '流程', purpose: '讲清三步', sceneIds: ['hook', 'b1', 'b2']}]},
    visual_language: {theme: 'dark', palette: ['#000', '#fff'], typography: '大字', motifs: ['时间柱'], motion: '快切', rules: ['高对比']},
    motion: {style: 'fast', defaultIn: 'fade-up'},
    quality_control: {profile: 'seo', checks: ['口播逐字'], blocking: ['绝对化用语']},
    generated_components: [GEN_REQ],
    scenes: [
      {id: 'hook', intent: 'hook', text: 'AI 出片正在改变内容生产。', visual: {component: 'gen.time-pillars', props: {title: 'AI 出片', items: ['过去三天', '现在十分钟'], highlight: 'AI 出片'}, layout: 'center', motion: 'fade-up'}},
      {id: 'b1', intent: 'data', text: '过去做一条视频要三天，现在用 AI 引擎十分钟就能完成。', visual: {component: 'card.stat', props: {value: 10, unit: '分钟', label: '制作周期', note: '过去要三天'}, layout: 'center', motion: 'zoom-in'}},
      {id: 'b2', intent: 'steps', text: '第一步，把文章拆成口播稿。第二步，给口播配画面和字幕。第三步，一键渲染成片。', visual: {component: 'flow.steps', props: {title: '三步出片', steps: [{title: '拆口播稿'}, {title: '配画面字幕'}, {title: '渲染成片'}]}, layout: 'center', motion: 'fade-up'}},
    ],
    ...overrides,
  };
}

test('normalizeGeneratedRequests：过滤非法 id，补全 propsSchema/defaults', () => {
  const out = normalizeGeneratedRequests([
    {id: 'gen.good-one', description: 'd', propsSchema: {properties: {a: {type: 'string'}}, required: ['a', 'missing']}},
    {id: 'bad-id', propsSchema: {}},
    {id: 'gen.good-one', propsSchema: {}},
    null,
  ]);
  assert.equal(out.length, 1);
  assert.equal(out[0].id, 'gen.good-one');
  assert.equal(out[0].name, 'good-one');
  assert.equal(out[0].propsSchema.type, 'object');
  assert.equal(out[0].propsSchema.additionalProperties, false);
  assert.deepEqual(out[0].propsSchema.required, ['a']);
  assert.deepEqual(out[0].defaults, {});
});

test('buildV4Spec：v4 导演层 + gen.* 动态组件通过校验，生成可编译 scenes', () => {
  const gen = generatedMap(normalizeGeneratedRequests([GEN_REQ]));
  const r = buildV4Spec(v4Raw(), ANALYSIS, {orientation: 'vertical', article: ARTICLE, generated: gen});
  assert.deepEqual(r.errs, []);
  assert.ok(r.spec);
  assert.equal(r.spec.specVersion, 4);
  assert.equal(r.spec.scenes.length, 3);
  assert.equal(r.spec.scenes[0].visual.component, 'gen.time-pillars');
  assert.equal(r.spec.creative_direction.structure, 'sop');
  assert.equal(r.spec.narrative.acts[0].id, 'act-1');
  assert.equal(r.spec.visual_language.theme, 'blue');
  assert.equal(r.spec.meta.theme, 'blue');
  assert.equal(r.spec.visual_language.palette.bg, '#041549');
  assert.equal(r.spec.visual_language.palette.accent, '#FFE23A');
  assert.equal(r.spec.quality_control.profile, 'seo');
  assert.deepEqual(validateSpec(r.spec, {generated: gen}), []);
  // 去掉 generated 登记后，validateSpec 应报未知生成组件
  const errs = validateSpec(r.spec, {generated: {}});
  assert.ok(errs.some((e) => /gen\.time-pillars|生成组件/.test(e)));
});

test('buildV4Spec：未设计或未使用 gen.* 会报错，促使导演重试', () => {
  const raw = v4Raw({generated_components: []});
  raw.scenes[0].visual.component = 'text.headline';
  raw.scenes[0].visual.props = {text: 'AI 出片正在改变内容生产', highlight: 'AI 出片'};
  const r = buildV4Spec(raw, ANALYSIS, {orientation: 'vertical', article: ARTICLE});
  assert.equal(r.spec, null);
  assert.ok(r.errs.some((e) => /generated_components/.test(e)));
  const r2 = buildV4Spec(v4Raw({scenes: v4Raw().scenes.map((s) => (s.id === 'hook' ? {...s, visual: {component: 'text.headline', props: {text: 'AI 出片正在改变内容生产', highlight: 'AI 出片'}, layout: 'center', motion: 'fade-up'}} : s))}), ANALYSIS, {orientation: 'vertical', article: ARTICLE});
  assert.equal(r2.spec, null);
  assert.ok(r2.errs.some((e) => /gen\.\*/.test(e)));
});

test('buildV4Spec：minGenerated=2 时只设计/使用 1 个 gen.* 会报错，2 个不同 gen.* 通过', () => {
  const r = buildV4Spec(v4Raw(), ANALYSIS, {orientation: 'vertical', article: ARTICLE, minGenerated: 2});
  assert.equal(r.spec, null);
  assert.ok(r.errs.some((e) => /generated_components 数量不足/.test(e)), r.errs.join('\n'));
  assert.ok(r.errs.some((e) => /不同 gen\.\*/.test(e)), r.errs.join('\n'));

  const GEN_REQ2 = {...GEN_REQ, id: 'gen.step-window', name: 'step-window'};
  const raw = v4Raw({generated_components: [GEN_REQ, GEN_REQ2]});
  raw.scenes[1].visual = {component: 'gen.step-window', props: {title: '流程窗口', items: ['拆口播稿', '渲染成片'], highlight: '流程窗口'}, layout: 'center', motion: 'fade-up'};
  const gen = generatedMap(normalizeGeneratedRequests([GEN_REQ, GEN_REQ2]));
  const r2 = buildV4Spec(raw, ANALYSIS, {orientation: 'vertical', article: ARTICLE, generated: gen, minGenerated: 2});
  assert.deepEqual(r2.errs, []);
  assert.ok(r2.spec);
});

test('buildV4Spec：visual_language 兼容数组/字符串形状，主题与色板统一对齐蓝色科技风基准', () => {
  const raw = v4Raw({visual_language: {theme: 'paper', palette: ['#111'], typography: '粗体', motion: '慢'}});
  const gen = generatedMap(normalizeGeneratedRequests([GEN_REQ]));
  const r = buildV4Spec(raw, ANALYSIS, {orientation: 'vertical', article: ARTICLE, generated: gen});
  assert.deepEqual(r.errs, []);
  assert.equal(r.spec.meta.theme, 'blue');
  assert.equal(r.spec.visual_language.theme, 'blue');
  assert.equal(r.spec.visual_language.palette.bg, '#041549');
  assert.deepEqual(r.spec.visual_language.typography, {note: '粗体'});
  assert.deepEqual(r.spec.visual_language.motion, {style: '慢'});
  assert.ok(componentCatalog('vertical').includes('card.cta'));
});
