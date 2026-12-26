import test from 'node:test';
import assert from 'node:assert/strict';
import {
  extractJson,
  callArticleLLM,
  applyArticleDefaults,
  checkAccountBrief,
  articleToBrief,
  articleToProject,
  ARTICLE_DEFAULTS,
  briefToSpec,
} from '../src/api.mjs';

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
    {id: 'cta', scene: 'Cta', text: '这条视频全程由 AI 生成。想学 AI 出片，关注我。', props: {pill: 'AI 出片', title: '想学 AI 出片，关注我', titleSize: 104, lines: [{t: '这条视频全程由 AI 生成', kw: 'AI 生成'}], button: '关注 FC引擎', flash: true}},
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

test('applyArticleDefaults：合并固定项 + 关键词派生 footer + evidence 补 source + defaults 可覆盖', () => {
  const raw = {title: 'T', searchKeyword: '虚拟类商品', evidence: ['无来源证据', {text: '缺来源', source: ''}, {text: '有来源', source: '已有'}], beats: briefV.beats};
  const b = applyArticleDefaults(raw, {source: '知乎回答'});
  assert.equal(b.brand.name, 'FC引擎');
  assert.equal(b.brand.footer, '抖音搜索「虚拟类商品」');
  assert.equal(b.cover.footerSub, '抖音搜索「虚拟类商品」');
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

test('articleToBrief：成功返回校验通过的 brief；请求带 prompt 与固定项合并', async () => {
  const calls = [];
  const fetchImpl = async (url, init) => {
    calls.push({url, init});
    return mockRes(JSON.stringify(briefV));
  };
  const res = await articleToBrief('这是一篇讲清单法的文章', {source: '某文', fetchImpl, defaults: {series: {episode: 'S02E01'}}});
  assert.equal(res.attempts, 1);
  assert.equal(res.model, 'mock-model');
  assert.equal(res.brief.brand.footer, '抖音搜索「三分钟做完一件事」');
  assert.equal(res.brief.series.episode, 'S02E01');
  assert.equal(calls.length, 1);
  assert.match(calls[0].url, /\/v1\/messages$/);
  const body = JSON.parse(calls[0].init.body);
  assert.ok(body.messages[0].content.includes('这是一篇讲清单法的文章'));
  assert.ok(body.messages[0].content.includes('文章 → 分镜 brief'));
  assert.equal(calls[0].init.headers['x-api-key'], process.env.FC_ARTICLE_API_KEY || process.env.ANTHROPIC_AUTH_TOKEN);
  const spec = briefToSpec(res.brief);
  assert.deepEqual(spec.beats.map((b) => b.scene), ['HookText', 'Checklist', 'Cta', 'SaveCard']);
});

test('articleToBrief：--title 强制覆盖 title 和 search.title', async () => {
  const raw = {...briefV, search: {title: '旧标题', subtitle: '副标题'}};
  const fetchImpl = async () => mockRes(JSON.stringify(raw));
  const res = await articleToBrief('文章', {fetchImpl, title: '三分钟做完一件事：清单法'});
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
  const res = await articleToBrief('文章', {fetchImpl, maxAttempts: 3});
  assert.equal(res.attempts, 2);
  assert.equal(seen.length, 2);
  assert.match(seen[1], /上一次输出没有通过校验/);
  assert.match(seen[1], /必须有 Cta/);
});

test('articleToBrief：多次不通过抛最后错误', async () => {
  const fetchImpl = async () => mockRes('{"title":"缺一堆字段"}');
  await assert.rejects(
    () => articleToBrief('文章', {fetchImpl, maxAttempts: 2}),
    (e) => /共试 2 次/.test(e.message) && /必须用 beats/.test(e.message),
  );
});

test('articleToProject：dry 产出合法 spec（不落盘）', async () => {
  const fetchImpl = async () => mockRes(JSON.stringify(briefV));
  const res = await articleToProject(null, '文章', {fetchImpl, dry: true});
  assert.equal(res.project.ok, true);
  assert.equal(res.project.dry, true);
  assert.deepEqual(res.project.beats, ['HookText', 'Checklist', 'Cta', 'SaveCard']);
  assert.equal(res.project.spec.meta.brand.name, ARTICLE_DEFAULTS.brand.name);
});
