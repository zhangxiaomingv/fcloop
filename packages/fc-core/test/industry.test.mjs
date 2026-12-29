import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import {
  listIndustries,
  getIndustry,
  resolveIndustry,
  industryMatchScore,
  industryPromptBlock,
  topicComplianceHints,
  parseZhihu,
  parseBaidu,
  parseToutiao,
  parseBilibili,
  filterByIndustry,
  hotToTopic,
  guessStructure,
  fetchTopics,
  expandHotTopic,
  addTopic,
  listTopics,
  pickTopic,
  loadTopics,
  directorV4Prompt,
  analystPrompt,
  topicToArticle,
  pickSearchKeyword,
} from '../src/api.mjs';

async function withTmp(fn) {
  const base = fs.mkdtempSync(path.join(os.tmpdir(), 'fc-industry-'));
  const prev = process.env.FC_TOPICS;
  process.env.FC_TOPICS = path.join(base, 'state', 'topics.json');
  try {
    return await fn(base);
  } finally {
    if (prev === undefined) delete process.env.FC_TOPICS;
    else process.env.FC_TOPICS = prev;
  }
}

const SAMPLES = {
  zhihu: {data: [{target: {id: 11, title: 'DeepSeek 发布新模型，自媒体创作者怎么用', url: 'https://www.zhihu.com/question/11'}, detail_text: '1650 万热度'}]},
  baidu: {data: {cards: [{content: [{content: [{isTop: false, index: 1, url: 'https://m.baidu.com/s?word=x', word: 'AI 视频工具新规发布', hotTag: '0'}]}]}]}},
  toutiao: {data: [{Title: 'DeepSeek 新进展：短视频创作者慌了', HotValue: '123456', Url: 'https://www.toutiao.com/x', Label: '热'}]},
  bilibili: {data: {list: [{title: '可灵 AI 做短视频教程', bvid: 'BV1xx', stat: {view: 1000}, tname: '科技'}]}},
};
const URL_TO_KEY = {
  'api.zhihu.com': 'zhihu',
  'top.baidu.com': 'baidu',
  'toutiao.com': 'toutiao',
  'api.bilibili.com': 'bilibili',
};
function fakeFetch({fail = []} = {}) {
  return async (url) => {
    const domain = Object.keys(URL_TO_KEY).find((k) => url.includes(k));
    const key = URL_TO_KEY[domain];
    if (fail.includes(key)) return {ok: false, status: 500, json: async () => ({})};
    return {ok: true, status: 200, json: async () => SAMPLES[key]};
  };
}

test('行业包：listIndustries / getIndustry / resolveIndustry', () => {
  const list = listIndustries();
  assert.ok(list.some((x) => x.id === 'fcloop'));
  const ind = getIndustry('fcloop');
  assert.equal(ind.id, 'fcloop');
  assert.ok(ind.positioning);
  assert.ok(ind.hookFormulas.length > 0);
  assert.ok(ind.complianceHints.some((x) => /不阻断/.test(x)));
  assert.equal(getIndustry('fcloop').id, 'fcloop');
  assert.equal(resolveIndustry('fcloop').id, 'fcloop');
  assert.equal(resolveIndustry(), null);
  assert.throws(() => getIndustry('不存在的行业'), /找不到行业包/);
});

test('industryPromptBlock 注入定位/钩子/合规提示', () => {
  const ind = getIndustry('fcloop');
  const block = industryPromptBlock(ind);
  assert.match(block, /行业定位/);
  assert.match(block, /爆款钩子公式库/);
  assert.match(block, /仅提示，不阻断/);
  assert.equal(industryPromptBlock(null), '');
});

test('industryMatchScore：强关键词得分高于弱关键词，无关为 0', () => {
  const ind = getIndustry('fcloop');
  const strong = industryMatchScore({title: 'DeepSeek 新模型发布，自媒体创作者怎么看'}, ind);
  const weak = industryMatchScore({title: '最新软件更新公告'}, ind);
  const none = industryMatchScore({title: '今日菜价上涨'}, ind);
  assert.ok(strong.score > weak.score);
  assert.equal(none.score, 0);
  assert.deepEqual(none.hits, []);
});

test('合规提示只提示不阻断：有绝对化词/导流词仍可入库', () => {
  return withTmp(() => {
    const ind = getIndustry('fcloop');
    const hints = topicComplianceHints({title: '最强 AI 文章转视频工具 https://x.com 加微信'}, ind);
    assert.ok(hints.some((h) => /绝对化词/.test(h)));
    assert.ok(hints.some((h) => /站外导流/.test(h)));
    assert.ok(hints.some((h) => /禁用定位/.test(h)));
    assert.ok(hints.every((h) => /不阻断/.test(h)));
    const res = addTopic({title: '最强 AI 文章转视频工具', structure: 'opinion'});
    assert.ok(res.topic.id);
    assert.equal(loadTopics().topics.length, 1);
  });
});

test('pickTopic --industry：行业相关选题排在前面，reason 带行业分与提示', () => {
  return withTmp(() => {
    addTopic({title: '今日菜价上涨', structure: 'opinion', heat: 60});
    addTopic({title: '自媒体创作者用 AI 做短视频的流程', structure: 'sop', heat: 60});
    addTopic({title: '最强 AI 工具，自媒体创作者必备', structure: 'sop', heat: 60});
    const ind = getIndustry('fcloop');
    const plain = pickTopic({});
    assert.ok(plain);
    const picked = pickTopic({industry: ind});
    assert.match(picked.title, /自媒体|AI/);
    assert.equal(picked.reason.industry, 'fcloop');
    assert.ok(picked.reason.industryBonus > 0);
    const list = listTopics({industry: ind});
    assert.ok(list[0].industryBonus > 0);
  });
});

test('热榜解析：四源字段归一', () => {
  assert.equal(parseZhihu(SAMPLES.zhihu)[0].title, 'DeepSeek 发布新模型，自媒体创作者怎么用');
  assert.match(parseZhihu(SAMPLES.zhihu)[0].hotText, /1650 万热度/);
  assert.equal(parseBaidu(SAMPLES.baidu)[0].title, 'AI 视频工具新规发布');
  assert.equal(parseToutiao(SAMPLES.toutiao)[0].hot, 123456);
  const bili = parseBilibili(SAMPLES.bilibili)[0];
  assert.equal(bili.title, '可灵 AI 做短视频教程');
  assert.match(bili.url, /bilibili\.com\/video\/BV1xx/);
  assert.equal(bili.hot, 1000);
});

test('filterByIndustry 只按标题匹配', () => {
  const ind = getIndustry('fcloop');
  const {matched, skipped} = filterByIndustry(
    [
      {title: 'DeepSeek 发布新模型', source: 'zhihu', rank: 1},
      {title: '今日菜价上涨', source: 'zhihu', rank: 2},
    ],
    ind,
  );
  assert.equal(matched.length, 1);
  assert.equal(skipped.length, 1);
  assert.ok(matched[0].matchScore > 0);
});

test('guessStructure 启发式', () => {
  assert.equal(guessStructure('如何看待 DeepSeek 新模型', getIndustry('fcloop')), 'opinion');
  assert.equal(guessStructure('AI 做短视频教程：3 步流程', getIndustry('fcloop')), 'sop');
  assert.equal(guessStructure('别再用一键成片了', getIndustry('fcloop')), 'pitfall');
  assert.equal(guessStructure('新规发布：平台数据报告', getIndustry('fcloop')), 'data');
});

test('hotToTopic 生成选题字段', () => {
  const ind = getIndustry('fcloop');
  const t = hotToTopic({title: 'DeepSeek 发布新模型', source: 'zhihu', rank: 1, hotText: '1650 万热度', url: 'https://www.zhihu.com/question/1', matchScore: 16, matchHits: ['DeepSeek'], strongHits: ['DeepSeek']}, ind);
  assert.equal(t.source, '知乎热榜');
  assert.match(t.note, /第 1 名/);
  assert.ok(t.heat > 0);
  assert.ok(t.tags.includes('fcloop'));
  assert.equal(t.cta, ind.cta);
  assert.equal(t.hotWord, 'DeepSeek');
});

test('fetchTopics：四源合并 + 行业筛选 + 写入选题库，单源失败隔离', async () => {
  await withTmp(async () => {
    const ind = getIndustry('fcloop');
    const res = await fetchTopics({industry: ind, fetchImpl: fakeFetch(), minMatch: 5});
    assert.equal(res.errors.length, 0);
    assert.ok(res.total >= 4);
    assert.ok(res.topics.length >= 3);
    assert.equal(res.added, res.topics.length);
    assert.equal(loadTopics().topics.length, res.topics.length);
    // 再抓一次：同 id 合并更新，不重复新增
    const again = await fetchTopics({industry: ind, fetchImpl: fakeFetch(), minMatch: 5});
    assert.equal(again.added, 0);
    assert.equal(again.updated, res.topics.length);
    // 单源失败隔离
    const partial = await fetchTopics({industry: ind, fetchImpl: fakeFetch({fail: ['bilibili']}), dryRun: true, minMatch: 5});
    assert.equal(partial.errors.length, 1);
    assert.equal(partial.errors[0].source, 'bilibili');
    assert.ok(partial.topics.length >= 2);
  });
});

test('fetchTopics dry：不写盘，仍返回带 id 的候选', async () => {
  await withTmp(async () => {
    const ind = getIndustry('fcloop');
    const res = await fetchTopics({industry: ind, fetchImpl: fakeFetch(), dryRun: true, minMatch: 5});
    assert.ok(res.topics.every((t) => t.id));
    assert.equal(loadTopics().topics.length, 0);
  });
});

test('fetchTopics 合规提示不阻断：带绝对化词的热点仍入库并附提示', async () => {
  await withTmp(async () => {
    const ind = getIndustry('fcloop');
    const ff = async (url) => {
      if (url.includes('baidu')) return {ok: true, status: 200, json: async () => ({data: {cards: [{content: [{content: [{index: 1, word: '最强 AI 短视频工具发布', url: 'https://m.baidu.com/x'}]}]}]}})};
      if (url.includes('zhihu')) return {ok: true, status: 200, json: async () => ({data: [{target: {title: 'DeepSeek 发布新模型，自媒体创作者关注', url: 'https://www.zhihu.com/q/2'}, detail_text: '1000 万热度'}]})};
      return {ok: false, status: 404, json: async () => ({})};
    };
    const res = await fetchTopics({industry: ind, sources: ['zhihu', 'baidu'], fetchImpl: ff, minMatch: 5});
    assert.ok(res.topics.some((t) => /最强/.test(t.title)));
    assert.ok(res.hints.some((h) => h.hints.some((x) => /绝对化词/.test(x))));
  });
});

test('expandHotTopic：LLM 改写结果合并进选题', async () => {
  const ind = getIndustry('fcloop');
  const callLLM = async () => ({text: JSON.stringify({title: 'DeepSeek 新模型发布：一个人做自媒体的机会在哪', structure: 'data', hook: '平台变了，你的生产方式变了吗？', searchKeyword: 'AI 做自媒体'})});
  const ex = await expandHotTopic({title: 'DeepSeek 发布新模型', source: 'zhihu', rank: 1, hotText: '1000 万热度'}, ind, {callLLM});
  assert.equal(ex.structure, 'data');
  assert.match(ex.title, /自媒体/);
  assert.equal(ex.searchKeyword, 'AI 做自媒体');
});

test('行业视觉装置库与 genComponentsMin 注入提示块', () => {
  const ind = getIndustry('fcloop');
  assert.ok(ind.visualKit?.length >= 4);
  assert.ok(ind.genComponentsMin >= 2);
  const block = industryPromptBlock(ind);
  assert.match(block, /行业画面装置库/);
  assert.match(block, /分镜\/节奏配方/);
  assert.equal(ind.genComponentsMin, 3);
  assert.match(block, /generated_components 至少 3 个/);
});

test('pickSearchKeyword：优先行业搜索词且贴近标题', () => {
  const ind = getIndustry('fcloop');
  assert.equal(pickSearchKeyword({title: 'DeepSeek 说 AI 明年强到无法想象，AI 做视频会更容易吗', searchKeyword: 'DeepSeek'}, ind), 'AI 做视频');
  assert.equal(pickSearchKeyword({title: '随便', searchKeyword: 'AI 做自媒体'}, ind), 'AI 做自媒体');
});

test('topicToArticle：按选题+行业包生成 Markdown 原稿，补 CTA/标题关键词，缺关键词时重试', async () => {
  const ind = getIndustry('fcloop');
  const topic = {title: 'DeepSeek 说 AI 明年强到无法想象', structure: 'opinion', searchKeyword: 'DeepSeek', hotWord: 'DeepSeek'};
  const kw = pickSearchKeyword(topic, ind);
  let calls = 0;
  const callLLM = async (prompt) => {
    calls += 1;
    assert.match(prompt, /行业画面装置库/);
    assert.match(prompt, new RegExp(`搜索词「${kw.replace(/\s+/g, '\\s*')}」`));
    if (calls === 1) return {text: '没有搜索词也没有标题的一段话。', model: 'fake'};
    return {text: `# 关于${kw}的一次观察\n\n第一段讲${kw}，模型变强对创作者是好事。\n\n第二段说清流水线。`, model: 'fake'};
  };
  const r = await topicToArticle(topic, ind, {callLLM});
  assert.equal(calls, 2);
  assert.equal(r.keyword, kw);
  assert.equal(r.model, 'fake');
  assert.match(r.article, /^# /);
  assert.ok(r.article.includes(kw));
  assert.ok(r.article.includes(ind.cta));
  assert.equal(r.title, `关于${kw}的一次观察`.replace(kw, kw));
  assert.ok(r.article.trimEnd().endsWith(ind.cta));
});
