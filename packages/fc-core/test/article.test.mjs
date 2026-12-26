import test from 'node:test';
import assert from 'node:assert/strict';
import {
  extractJson,
  callArticleLLM,
  applyArticleDefaults,
  checkAccountBrief,
  checkArticleVerbatim,
  articleToBrief,
  articleToProject,
  ARTICLE_DEFAULTS,
  briefToSpec,
} from '../src/api.mjs';

const articleV = '这是一篇讲清单法的文章。三分钟做完一件事，你信吗？先列清单，一张纸写完；再动手，只做一件。';
const articleH = '三分钟做完一件事，你信吗？';

const briefV = {
  title: '三分钟做完一件事',
  orientation: 'vertical',
  structure: 'opinion',
  evidence: [{text: '一张纸写完清单，实测 3 分钟', source: '个人实测 2026-12'}],
  saveReason: '照着清单做，三分钟搞定',
  searchKeyword: '三分钟做完一件事',
  cover: {lines: [{text: '三分钟', size: 104}, {text: '做完一件事', size: 170, hl: '做完一件事'}, {text: '实测清单法', size: 58}]},
  beats: [
    {id: 'hook', scene: 'HookText', text: '三分钟做完一件事，你信吗？', props: {pills: ['实测'], titleLines: [{text: '三分钟', size: 132}, {text: '做完一件事', size: 132, hl: '三分钟'}]}},
    {id: 'points', scene: 'Checklist', text: '先列清单，一张纸写完；再动手，只做一件。', props: {heading: '两步走', items: [{t: '先列清单', d: '一张纸写完', kw: '先列清单'}, {t: '再动手', d: '只做一件事', kw: '再动手'}]}},
    {id: 'cta', scene: 'Cta', text: '这条视频全程由 AI 生成。想学 AI 出片，关注我。', props: {pill: 'AI 出片', title: '想学 AI 出片，关注我', titleSize: 104, lines: [{t: '这条视频全程由 AI 生成', kw: 'AI 生成'}], button: '关注我', flash: true}},
  ],
};

function mockRes(text, {model = 'mock-model', usage = {output_tokens: 100}} = {}) {
  return {ok: true, status: 200, text: async () => JSON.stringify({model, content: [{type: 'thinking', thinking: '...'}, {type: 'text', text}], usage, stop_reason: 'end_turn'})};
}

test('extractJson：纯 JSON / ```json 代码块 / 前后解释文字 / 不合法报错', () => {
  assert.deepEqual(extractJson('{"a":1}'), {a: 1});
  assert.deepEqual(extractJson('```json\n{"a": "x} y"}\n```'), {a: 'x} y'});
  assert.deepEqual(extractJson('好的，下面是 brief：\n{"a": {"b": 2}}\n以上。'), {a: {b: 2}});
  assert.throws(() => extractJson('没有 json'), /没有 JSON 对象/);
  assert.throws(() => extractJson('{"a": 1'), /不完整/);
  assert.throws(() => extractJson(''), /输出为空/);
});

test('applyArticleDefaults：默认 brand 置空 + 忽略 LLM brand + evidence 补 source + defaults 可覆盖', () => {
  const raw = {title: 'T', searchKeyword: '虚拟类商品', brand: {name: 'FC引擎', tagline: '自动化内容生产引擎'}, evidence: ['无来源证据', {text: '缺来源', source: ''}, {text: '有来源', source: '已有'}], beats: briefV.beats};
  const b = applyArticleDefaults(raw, {source: '知乎回答'});
  assert.equal(b.brand.name, '');
  assert.equal(b.brand.tagline, '');
  assert.equal(b.brand.footer, '');
  assert.equal(b.cover.footerSub, '');
  assert.equal(b.cover.footerB, '想学 AI 出片，关注我');
  assert.equal(b.voice, 'zh-CN-YunjianNeural');
  assert.equal(b.disclosure.ai, true);
  assert.equal(b.series.episode, 'S01E01');
  assert.ok(b.captions.emphasis.includes('AI'));
  assert.ok(b.captions.emphasis.includes('虚拟类商品'));
  assert.equal(b.evidence[0], '无来源证据｜知乎回答');
  assert.equal(b.evidence[1].source, '知乎回答');
  assert.equal(b.evidence[2].source, '已有');
  const b2 = applyArticleDefaults(raw, {defaults: {voice: 'zh-CN-YunxiNeural', series: {episode: 'S02E03'}}, orientation: 'horizontal'});
  assert.equal(b2.voice, 'zh-CN-YunxiNeural');
  assert.equal(b2.series.episode, 'S02E03');
  assert.equal(b2.orientation, 'horizontal');
  // --defaults 显式给了品牌名时才派生「抖音搜索」落款
  const b3 = applyArticleDefaults(raw, {source: '知乎回答', defaults: {brand: {name: '某品牌'}}});
  assert.equal(b3.brand.name, '某品牌');
  assert.equal(b3.brand.footer, '抖音搜索「虚拟类商品」');
  assert.equal(b3.cover.footerSub, '抖音搜索「虚拟类商品」');
  assert.throws(() => applyArticleDefaults(null), /不是 JSON 对象/);
  assert.throws(() => applyArticleDefaults({}, {orientation: 'square'}), /未知 orientation/);
});

test('checkAccountBrief：缺 beats / 缺 Cta / 无 AI 声明 / 无关注 / 无素材用媒体场景', () => {
  const ok = applyArticleDefaults(briefV, {});
  assert.deepEqual(checkAccountBrief(ok), []);
  assert.match(checkAccountBrief({...ok, beats: [{scene: 'HookText', text: 'x'}]}).join('\n'), /必须有 Cta/);
  const noAi = {...ok, beats: [ok.beats[0], {...ok.beats[2], text: '想学出片，关注我', props: {title: '想学 AI 出片，关注我'}}]};
  // props.title 含 AI 视为明示；text 与 props 都不含 AI 才报错
  assert.deepEqual(checkAccountBrief(noAi), []);
  const reallyNoAi = {...ok, beats: [ok.beats[0], {scene: 'Cta', text: '关注我', props: {title: '关注我'}}]};
  assert.match(checkAccountBrief(reallyNoAi).join('\n'), /必须明示这是 AI 生成/);
  const noFollow = {...ok, beats: [ok.beats[0], {scene: 'Cta', text: '这条视频全程由 AI 生成', props: {}}]};
  assert.match(checkAccountBrief(noFollow).join('\n'), /必须包含「关注」引导/);
  const withBroll = {...ok, beats: [ok.beats[0], {id: 'b', scene: 'Broll', text: '素材', props: {video: 'video/x.mp4'}}, ok.beats[2]]};
  assert.match(checkAccountBrief(withBroll).join('\n'), /不能用素材场景: Broll/);
  assert.deepEqual(checkAccountBrief(withBroll, {allowMedia: true}), []);
  assert.match(checkAccountBrief({...ok, beats: []}).join('\n'), /必须用 beats/);
  const h = {...ok, orientation: 'horizontal'};
  assert.match(checkAccountBrief(h).join('\n'), /必须有 HCta/);
  // 搜索词 SEO 规则
  const badTitle = {...ok, title: '没有关键词的标题'};
  assert.match(checkAccountBrief(badTitle).join('\n'), /title 必须原样包含 searchKeyword/);
  const badHook = {...ok, cover: {lines: [{text: '三分钟', size: 104}]}, beats: [{...ok.beats[0], text: '很快就能做完一件事', props: {}}, ok.beats[2]]};
  assert.match(checkAccountBrief(badHook).join('\n'), /必须原样连续出现在 cover\.lines 或第一个 beat/);
  const noEm = {...ok, captions: {emphasis: ['AI']}};
  assert.match(checkAccountBrief(noEm).join('\n'), /captions\.emphasis 必须包含 searchKeyword/);
  // 关键词在首屏 props（titleLines）里也算
  const propHook = {...ok, cover: {lines: [{text: '别的', size: 104}]}, beats: [{...ok.beats[0], text: '你信吗？', props: {titleLines: [{text: '三分钟做完一件事', size: 132}]}}, ok.beats[2]]};
  assert.deepEqual(checkAccountBrief(propHook), []);
});

test('callArticleLLM：缺凭据报明确错误；HTTP 失败带状态码', async () => {
  const keys = ['FC_ARTICLE_API_KEY', 'ANTHROPIC_AUTH_TOKEN', 'ANTHROPIC_API_KEY', 'DEEPSEEK_API_KEY'];
  const saved = Object.fromEntries(keys.map((k) => [k, process.env[k]]));
  for (const k of keys) delete process.env[k];
  try {
    await assert.rejects(() => callArticleLLM('hi'), /缺少 LLM 凭据/);
    process.env.FC_ARTICLE_API_KEY = 'test-key';
    await assert.rejects(
      () => callArticleLLM('hi', {fetchImpl: async () => ({ok: false, status: 401, text: async () => 'bad key'})}),
      /HTTP 401.*bad key/,
    );
  } finally {
    for (const k of keys) {
      if (saved[k] === undefined) delete process.env[k];
      else process.env[k] = saved[k];
    }
  }
});

test('callArticleLLM：默认关闭 thinking 防长 JSON 被截断；FC_ARTICLE_THINKING=1 可开', async () => {
  const savedKey = process.env.FC_ARTICLE_API_KEY;
  const savedThink = process.env.FC_ARTICLE_THINKING;
  process.env.FC_ARTICLE_API_KEY = 'test-key';
  delete process.env.FC_ARTICLE_THINKING;
  const bodies = [];
  const fetchImpl = async (url, init) => {
    bodies.push(JSON.parse(init.body));
    return mockRes('{"ok":1}');
  };
  try {
    await callArticleLLM('hi', {fetchImpl, maxTokens: 16384});
    assert.deepEqual(bodies[0].thinking, {type: 'disabled'});
    assert.equal(bodies[0].max_tokens, 16384);
    process.env.FC_ARTICLE_THINKING = '1';
    await callArticleLLM('hi', {fetchImpl});
    assert.equal(bodies[1].thinking, undefined);
  } finally {
    if (savedKey === undefined) delete process.env.FC_ARTICLE_API_KEY;
    else process.env.FC_ARTICLE_API_KEY = savedKey;
    if (savedThink === undefined) delete process.env.FC_ARTICLE_THINKING;
    else process.env.FC_ARTICLE_THINKING = savedThink;
  }
});

test('articleToBrief：成功返回校验通过的 brief；默认 vertical-doc 生成 meta.docreel；brand 为空', async () => {
  const calls = [];
  const fetchImpl = async (url, init) => {
    calls.push({url, init});
    return mockRes(JSON.stringify(briefV));
  };
  const res = await articleToBrief(articleV, {source: '某文', fetchImpl, defaults: {series: {episode: 'S02E01'}}});
  assert.equal(res.attempts, 1);
  assert.equal(res.model, 'mock-model');
  assert.equal(res.template, 'vertical-doc');
  assert.equal(res.brief.brand.name, '');
  assert.equal(res.brief.brand.footer, '');
  assert.equal(res.brief.series.episode, 'S02E01');
  assert.equal(calls.length, 1);
  assert.match(calls[0].url, /\/v1\/messages$/);
  const body = JSON.parse(calls[0].init.body);
  assert.ok(body.messages[0].content.includes(articleV));
  assert.ok(body.messages[0].content.includes('文章 → 分镜 brief'));
  assert.ok(body.messages[0].content.includes('【文档流 vertical-doc】'));
  assert.ok(body.messages[0].content.includes('"docreel"'));
  assert.ok(!body.messages[0].content.includes('FC引擎'));
  assert.equal(calls[0].init.headers['x-api-key'], process.env.FC_ARTICLE_API_KEY || process.env.ANTHROPIC_AUTH_TOKEN);
  const spec = briefToSpec(res.brief, {orientation: res.brief.orientation, template: res.template});
  assert.deepEqual(spec.beats.map((b) => b.scene), ['HookText', 'Checklist', 'Cta', 'SaveCard']);
  // 没给 docreel 时由 beats 确定性兜底
  const dr = spec.meta.docreel;
  assert.ok(Array.isArray(dr.shots) && dr.shots.length >= 3);
  assert.deepEqual(dr.shots.map((s) => s.type), ['docTiles', 'docTerminal', 'docSave']);
  assert.equal(dr.shots[0].from, '@hook');
  assert.equal(dr.shots[0].to, '@points');
  assert.equal(dr.shots[1].from, '@points');
  assert.equal(dr.shots[1].to, '@cta');
  const save = dr.shots[dr.shots.length - 1];
  assert.equal(save.from, '@cta');
  assert.equal(save.to, '@end+0.5');
  assert.equal(save.props.brand, null);
  assert.deepEqual(Object.keys(dr.chapters), ['hook', 'points', 'cta', 'save']);
  assert.ok(!/FC\s*引擎/.test(JSON.stringify(spec)));
  assert.equal(spec.meta.brand.name, '');
  assert.equal(spec.meta.deliverName, '三分钟做完一件事');
  assert.ok(!spec.meta.deliver.file.startsWith('FC引擎'));
});

test('articleToBrief：--title 强制覆盖 title 和 search.title', async () => {
  const raw = {...briefV, search: {title: '旧标题', subtitle: '副标题'}};
  const fetchImpl = async () => mockRes(JSON.stringify(raw));
  const res = await articleToBrief(articleV, {fetchImpl, title: '三分钟做完一件事：清单法'});
  assert.equal(res.brief.title, '三分钟做完一件事：清单法');
  assert.equal(res.brief.search.title, '三分钟做完一件事：清单法');
  assert.equal(res.brief.search.subtitle, '副标题');
  const spec = briefToSpec(res.brief);
  assert.equal(spec.meta.title, '三分钟做完一件事：清单法');
  assert.equal(spec.meta.search.title, '三分钟做完一件事：清单法');
});

test('articleToBrief：输出缺 Cta 时带错误原因重试，第二次通过', async () => {
  const bad = {...briefV, beats: [briefV.beats[0], briefV.beats[1]]};
  const seen = [];
  const fetchImpl = async (url, init) => {
    const body = JSON.parse(init.body);
    seen.push(body.messages[0].content);
    return mockRes(seen.length === 1 ? JSON.stringify(bad) : '```json\n' + JSON.stringify(briefV) + '\n```');
  };
  const res = await articleToBrief(articleV, {fetchImpl, maxAttempts: 3});
  assert.equal(res.attempts, 2);
  assert.equal(seen.length, 2);
  assert.match(seen[1], /上一次输出没有通过校验/);
  assert.match(seen[1], /必须有 Cta/);
});

test('articleToBrief：多次不通过抛最后错误', async () => {
  const fetchImpl = async () => mockRes('{"title":"缺一堆字段"}');
  await assert.rejects(
    () => articleToBrief(articleV, {fetchImpl, maxAttempts: 2}),
    (e) => /共试 2 次/.test(e.message) && /必须用 beats/.test(e.message),
  );
});

test('articleToProject：dry 产出合法 spec（不落盘，默认 vertical-doc + 空 brand）', async () => {
  const fetchImpl = async () => mockRes(JSON.stringify(briefV));
  const res = await articleToProject(null, articleV, {fetchImpl, dry: true});
  assert.equal(res.project.ok, true);
  assert.equal(res.project.dry, true);
  assert.equal(res.template, 'vertical-doc');
  assert.deepEqual(res.project.beats, ['HookText', 'Checklist', 'Cta', 'SaveCard']);
  assert.equal(res.project.spec.meta.brand.name, '');
  assert.equal(res.project.spec.meta.brand.name, ARTICLE_DEFAULTS.brand.name);
  assert.ok(Array.isArray(res.project.spec.meta.docreel.shots) && res.project.spec.meta.docreel.shots.length);
  assert.equal(res.project.spec.meta.docreel.shots.at(-1).props.brand, null);
});

test('articleToBrief：LLM 返回 docreel 时归一化（补默认、去品牌字眼、强制 brand null）', async () => {
  const raw = {
    ...briefV,
    docreel: {
      chapters: {hook: '01 / 开场'},
      shots: [
        {type: 'docTiles', from: '@hook', to: '@points', props: {tiles: [{label: '清单'}, {label: '动手'}]}},
        {type: 'docTerminal', from: '@points', to: '@cta', props: {title: '两步走 [[g|FC引擎]]', cmd: '$ fc create article.md', lines: [{text: '先列清单'}], stages: []}},
        {type: 'docSave', props: {headline: '想学 AI 出片', big: '关注 FC引擎', brand: {name: 'FC引擎', tagline: '自动化内容生产引擎'}}},
      ],
    },
  };
  const fetchImpl = async () => mockRes(JSON.stringify(raw));
  const res = await articleToBrief(articleV, {fetchImpl});
  assert.equal(res.attempts, 1);
  const spec = briefToSpec(res.brief, {orientation: 'vertical', template: res.template});
  const dr = spec.meta.docreel;
  assert.deepEqual(dr.shots.map((s) => s.type), ['docTiles', 'docTerminal', 'docSave']);
  const tiles = dr.shots[0].props.tiles;
  assert.equal(tiles.length, 2);
  assert.ok(tiles.every((t) => Array.from(t.label).length <= 3));
  assert.deepEqual([tiles[0].left, tiles[0].top, tiles[0].color], [60, 270, '#FEA5FE']);
  assert.deepEqual([tiles[1].left, tiles[1].top, tiles[1].color], [560, 270, '#95AAFE']);
  assert.equal(tiles[0].at, 0.3);
  assert.equal(tiles[1].at, 0.75);
  assert.ok(!/FC\s*引擎/.test(JSON.stringify(dr)));
  assert.ok(dr.shots[1].props.stages.length >= 1);
  const save = dr.shots[2];
  assert.equal(save.from, '@cta');
  assert.equal(save.to, '@end+0.5');
  assert.equal(save.props.brand, null);
  assert.ok(Array.isArray(save.props.files) && save.props.files.length >= 1);
  assert.equal(dr.chapters.hook, '01 / 开场');
  assert.equal(dr.chapters.points, '02 / 要点');
  assert.equal(dr.chapters.save, '04 / 收藏关注');
});

test('articleToBrief：docreel 用 docStage 或坏锚点时带错误重试，第二次通过', async () => {
  const bad = {...briefV, docreel: {shots: [{type: 'docStage', from: '@hook', to: '@cta', props: {img: 'img/x.png'}}]}};
  const badAnchor = {...briefV, docreel: {shots: [
    {type: 'docTiles', from: '@hook', to: '@points', props: {tiles: [{label: '清单'}]}},
    {type: 'docTerminal', from: '@nope', to: '@cta', props: {cmd: '$ fc create article.md', lines: [], stages: [{label: '拆', at: 0.1}]}},
  ]}};
  const seen = [];
  const fetchImpl = async (url, init) => {
    const body = JSON.parse(init.body);
    seen.push(body.messages[0].content);
    if (seen.length === 1) return mockRes(JSON.stringify(bad));
    if (seen.length === 2) return mockRes(JSON.stringify(badAnchor));
    return mockRes(JSON.stringify(briefV));
  };
  const res = await articleToBrief(articleV, {fetchImpl, maxAttempts: 3});
  assert.equal(res.attempts, 3);
  assert.match(seen[1], /上一次输出没有通过校验/);
  assert.match(seen[1], /不能用 docStage/);
  assert.match(seen[2], /锚点引用了不存在的 beat "nope"/);
});

test('articleToBrief：horizontal 默认不套 vertical-doc；显式 vertical-doc + horizontal 直接报错', async () => {
  let called = 0;
  await assert.rejects(
    () => articleToBrief('文章', {orientation: 'horizontal', template: 'vertical-doc', fetchImpl: async () => { called++; throw new Error('不应调用 LLM'); }}),
    /只支持竖屏/,
  );
  assert.equal(called, 0);
  const briefH = {
    title: '三分钟做完一件事',
    orientation: 'horizontal',
    evidence: [{text: '一张纸写完清单，实测 3 分钟', source: '个人实测 2026-12'}],
    saveReason: '照着清单做，三分钟搞定',
    searchKeyword: '三分钟做完一件事',
    cover: {lines: [{text: '三分钟做完一件事', size: 104}]},
    beats: [
      {id: 'h', scene: 'HTitle', text: '三分钟做完一件事，你信吗？', props: {lines: [{text: '三分钟做完一件事', size: 120}]}},
      {id: 'cta', scene: 'HCta', text: '这条视频全程由 AI 生成。想学 AI 出片，关注我。', props: {kicker: 'AI 出片', lines: [{text: '想学 AI 出片，关注我'}], button: '关注我'}},
    ],
  };
  const fetchImpl = async () => mockRes(JSON.stringify(briefH));
  const res = await articleToBrief(articleH, {orientation: 'horizontal', fetchImpl});
  assert.equal(res.template, '');
  const spec = briefToSpec(res.brief, {orientation: 'horizontal', template: res.template});
  assert.equal(spec.meta.docreel, undefined);
  assert.equal(spec.meta.brand.name, '');
  assert.equal(spec.timing.width, 1920);
});


test('checkArticleVerbatim：口播必须逐字摘自原文；结尾 Cta 豁免；引用类文案也要原文可查', () => {
  assert.deepEqual(checkArticleVerbatim(briefV, articleV), []);
  // 自动补的收藏终卡 SaveCard 豁免（文案来自 saveReason/searchKeyword，不是原文摘录）
  const withSave = {...briefV, beats: [...briefV.beats, {id: 'save', scene: 'SaveCard', text: '先收藏这条。抖音搜索「三分钟做完一件事」，下期见。', props: {}}]};
  assert.deepEqual(checkArticleVerbatim(withSave, articleV), []);
  // 改写/概括/换词被拦
  const rewritten = {...briefV, beats: briefV.beats.map((b, i) => (i === 1 ? {...b, text: '先列清单再动手，两步搞定。'} : b))};
  assert.match(checkArticleVerbatim(rewritten, articleV).join('\n'), /必须逐字摘自原文/);
  // 调换原文顺序被拦
  const swapped = {...briefV, beats: [
    {...briefV.beats[0], text: '再动手，只做一件；先列清单，一张纸写完。'},
    briefV.beats[1], briefV.beats[2],
  ]};
  assert.match(checkArticleVerbatim(swapped, articleV).join('\n'), /顺序与原文不一致/);
  // 原文写十个原因却被概括成4个坑
  const ten = '第一，原因甲。第二，原因乙。第三，原因丙。第四，原因丁。第五，原因戊。第六，原因己。第七，原因庚。第八，原因辛。第九，原因壬。第十，原因癸。';
  const tampered = {...briefV, beats: [
    {...briefV.beats[0], text: '十个原因。'},
    {...briefV.beats[1], text: '普通人容易踩的4个坑。'},
    briefV.beats[2],
  ]};
  const errs = checkArticleVerbatim(tampered, ten);
  assert.ok(errs.some((e) => e.includes('原文找不到')));
  // docQuote / docTerminal lines 改写被拦
  const quoteBad = {...briefV, docreel: {shots: [
    {type: 'docTiles', props: {tiles: [{label: '清单'}]}},
    {type: 'docQuote', props: {line1: '三分钟就能搞定一切', line2hl: '清单'}},
    {type: 'docTerminal', props: {lines: [{text: '这是原文没有的话'}]}},
  ]}};
  const e2 = checkArticleVerbatim(quoteBad, articleV).join('\n');
  assert.match(e2, /shots\[1\]\.line1/);
  assert.match(e2, /shots\[2\]\.lines\[0\]/);
  // 画面 kw 必须在本段口播原样出现、不含标点、≤11 字（否则字幕切不到会被 QC 打回）
  const kwNotInText = {...briefV, beats: briefV.beats.map((b, i) => (i === 1 ? {...b, props: {...b.props, items: [{t: '生产门槛', kw: '生产门槛'}, {t: '再动手', kw: '再动手'}]}} : b))};
  assert.match(checkArticleVerbatim(kwNotInText, articleV).join('\n'), /kw「生产门槛」必须原样出现在本段口播/);
  const kwPunct = {...briefV, beats: briefV.beats.map((b, i) => (i === 1 ? {...b, props: {...b.props, items: [{t: '先列清单', kw: '先列清单，一张纸'}, {t: '再动手', kw: '再动手'}]}} : b))};
  assert.match(checkArticleVerbatim(kwPunct, articleV).join('\n'), /kw「先列清单，一张纸」不能含标点/);
  const kwLong = {...briefV, beats: briefV.beats.map((b, i) => (i === 1 ? {...b, props: {...b.props, items: [{t: '先列清单', kw: '先列清单一张纸写完再动手'}, {t: '再动手', kw: '再动手'}]}} : b))};
  assert.match(checkArticleVerbatim(kwLong, articleV).join('\n'), /kw「先列清单一张纸写完再动手」太长/);
});

test('articleToBrief：口播篡改原文会被校验打回并重试', async () => {
  const bad = {...briefV, beats: briefV.beats.map((b, i) => (i === 1 ? {...b, text: '两步搞定一切。'} : b))};
  const seen = [];
  const fetchImpl = async (url, init) => {
    const body = JSON.parse(init.body);
    seen.push(body.messages[0].content);
    return mockRes(JSON.stringify(seen.length === 1 ? bad : briefV));
  };
  const res = await articleToBrief(articleV, {fetchImpl, maxAttempts: 2});
  assert.equal(res.attempts, 2);
  assert.match(seen[1], /必须逐字摘自原文/);
  assert.ok(seen[1].includes('原文找不到'));
});
