import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import {spawnSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';
import {briefToSpec, intentFromBrief, promptTemplate, articlePromptTemplate, ORIENTATIONS, STRUCTURE_NAMES, normEvidence} from '../src/index.mjs';
import {materializeSpec, validateSpec, SPEC_VERSION} from '../../fc-spec/src/index.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const BIN = path.resolve(HERE, '..', 'bin', 'fc-brain.mjs');

const briefV = {
  title: '三分钟做完一件事',
  orientation: 'vertical',
  audience: '中小商家',
  style: '口播观点',
  goal: '涨粉',
  tag: '实测',
  voice: 'zh-CN-YunxiNeural',
  rate: '+10%',
  evidence: [{text: '一张纸写完清单，实测 3 分钟', source: '个人实测 2026-12'}],
  saveReason: '照着清单做，三分钟搞定',
  searchKeyword: '三分钟做完一件事',
  series: {name: '效率三分钟', episode: 'S01E01', next: '下一集讲复盘', collection: '效率合集'},
  hook: {text: '三分钟做完一件事，你信吗？', sub: '看完就会', subKw: '看完'},
  points: [{t: '先列清单', d: '一张纸写完', kw: '清单'}, '再动手'],
  quote: {lines: ['慢就是快', '少即是多'], by: '老话'},
  cta: {title: '关注我，下期见', button: '关注我'},
};

const briefH = {
  title: '一句需求如何变成成片',
  orientation: 'horizontal',
  audience: '老板', goal: '演示',
  evidence: ['实测对比：手工 120 分钟｜内部测试记录'],
  saveReason: '收藏下来，下次做片直接照抄',
  searchKeyword: 'AI 出片',
  hook: {text: '一句需求，直接出片', title: '一句需求直接出片'},
  points: [{t: '写 spec', d: '声明式'}, {t: '跑流水线', d: '一条命令'}],
  quote: {lines: ['自动化不是魔法', '是把重复的事标准化'], by: 'FC'},
  chart: {title: '耗时对比', source: '实测', bars: [{label: '手工', value: 120}, {label: 'FC', value: 8}]},
  cta: {title: '关注我，下期见', button: '关注我', pill: '关注'},
};

test('竖屏 brief → 合法 spec v2（钩子/清单/金句/Cta/收藏终卡，meta.search/save/series）', () => {
  const spec = briefToSpec(briefV);
  assert.equal(spec.specVersion, SPEC_VERSION);
  assert.equal(spec.timing.width, 1080);
  assert.equal(spec.timing.height, 1920);
  assert.equal(spec.meta.theme, 'dark');
  assert.equal(spec.meta.voice, 'zh-CN-YunxiNeural');
  assert.equal(spec.meta.rate, '+10%');
  assert.equal(spec.meta.tag, '实测');
  assert.equal(spec.meta.structure, 'opinion');
  assert.deepEqual(spec.meta.intent, {audience: '中小商家', style: '口播观点', goal: '涨粉'});
  assert.equal(spec.meta.search.keyword, '三分钟做完一件事');
  assert.equal(spec.meta.save.reason, '照着清单做，三分钟搞定');
  assert.equal(spec.meta.series.episode, 'S01E01');
  assert.equal(spec.meta.series.name, '效率三分钟');
  assert.equal(spec.meta.series.next, '下一集讲复盘');
  assert.deepEqual(spec.beats.map((b) => b.scene), ['HookText', 'Checklist', 'Quote', 'Cta', 'SaveCard']);
  assert.ok(spec.beats.every((b) => b.autoPlanned === undefined));
  assert.deepEqual(spec.beats[1].props.items.map((i) => i.t), ['先列清单', '再动手']);
  const save = spec.beats[4].props;
  assert.equal(save.reason, '照着清单做，三分钟搞定');
  assert.equal(save.keyword, '三分钟做完一件事');
  assert.deepEqual(save.sources, [{text: '一张纸写完清单，实测 3 分钟', source: '个人实测 2026-12'}]);
  assert.equal(save.series.episode, 'S01E01');
  assert.ok(spec.meta.cover.lines[0].text.includes('三分钟做完一件事'));
  assert.equal(spec.meta.cover.lines[0].hl, '三分钟做完一件事');
  assert.ok(spec.captions.emphasis.includes('三分钟做完一件事'));
  assert.deepEqual(validateSpec(materializeSpec(spec)), []);
});

test('横屏 brief → 合法 spec v2（HTitle/HPoints/HQuote/HChart/HCta/HSaveCard）', () => {
  const spec = briefToSpec(briefH);
  assert.equal(spec.specVersion, SPEC_VERSION);
  assert.equal(spec.timing.width, 1920);
  assert.equal(spec.timing.height, 1080);
  assert.equal(spec.meta.theme, 'gold');
  assert.equal(spec.meta.intent.audience, '老板');
  assert.equal(spec.meta.intent.style, ORIENTATIONS.horizontal.defaultStyle);
  assert.deepEqual(spec.beats.map((b) => b.scene), ['HTitle', 'HPoints', 'HQuote', 'HChart', 'HCta', 'HSaveCard']);
  assert.equal(spec.beats[3].props.bars.length, 2);
  assert.equal(spec.beats[3].props.bars[1].value, 8);
  assert.ok(spec.meta.deliver.file.includes('横屏'));
  assert.ok(spec.meta.title.includes('AI 出片'), '标题按搜索词');
  assert.ok(spec.beats[0].props.lines.some((l) => l.text.includes('AI 出片')) || String(spec.beats[0].props.sub || '').includes('AI 出片'));
  assert.deepEqual(spec.meta.save.sources, [{text: '实测对比：手工 120 分钟', source: '内部测试记录'}]);
  assert.equal(spec.beats[5].props.keyword, 'AI 出片');
  assert.deepEqual(validateSpec(materializeSpec(spec)), []);
});

test('orientation 可由参数覆盖 brief；theme/slug 可指定', () => {
  const spec = briefToSpec({...briefV, orientation: 'vertical'}, {orientation: 'horizontal'});
  assert.equal(spec.timing.width, 1920);
  assert.ok(spec.beats[0].scene === 'HTitle');
  assert.equal(spec.beats[spec.beats.length - 1].scene, 'HSaveCard');
  const s2 = briefToSpec({...briefV, title: 'Paper Talk', searchKeyword: 'Paper Talk', theme: 'paper', slug: 'My Demo 01'});
  assert.equal(s2.meta.theme, 'paper');
  assert.equal(s2.meta.slug, 'my-demo-01');
  assert.deepEqual(validateSpec(materializeSpec(s2)), []);
});

test('必填字段缺失抛明确错误（evidence/saveReason/searchKeyword）', () => {
  const base = {title: '最小输入', evidence: [{text: 'e', source: 's'}], saveReason: '收藏', searchKeyword: '最小输入'};
  assert.throws(() => briefToSpec({...base, evidence: undefined}), /缺少 evidence/);
  assert.throws(() => briefToSpec({...base, evidence: []}), /缺少 evidence/);
  assert.throws(() => briefToSpec({...base, evidence: [{text: '只有证据'}]}), /缺少来源 source/);
  assert.throws(() => briefToSpec({...base, evidence: '没有分隔符'}), /缺少 evidence/);
  assert.throws(() => briefToSpec({...base, saveReason: '  '}), /缺少 saveReason/);
  assert.throws(() => briefToSpec({...base, searchKeyword: ''}), /缺少 searchKeyword/);
  assert.throws(() => briefToSpec({...base, structure: 'story'}), /未知 structure/);
  assert.deepEqual(normEvidence(['证据｜来源A']), [{text: '证据', source: '来源A'}]);
});

test('最小合法 brief：只有 hook + 收藏终卡', () => {
  for (const orientation of ['vertical', 'horizontal']) {
    const spec = briefToSpec({title: '最小输入', orientation, evidence: ['事实｜出处'], saveReason: '存下来备用', searchKeyword: '最小输入'});
    assert.deepEqual(spec.beats.map((b) => b.scene), orientation === 'vertical' ? ['HookText', 'SaveCard'] : ['HTitle', 'HSaveCard']);
    assert.ok(spec.meta.series.episode === 'S01E01');
    assert.deepEqual(validateSpec(materializeSpec(spec)), []);
    assert.ok(spec.meta.intent.audience && spec.meta.intent.style && spec.meta.intent.goal);
  }
});

test('多结构：debunk/counter/case/pitfall/sop/data 生成对应场景', () => {
  assert.ok(STRUCTURE_NAMES.includes('debunk') && STRUCTURE_NAMES.includes('data'));
  const debunk = briefToSpec({...briefV, structure: 'debunk', myth: '快就是好', truth: '先列清单更快'});
  assert.deepEqual(debunk.beats.map((b) => b.scene), ['HookText', 'Compare', 'Checklist', 'Quote', 'Cta', 'SaveCard']);
  assert.equal(debunk.beats[1].props.left.label, '你以为');
  assert.equal(debunk.beats[1].props.right.label, '其实');

  const counter = briefToSpec({...briefV, structure: 'counter', compare: {left: {t: 'A 说不行'}, right: {t: '其实能行'}}});
  assert.equal(counter.beats[1].scene, 'Compare');
  assert.equal(counter.beats[1].props.right.t, '其实能行');

  const caseSpec = briefToSpec({...briefV, structure: 'case', stat: {label: '增长', value: 320, suffix: '%'}});
  assert.deepEqual(caseSpec.beats.map((b) => b.scene), ['HookText', 'Checklist', 'StatNumber', 'Quote', 'Cta', 'SaveCard']);
  assert.equal(caseSpec.beats[2].props.value, 320);

  const pit = briefToSpec({...briefV, structure: 'pitfall'});
  assert.equal(pit.beats[1].props.heading, '避坑清单');

  const sop = briefToSpec({...briefV, structure: 'sop', stat: {label: '步骤', value: 5, suffix: '步'}});
  assert.deepEqual(sop.beats.map((b) => b.scene), ['HookText', 'Checklist', 'StatNumber', 'Quote', 'Cta', 'SaveCard']);
  assert.equal(sop.beats[1].props.heading, 'SOP 步骤');

  const data = briefToSpec({...briefV, structure: 'data', stat: {label: '完播率', value: 42, suffix: '%', sub: '搜索流量更高'}});
  assert.deepEqual(data.beats.map((b) => b.scene), ['HookText', 'Checklist', 'StatNumber', 'Quote', 'Cta', 'SaveCard']);
  assert.throws(() => briefToSpec({...briefV, structure: 'data'}), /structure="data" 需要/);
});

test('series 校验：episode 格式非法报错', () => {
  assert.throws(() => briefToSpec({...briefV, series: {episode: 'E1'}}), /S01E01/);
  const s = briefToSpec({...briefV, series: {episode: 'S02E03', total: 12}});
  assert.equal(s.meta.series.episode, 'S02E03');
  assert.equal(s.meta.series.total, 12);
  assert.equal(s.beats[s.beats.length - 1].props.series.episode, 'S02E03');
});

test('brief.beats 显式数组原样透传（含 transition/voice/rate）并自动补收藏终卡', () => {
  const spec = briefToSpec({
    title: '显式',
    evidence: ['事实｜来源'],
    saveReason: '收藏备用',
    searchKeyword: '显式',
    beats: [
      {id: 'a', scene: 'HookText', text: '开场', props: {titleLines: [{text: '开场'}]}, transition: 'fade', voice: 'v1'},
      {id: 'b', scene: 'Cta', text: '关注', props: {title: '关注', button: '关注'}, rate: '+5%'},
    ],
  });
  assert.deepEqual(spec.beats.map((b) => b.scene), ['HookText', 'Cta', 'SaveCard']);
  assert.equal(spec.beats[0].voice, 'v1');
  assert.equal(spec.beats[1].rate, '+5%');
  assert.deepEqual(validateSpec(materializeSpec(spec)), []);
});

test('分镜 beats：props 原样透传（Broll/Cta titleSize）、校验失败给明确错误', () => {
  const spec = briefToSpec({
    title: '分镜实验',
    evidence: ['事实｜来源'],
    saveReason: '收藏备用',
    searchKeyword: '分镜',
    beats: [
      {id: 'intro', scene: 'Broll', text: '片头口播', props: {video: 'video/fc-intro.mp4'}, transition: 'fade'},
      {id: 'hook', scene: 'HookText', text: '钩子', props: {titleLines: [{text: '钩子', size: 132}]}},
      {id: 'cta', scene: 'Cta', text: '关注', props: {title: '想学 AI 出片，关注我', titleSize: 104, lines: [{t: '这条视频全程由 AI 生成', kw: 'AI 生成'}]}},
    ],
  });
  assert.deepEqual(spec.beats.map((b) => b.scene), ['Broll', 'HookText', 'Cta', 'SaveCard']);
  assert.equal(spec.beats[0].props.video, 'video/fc-intro.mp4');
  assert.equal(spec.beats[2].props.titleSize, 104);
  assert.deepEqual(validateSpec(materializeSpec(spec)), []);
  const base = {title: 'x', evidence: ['a｜b'], saveReason: 'r', searchKeyword: 'k'};
  const bad = (beats) => briefToSpec({...base, beats});
  assert.throws(() => briefToSpec({...base, beats: []}), /beats 为空/);
  assert.throws(() => briefToSpec({...base, beats: 'HookText'}), /beats 必须是数组/);
  assert.throws(() => bad([{scene: 'NoSuch', text: 'x'}]), /未知场景/);
  assert.throws(() => bad([{scene: 'HookText'}]), /缺少 text/);
  assert.throws(() => bad([{scene: 'HookText', text: '   '}]), /缺少 text/);
  assert.throws(() => bad([{scene: 'HookText', text: 'x', props: []}]), /props 必须是对象/);
  assert.throws(() => bad([{scene: 'HookText', text: 'x', transition: 'bounce'}]), /未知 transition/);
  assert.throws(() => bad([{id: 'a', scene: 'HookText', text: 'x'}, {id: 'a', scene: 'Quote', text: 'y'}]), /id "a" 重复/);
  assert.throws(() => bad([{scene: 'SaveCard', text: 'x'}]), /不要手写收藏终卡/);
  assert.throws(() => bad([{scene: 'HTitle', text: 'x'}]), /横屏场景，当前 orientation=vertical/);
  assert.throws(() => briefToSpec({...base, orientation: 'horizontal', beats: [{scene: 'HookText', text: 'x'}]}), /竖屏场景，当前 orientation=horizontal/);
  // 多个问题一次性报全
  assert.throws(() => bad([{scene: 'Broll', text: ''}, {scene: 'Nope', text: 'x'}]), (e) => /缺少 text/.test(e.message) && /未知场景/.test(e.message));
});
test('promptTemplate：分镜优先，含场景目录（竖/横）与 beats 示例', () => {
  const p = promptTemplate();
  assert.ok(p.includes('"beats"') && p.includes('scene') && p.includes('titleSize'));
  assert.ok(p.includes('分镜') && p.includes('自动补'));
  for (const s of ['HookText', 'Checklist', 'Quote', 'Cta', 'StatNumber', 'Compare', 'Broll', 'PointsImage', 'Chapter', 'Recap', 'SaveCard']) assert.ok(p.includes(s), `缺竖屏场景 ${s}`);
  for (const s of ['HTitle', 'HPoints', 'HQuote', 'HChart', 'HCta', 'HSaveCard']) assert.ok(p.includes(s), `缺横屏场景 ${s}`);
  assert.ok(p.includes('不要手写 SaveCard') && p.includes('绝对化用语'));
});
test('非法 brief 抛明确错误', () => {
  assert.throws(() => briefToSpec(null), /brief 必须是 JSON 对象/);
  assert.throws(() => briefToSpec([]), /brief 必须是 JSON 对象/);
  assert.throws(() => briefToSpec({}), /缺少 title/);
  assert.throws(() => briefToSpec({title: 'x', orientation: 'square', evidence: ['a｜b'], saveReason: 'r', searchKeyword: 'k'}), /未知 orientation/);
  assert.throws(
    () => briefToSpec({title: 'x', evidence: ['a｜b'], saveReason: 'r', searchKeyword: 'k', beats: [{id: 'a', scene: 'NoSuch', text: 'hi'}]}),
    /校验失败/
  );
});

test('intentFromBrief / promptTemplate', () => {
  assert.deepEqual(intentFromBrief({intent: {audience: 'A', style: 'S', goal: 'G'}}, 'vertical'), {audience: 'A', style: 'S', goal: 'G'});
  assert.equal(intentFromBrief({target: '商家'}, 'vertical').audience, '商家');
  assert.equal(intentFromBrief({}, 'horizontal').style, '专业演示');
  const p = promptTemplate();
  assert.ok(p.includes('"title"') && p.includes('orientation') && p.includes('fc-brain'));
  assert.ok(p.includes('evidence') && p.includes('saveReason') && p.includes('searchKeyword') && p.includes('structure'));
  assert.ok(p.includes('SaveCard') && p.includes('HSaveCard'));
  for (const s of STRUCTURE_NAMES) assert.ok(p.includes(s), `promptTemplate 缺结构 ${s}`);
});

test('CLI：stdin → stdout JSON；--out 落盘；非法 JSON 退出码 1', () => {
  const r = spawnSync(process.execPath, [BIN, '-'], {input: JSON.stringify(briefV), encoding: 'utf8'});
  assert.equal(r.status, 0, r.stderr);
  const spec = JSON.parse(r.stdout);
  assert.equal(spec.beats[0].scene, 'HookText');
  assert.deepEqual(validateSpec(materializeSpec(spec)), []);
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'fc-brain-'));
  try {
    const out = path.join(dir, 'spec.json');
    const r2 = spawnSync(process.execPath, [BIN, '-', `--out=${out}`, '--orientation=horizontal'], {input: JSON.stringify(briefV), encoding: 'utf8'});
    assert.equal(r2.status, 0, r2.stderr);
    assert.ok(r2.stderr.includes('已生成 spec'));
    assert.equal(JSON.parse(fs.readFileSync(out, 'utf8')).timing.width, 1920);
    const r3 = spawnSync(process.execPath, [BIN, '-'], {input: '{bad', encoding: 'utf8'});
    assert.equal(r3.status, 1);
    assert.ok(r3.stderr.includes('不是合法 JSON'));
    const r4 = spawnSync(process.execPath, [BIN, '--prompt'], {encoding: 'utf8'});
    assert.equal(r4.status, 0);
    assert.ok(r4.stdout.includes('brief'));
  } finally {
    fs.rmSync(dir, {recursive: true, force: true});
  }
});


test('articlePromptTemplate：文章任务约束（原样嵌入文章、只输出 JSON、AI 声明 CTA、横竖屏 Cta 场景）', () => {
  const p = articlePromptTemplate({article: '这是文章正文 ABC', source: '某作者《某文》'});
  assert.ok(p.includes('这是文章正文 ABC'));
  assert.ok(p.includes('某作者《某文》'));
  assert.ok(p.includes('只输出一个 JSON 对象'));
  assert.ok(p.includes('不要用 Broll') && p.includes('不写 beats'));
  assert.ok(p.includes('最后一个 beat 必须是 Cta'));
  assert.ok(p.includes('这条视频全程由 AI 生成') && p.includes('想学 AI 出片，关注我'));
  assert.ok(p.includes('HookText') && p.includes('HTitle'));
  assert.ok(p.includes('原样包含 searchKeyword') && p.includes('原样、连续出现 searchKeyword'));
  const withTitle = articlePromptTemplate({article: 'x', title: '指定标题'});
  assert.ok(withTitle.includes('作品标题指定为: 指定标题') && withTitle.includes('强制采用'));
  const h = articlePromptTemplate({article: 'x', orientation: 'horizontal'});
  assert.ok(h.includes('最后一个 beat 必须是 HCta') && h.includes('orientation 固定为 "horizontal"'));
  assert.throws(() => articlePromptTemplate({article: '   '}), /文章内容为空/);
});

test('briefToSpec + vertical-doc：即使 brief 没给 docreel 也生成 meta.docreel.shots；brand 为空无 FC引擎', () => {
  const spec = briefToSpec({...briefV, brand: {name: ''}}, {orientation: 'vertical', template: 'vertical-doc'});
  const dr = spec.meta.docreel;
  assert.ok(Array.isArray(dr.shots) && dr.shots.length >= 3);
  assert.equal(dr.shots[0].type, 'docTiles');
  assert.equal(dr.shots[0].from, '@hook');
  assert.equal(dr.shots[0].to, '@points');
  const save = dr.shots.at(-1);
  assert.equal(save.type, 'docSave');
  assert.equal(save.from, '@cta');
  assert.equal(save.to, '@end+0.5');
  assert.equal(save.props.brand, null);
  assert.ok(!/FC\s*引擎/.test(JSON.stringify(spec)));
  assert.doesNotThrow(() => validateSpec(spec));
  // 未指定模板时保持旧行为，不出 docreel
  const plain = briefToSpec(briefV);
  assert.equal(plain.meta.docreel, undefined);
});

test('briefToSpec + vertical-doc：归一化 LLM docreel 并校验锚点/类型', () => {
  const withReel = {
    ...briefV,
    docreel: {
      shots: [
        {type: 'docTiles', from: '@hook', to: '@points', props: {tiles: [{label: '先列清单'}, {label: '再动手'}, {label: '复盘'}]}},
        {type: 'docQuote', from: '@points', to: '@quote', props: {line1: '慢就是快', line2hl: '少即是多'}},
        {type: 'docStat', from: '@quote', to: '@cta', props: {countAt: 0.2, barsAt: 0.4, bars: [{label: '手工', value: 120}, {label: 'AI', value: 8}]}},
      ],
    },
  };
  const spec = briefToSpec(withReel, {orientation: 'vertical', template: 'vertical-doc'});
  const dr = spec.meta.docreel;
  assert.deepEqual(dr.shots.map((s) => s.type), ['docTiles', 'docQuote', 'docStat', 'docSave']);
  assert.deepEqual(dr.shots[2].props.bars.map((b) => b.label), ['手工', 'AI']);
  assert.equal(dr.chapters.points, '02 / 要点');
  assert.equal(dr.shots.at(-1).props.brand, null);
  assert.doesNotThrow(() => validateSpec(spec));

  // 横屏套 vertical-doc 直接拒绝
  assert.throws(() => briefToSpec(briefH, {orientation: 'horizontal', template: 'vertical-doc'}), /只支持竖屏/);
  // 未知/禁止的镜头类型
  assert.throws(() => briefToSpec({...briefV, docreel: {shots: [{type: 'docStage', from: '@hook', to: '@cta', props: {img: 'a.png'}}]}}, {orientation: 'vertical', template: 'vertical-doc'}), /docStage/);
  // 坏锚点
  assert.throws(() => briefToSpec({...briefV, docreel: {shots: [
    {type: 'docTiles', from: '@hook', to: '@points', props: {tiles: [{label: '甲'}, {label: '乙'}]}},
    {type: 'docTerminal', from: '@ghost', to: '@cta', props: {cmd: '$ fc create article.md', stages: [{label: '读', at: 0.1}]}},
  ]}}, {orientation: 'vertical', template: 'vertical-doc'}), /ghost/);
});

test('articlePromptTemplate + vertical-doc：提示词说明文档流镜头自动生成且无 FC引擎；默认 prompt 也无 FC引擎', () => {
  const p = articlePromptTemplate({article: '文章正文', template: 'vertical-doc'});
  assert.ok(p.includes('【文档流 vertical-doc】') && p.includes('meta.docreel.shots'));
  assert.ok(p.includes('按 beats 逐条自动生成') && p.includes('不要输出 docreel'));
  assert.ok(p.includes('Checklist / Recap') && p.includes('Compare') && p.includes('Chapter'));
  assert.ok(!/FC\s*引擎/.test(p));
  assert.ok(!/FC\s*引擎/.test(promptTemplate()));
  const plain = articlePromptTemplate({article: '文章正文'});
  assert.ok(!plain.includes('【文档流 vertical-doc】'));
  assert.ok(!/FC\s*引擎/.test(plain));
});

test('briefToSpec + vertical-doc：逐 beat 自动镜头；Chapter 标题作章节、Compare 左右栏、Quote 保留原文', () => {
  const brief = {
    ...briefV,
    beats: [
      {id: 'hook', scene: 'HookText', text: '三分钟做完一件事，你信吗？', props: {}},
      {id: 'ch1', scene: 'Chapter', text: '第一，门槛。', props: {title: '门槛'}},
      {id: 'cmp', scene: 'Compare', text: '不是不稀缺，而是没人看。', props: {heading: '供给 vs 注意力', left: {label: '供给', t: '数量增长非常快', d: '很多人都在做'}, right: {label: '注意力', t: '获得播放的只是少数', d: '竞争的是注意力'}}},
      {id: 'q', scene: 'Quote', text: '创业最怕的不是成本高，而是投入可控，收入不可控。', props: {lines: ['创业最怕的不是成本高', '而是投入可控，收入不可控'], source: '原文'}},
      {id: 'cta', scene: 'Cta', text: '这条视频由 AI 生成。想学 AI 出片，关注我。', props: {pill: 'AI 出片', title: '想学 AI 出片，关注我', titleSize: 104, lines: [{t: '这条视频由 AI 生成', kw: 'AI 生成'}], button: '关注我', flash: true}},
    ],
  };
  const spec = briefToSpec(brief, {orientation: 'vertical', template: 'vertical-doc'});
  const dr = spec.meta.docreel;
  assert.deepEqual(dr.shots.map((s) => s.type), ['docTiles', 'docTerminal', 'docTerminal', 'docQuote', 'docSave']);
  assert.deepEqual([dr.shots[1].from, dr.shots[1].to], ['@ch1', '@cmp']);
  assert.deepEqual([dr.shots[2].from, dr.shots[2].to], ['@cmp', '@q']);
  assert.deepEqual(dr.shots[2].props.lines.map((l) => l.text), ['供给：数量增长非常快', '注意力：获得播放的只是少数']);
  assert.deepEqual(dr.shots[2].props.stages.map((s) => s.label), ['供给', '注意力']);
  assert.ok(dr.shots[2].props.lines.at(-1).cursor);
  assert.equal(dr.shots[3].from, '@q');
  assert.equal(dr.shots[3].to, '@cta');
  assert.equal(dr.shots[3].props.line1, '创业最怕的不是成本高');
  assert.equal(dr.shots[3].props.line2pre, '而是');
  assert.equal(dr.shots[3].props.line2hl, '投入可控，收入不可控');
  assert.equal(dr.chapters.hook, '开场');
  assert.equal(dr.chapters.ch1, '01 / 门槛');
  assert.equal(dr.chapters.cmp, '01 / 门槛');
  assert.equal(dr.chapters.q, '01 / 门槛');
  assert.equal(dr.chapters.cta, '行动');
  assert.equal(dr.chapters.save, '收藏关注');
  assert.doesNotThrow(() => validateSpec(spec));
});
