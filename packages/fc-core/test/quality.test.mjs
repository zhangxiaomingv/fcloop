import test from 'node:test';
import assert from 'node:assert/strict';
import {
  QUALITY_PROFILES,
  QUALITY_PROFILE_IDS,
  normalizeQualityProfile,
  resolveQualityProfile,
  validateSpec,
} from '../../fc-spec/src/index.mjs';
import {normalizeAnalysis, buildV3Spec} from '../../fc-brain/src/index.mjs';
import {seoCheck} from '../pipeline/qc.mjs';

const ARTICLE = 'AI 出片正在改变内容生产。过去做一条视频要三天，现在用 AI 引擎十分钟就能完成。第一步，把文章拆成口播稿。第二步，给口播配画面和字幕。第三步，一键渲染成片。';

const ANALYSIS = {
  title: 'AI 出片十分钟成片',
  summary: 'AI 引擎把做视频从三天缩短到十分钟。',
  structure: 'sop',
  thesis: 'AI 出片改变内容生产',
  searchKeyword: 'AI 出片',
  saveReason: '三步流程照着做就能出片',
  keyPoints: [{point: '过去做一条视频要三天', quote: '现在用 AI 引擎十分钟就能完成'}],
  chapters: ['钩子'],
};

const SEO_PLAN = {
  title: 'AI 出片十分钟成片',
  theme: 'dark',
  beats: [
    {id: 'hook', text: 'AI 出片正在改变内容生产。', visual: {component: 'text.headline', props: {text: 'AI 出片正在改变内容生产', highlight: 'AI 出片', sub: '过去三天 现在十分钟'}, layout: 'center', motion: 'fade-up'}},
    {id: 'b1', text: '过去做一条视频要三天，现在用 AI 引擎十分钟就能完成。', visual: {component: 'card.stat', props: {value: 10, unit: '分钟', label: '制作周期', note: '过去要三天'}, layout: 'center', motion: 'zoom-in'}},
    {id: 'b2', text: '第一步，把文章拆成口播稿。第二步，给口播配画面和字幕。第三步，一键渲染成片。', visual: {component: 'flow.steps', props: {title: '三步出片', steps: [{title: '拆口播稿'}, {title: '配画面字幕'}, {title: '渲染成片'}]}, layout: 'center', motion: 'fade-up'}},
    {id: 'cta', text: '这条视频全程由 AI 生成。觉得有用先收藏，想学 AI 出片，关注我。', visual: {component: 'card.cta', props: {headline: '先收藏，再慢慢看', reason: '三步流程照着做就能出片', keyword: 'AI 出片', button: '关注', action: '想学 AI 出片，关注我'}, layout: 'center', motion: 'fade-up'}},
  ],
};

const FREE_BEATS = [
  {id: 'b1', text: 'AI 正在重塑每个人的工作方式。', visual: {component: 'text.headline', props: {text: 'AI 正在重塑每个人的工作方式', highlight: 'AI', sub: '新的生产力'}, layout: 'center', motion: 'fade-up'}},
  {id: 'b2', text: '把复杂的事情拆成三步，先做最小的一步。', visual: {component: 'card.stat', props: {value: 3, unit: '步', label: '拆解', note: '最小可行动'}, layout: 'center', motion: 'zoom-in'}},
  {id: 'b3', text: '重复的流程固化成工具，工具再交给团队。', visual: {component: 'flow.steps', props: {title: '固化流程', steps: [{title: '拆'}, {title: '固化'}, {title: '交给团队'}]}, layout: 'center', motion: 'fade-up'}},
];

function analysis(over = {}, quality = 'seo') {
  const {analysis: a, errs} = normalizeAnalysis({...ANALYSIS, ...over}, {article: ARTICLE, quality});
  assert.deepEqual(errs, []);
  return a;
}

/* ---------------- 档位配置 ---------------- */

test('quality profile：默认 seo，未知档位抛错并列出可选值', () => {
  assert.deepEqual(QUALITY_PROFILE_IDS, ['seo', 'editorial', 'minimal']);
  assert.equal(normalizeQualityProfile(undefined).id, 'seo');
  assert.equal(normalizeQualityProfile('editorial').id, 'editorial');
  assert.throws(() => normalizeQualityProfile('bogus'), /未知 quality profile "bogus".*seo, editorial, minimal/);
  assert.equal(resolveQualityProfile({}).id, 'seo');
  assert.equal(resolveQualityProfile({quality_control: {profile: 'minimal'}}).id, 'minimal');
  for (const id of QUALITY_PROFILE_IDS) {
    assert.deepEqual(QUALITY_PROFILES[id].blocking, ['compliance', 'ai_disclosure'], id);
    assert.equal(QUALITY_PROFILES[id].publish.ai, true, id);
  }
});

test('quality profile：validateSpec 校验 quality_control.profile 合法性', () => {
  const spec = {specVersion: 3, meta: {title: 't', theme: 'dark'}, timing: {fps: 30, maxUnits: 11, width: 1080, height: 1920}, captions: {}, beats: [{id: 'b1', text: 'x', visual: {component: 'text.headline', props: {text: 'x'}}}]};
  assert.deepEqual(validateSpec({...spec, quality_control: {profile: 'editorial'}}).filter((e) => /quality|profile/.test(e)), []);
  const bad = validateSpec({...spec, quality_control: {profile: 'nope'}});
  assert.ok(bad.some((e) => /未知 quality profile/.test(e)), bad.join('\n'));
  assert.ok(validateSpec({...spec, quality_control: 'seo'}).some((e) => /quality_control 必须是对象/.test(e)));
});

/* ---------------- buildV3Spec 按档位切换 ---------------- */

test('quality profile seo（默认）：行为不变 —— 自动补收藏终卡、搜索词/收藏理由必填、字段无 quality_control', () => {
  const noCta = {...SEO_PLAN, beats: SEO_PLAN.beats.slice(0, 3)};
  const r = buildV3Spec(noCta, analysis(), {orientation: 'vertical', article: ARTICLE});
  assert.deepEqual(r.errs, []);
  assert.equal(r.spec.beats[r.spec.beats.length - 1].visual.component, 'card.cta');
  assert.equal(r.spec.quality_control, undefined);
  assert.equal(r.spec.meta.search.keyword, 'AI 出片');
  assert.equal(r.spec.meta.save.reason, ANALYSIS.saveReason);

  const noKw = {...analysis(), searchKeyword: '', saveReason: ''};
  const missing = buildV3Spec({...SEO_PLAN, searchKeyword: '', saveReason: ''}, noKw, {orientation: 'vertical', article: ARTICLE});
  assert.equal(missing.spec, null);
  assert.ok(missing.errs.some((e) => /缺少 searchKeyword/.test(e)), missing.errs.join('\n'));
  assert.ok(missing.errs.some((e) => /缺少 saveReason/.test(e)), missing.errs.join('\n'));
});

test('quality profile editorial：不强制逐字/搜索词/收藏终卡，不自动补 CTA，写入 quality_control.profile', () => {
  const plan = {title: '内容生产的新方式', theme: 'dark', beats: FREE_BEATS};
  const a = analysis({searchKeyword: '', saveReason: ''}, 'editorial');
  const r = buildV3Spec(plan, a, {orientation: 'vertical', article: ARTICLE, defaults: {quality_control: {profile: 'editorial'}}});
  assert.deepEqual(r.errs, []);
  assert.equal(r.spec.quality_control.profile, 'editorial');
  assert.equal(r.spec.beats.length, 3);
  assert.ok(!r.spec.beats.some((b) => b.visual.component === 'card.cta'));
  assert.equal(r.spec.meta.search, undefined);
  assert.equal(r.spec.meta.save, undefined);
  assert.equal(r.spec.meta.title, '内容生产的新方式');
  // 默认 seo 下同一份 plan（口播非原文、无搜索词、无收藏终卡、组件够 3 种）必须报错
  const strict = buildV3Spec(plan, a, {orientation: 'vertical', article: ARTICLE});
  assert.equal(strict.spec, null);
  assert.ok(strict.errs.some((e) => /缺少 searchKeyword/.test(e)));
  assert.ok(strict.errs.some((e) => /不是原文|篡改|原文/.test(e)), strict.errs.join('\n'));
});

test('quality profile minimal：放宽多样性限制；editorial 仍检查多样性', () => {
  const same = {
    title: '同一组件四连',
    beats: [1, 2, 3, 4].map((n) => ({id: `b${n}`, text: `这是第${n}句 AI 时代的口播文案，完全重新创作。`, visual: {component: 'text.headline', props: {text: `第 ${n} 句`, highlight: 'AI'}, layout: 'center', motion: 'fade-up'}})),
  };
  const a = analysis({searchKeyword: '', saveReason: ''}, 'editorial');
  const ed = buildV3Spec(same, a, {orientation: 'vertical', article: ARTICLE, defaults: {quality_control: {profile: 'editorial'}}});
  assert.equal(ed.spec, null);
  assert.ok(ed.errs.some((e) => /组件过于单一/.test(e)), ed.errs.join('\n'));
  const min = buildV3Spec(same, a, {orientation: 'vertical', article: ARTICLE, defaults: {quality_control: {profile: 'minimal'}}});
  assert.deepEqual(min.errs, []);
  assert.equal(min.spec.quality_control.profile, 'minimal');
  assert.equal(min.spec.beats.length, 4);
});

test('quality profile：AI 声明在所有档位都阻断', () => {
  const noAi = {
    title: '没有任何声明',
    beats: [
      {id: 'b1', text: '今天聊聊内容生产的变化。', visual: {component: 'text.headline', props: {text: '内容生产的变化', highlight: '变化'}, layout: 'center', motion: 'fade-up'}},
      {id: 'b2', text: '第一，把流程写下来。', visual: {component: 'card.stat', props: {value: 1, unit: '步', label: '流程', note: '写下来'}, layout: 'center', motion: 'zoom-in'}},
      {id: 'b3', text: '第二，把重复的部分交给工具。', visual: {component: 'flow.steps', props: {title: '两步走', steps: [{title: '写下来'}, {title: '交给工具'}]}, layout: 'center', motion: 'fade-up'}},
    ],
  };
  const a = analysis({searchKeyword: '', saveReason: ''}, 'editorial');
  for (const profile of ['editorial', 'minimal']) {
    const r = buildV3Spec(noAi, a, {orientation: 'vertical', article: ARTICLE, defaults: {quality_control: {profile}}});
    assert.equal(r.spec, null, profile);
    assert.ok(r.errs.some((e) => /AI 生成/.test(e)), `${profile}: ${r.errs.join('\n')}`);
  }
  // seo 档：终卡缺 AI 同样阻断（搜索词不含 AI，终卡 props 里由引擎兜底补的也只有搜索词）
  const aNoAi = analysis({searchKeyword: '内容生产'});
  const seoNoAi = {...SEO_PLAN, beats: SEO_PLAN.beats.map((b) => (b.id === 'cta' ? {...b, text: '觉得有用先收藏，关注我。', visual: {...b.visual, props: {...b.visual.props, keyword: '', action: '关注我'}}} : b))};
  const sr = buildV3Spec(seoNoAi, aNoAi, {orientation: 'vertical', article: ARTICLE});
  assert.equal(sr.spec, null);
  assert.ok(sr.errs.some((e) => /card\.cta 必须明示.*AI/.test(e)), sr.errs.join('\n'));
});

test('quality profile：未知档位在 buildV3Spec 返回错误而不是抛异常', () => {
  const r = buildV3Spec(SEO_PLAN, analysis(), {orientation: 'vertical', article: ARTICLE, defaults: {quality_control: {profile: 'bogus'}}});
  assert.equal(r.spec, null);
  assert.ok(r.errs.some((e) => /未知 quality profile/.test(e)));
});

/* ---------------- qc seoCheck 按档位切换 ---------------- */

test('qc seoCheck：seo 阻断缺收藏终卡/搜索词；editorial 同 spec 不阻断且不报 AI 误伤', () => {
  const base = {specVersion: 3, meta: {orientation: 'vertical', structure: 'opinion', search: {}}, beats: [{id: 'b1', text: '内容', visual: {component: 'text.headline', props: {text: '内容'}}}]};
  const run = (spec) => {
    const items = [];
    seoCheck(spec, (level, msg) => items.push({level, msg}));
    return items;
  };
  const seo = run(base);
  assert.ok(seo.some((i) => i.level === 'block' && /收藏终卡/.test(i.msg)), JSON.stringify(seo));
  assert.ok(seo.some((i) => i.level === 'block' && /目标搜索词/.test(i.msg)), JSON.stringify(seo));
  const ed = run({...base, quality_control: {profile: 'editorial'}});
  assert.equal(ed.filter((i) => i.level === 'block').length, 0, JSON.stringify(ed));
  assert.ok(ed.some((i) => /editorial/.test(i.msg)));
  const min = run({...base, quality_control: {profile: 'minimal'}});
  assert.equal(min.filter((i) => i.level === 'block').length, 0, JSON.stringify(min));
});
