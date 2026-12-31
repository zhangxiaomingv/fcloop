import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {
  SCRIPT_DEFAULTS,
  spokenChars,
  splitClauses,
  deFillTranscript,
  validateScript,
  scriptEmphasis,
  articleToScript,
  writeScriptFiles,
} from '../src/api.mjs';
import {rhythmCheck} from '../pipeline/qc.mjs';

function mockRes(text, {model = 'mock-model', usage = {output_tokens: 100}} = {}) {
  return {ok: true, status: 200, text: async () => JSON.stringify({model, content: [{type: 'text', text}], usage})};
}

const withKey = async (fn) => {
  const saved = process.env.FC_ARTICLE_API_KEY;
  process.env.FC_ARTICLE_API_KEY = 'test-key';
  try {
    return await fn();
  } finally {
    if (saved === undefined) delete process.env.FC_ARTICLE_API_KEY;
    else process.env.FC_ARTICLE_API_KEY = saved;
  }
};

const goodRaw = {
  title: '女生用 AI 做 App 月流水 34 万美元',
  voiceover: '不会写代码，也能做 App 月流水 34 万美元。\n她只用了一个办法。',
  sentences: [
    {text: '不会写代码，也能做 App 月流水 34 万美元。', emphasis: ['34 万美元', '不存在'], beat: 'hook'},
    {text: '她只用了一个办法。', emphasis: ['一个办法'], beat: 'point'},
  ],
  hooks: ['不会写代码，也能做 App 月流水 34 万美元。', '她怎么做到的？', '一个月 34 万美元。'],
  hookChosen: 1,
  durationEstimate: 7.0,
  removed: ['嗯', '那个'],
  notes: 'n',
};

test('spokenChars：去掉空白、标点、符号', () => {
  assert.equal(spokenChars('不会写代码，也能做 App 月流水 34 万美元。'), '不会写代码也能做App月流水34万美元'.length);
  assert.equal(spokenChars('  '), 0);
  assert.equal(spokenChars(''), 0);
});

test('splitClauses：按标点切短句，保留结尾标点', () => {
  const c = splitClauses('第一句，第二句。\n第三句！');
  assert.deepEqual(c, ['第一句，', '第二句。', '第三句！']);
  assert.deepEqual(splitClauses(''), []);
});

test('deFillTranscript：去口吃重复、口头禅、句首语气词，不误删正常内容', () => {
  const r = deFillTranscript('嗯，那个，我我觉得这个App很好用。就是说，然后呢，我们就就就做了。其实吧，对吧，三个月流水到 34 万美元。');
  assert.ok(!/嗯，/.test(r.text));
  assert.ok(!/那个，/.test(r.text));
  assert.ok(!/就是说/.test(r.text));
  assert.ok(!/然后呢/.test(r.text));
  assert.ok(!/其实吧/.test(r.text));
  assert.ok(!/对吧/.test(r.text));
  assert.ok(!/我我/.test(r.text));
  assert.ok(!/就就/.test(r.text));
  assert.ok(r.text.includes('这个App很好用'));
  assert.ok(r.text.includes('34 万美元'));
  assert.ok(r.removed.includes('嗯'));
  assert.ok(r.removed.includes('就是说'));
  // 正常句尾语气词不删
  const ok = deFillTranscript('这真的很好用哦。');
  assert.equal(ok.text, '这真的很好用哦。');
});

test('validateScript：合格稿保持原序，过滤不在句中的高亮词，计算时长', () => {
  const v = validateScript(goodRaw);
  assert.deepEqual(v.errs, []);
  assert.equal(v.script.sentences.length, 2);
  assert.deepEqual(v.script.sentences[0].emphasis, ['34 万美元']);
  assert.ok(v.warnings.some((w) => w.includes('已移除不在句中的高亮词')));
  assert.equal(v.script.hookChosen, 1);
  assert.equal(v.script.spokenChars, spokenChars(goodRaw.voiceover));
  assert.equal(v.script.durationEstimate, Math.round((v.script.spokenChars / SCRIPT_DEFAULTS.charsPerSecond) * 10) / 10);
  assert.deepEqual(scriptEmphasis(v), ['34 万美元', '一个办法']);
});

test('validateScript：超长句按标点自动拆成 ≤26 字短句并同步 voiceover 校验', () => {
  const long = '这是一句非常非常长的句子，它中间有逗号，也有句号，但是整句加起来远远超过了二十六个字。';
  const voiceover = long + '\n结尾一句。';
  const v = validateScript({
    voiceover,
    sentences: [{text: long, emphasis: ['逗号', '不存在']}, {text: '结尾一句。'}],
    hooks: ['钩子一', '钩子二', '钩子三'],
  });
  assert.deepEqual(v.errs, []);
  assert.ok(v.script.sentences.length >= 3);
  for (const s of v.script.sentences) assert.ok([...s.text].length <= 26, s.text);
  assert.ok(v.warnings.some((w) => w.includes('超长句已按标点拆')));
  // 高亮词只留给包含它的分句
  const withEm = v.script.sentences.filter((s) => s.emphasis.includes('逗号'));
  assert.equal(withEm.length, 1);
  assert.ok(withEm[0].text.includes('逗号'));
});

test('validateScript：无标点超长句、voiceover 不一致、缺 hooks 报错', () => {
  const noPunct = '一'.repeat(40);
  const v1 = validateScript({voiceover: noPunct, sentences: [{text: noPunct}], hooks: ['a', 'b', 'c']});
  assert.ok(v1.errs.some((e) => e.includes('超过 26 字')));
  const v2 = validateScript({voiceover: '完全不同的话。', sentences: [{text: '第一句。'}], hooks: ['a', 'b', 'c']});
  assert.ok(v2.errs.some((e) => e.includes('必须原样出现在 voiceover 中')));
  const v3 = validateScript({voiceover: '第一句。', sentences: [{text: '第一句。'}], hooks: []});
  assert.ok(v3.errs.some((e) => e.includes('hooks')));
  const v4 = validateScript(null);
  assert.ok(v4.errs.length);
});

test('validateScript：sentences/voiceover 缺一时可自动补齐', () => {
  const v1 = validateScript({voiceover: '第一句，第二句。\n第三句。', hooks: ['a', 'b', 'c']});
  assert.deepEqual(v1.errs, []);
  assert.equal(v1.script.sentences.length, 3);
  const v2 = validateScript({sentences: [{text: '第一句。', beat: 'hook'}, {text: '第二句。', beat: 'hook'}, {text: '第三句。', beat: 'point'}], hooks: ['a', 'b', 'c']});
  assert.deepEqual(v2.errs, []);
  assert.equal(v2.script.voiceover, '第一句。第二句。\n第三句。');
});

test('articleToScript：调用 LLM 并校验；首次不合格会带错误重试；记录 attempts', () =>
  withKey(async () => {
    const calls = [];
    const fetchImpl = async (url, init) => {
      calls.push(JSON.parse(init.body));
      if (calls.length === 1) return mockRes(JSON.stringify({voiceover: '坏稿', sentences: [{text: '坏稿'}], hooks: []}));
      return mockRes(JSON.stringify(goodRaw));
    };
    const logs = [];
    const res = await articleToScript('原文一段。', {fetchImpl, log: (m) => logs.push(m)});
    assert.equal(res.attempts, 2);
    assert.equal(calls.length, 2);
    assert.ok(calls[0].messages[0].content.includes('口播稿编剧'));
    assert.ok(calls[1].messages[0].content.includes('上一次输出的问题'));
    assert.equal(res.script.sentences.length, 2);
    assert.equal(res.attemptsLog.length, 2);
    assert.equal(res.attemptsLog[0].ok, false);
    assert.equal(res.attemptsLog[1].ok, true);
    assert.equal(res.attemptsLog[0].kind, 'scriptwriter');
    assert.ok(logs.some((m) => m.includes('口播稿改写')));
    assert.ok(logs.some((m) => m.includes('口播稿: 2 个短句')));
    // 重试耗尽后抛出
    const badFetch = async () => mockRes(JSON.stringify({voiceover: '坏稿', sentences: [{text: '坏稿'}], hooks: []}));
    await assert.rejects(() => articleToScript('原文', {fetchImpl: badFetch, maxAttempts: 2}), /口播稿未通过校验/);
  }));

test('writeScriptFiles：写 script.json/script.md 及 attempts', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'fc-script-'));
  try {
    const v = validateScript(goodRaw);
    const res = {script: v.script, warnings: v.warnings, model: 'mock', attemptsLog: []};
    const out = writeScriptFiles(dir, res, {title: 'T', sourceKind: 'article'});
    const j = JSON.parse(fs.readFileSync(out.jsonFile, 'utf8'));
    assert.equal(j.version, 1);
    assert.equal(j.sourceKind, 'article');
    assert.equal(j.voiceover, goodRaw.voiceover);
    assert.equal(fs.readFileSync(out.mdFile, 'utf8'), goodRaw.voiceover + '\n');
  } finally {
    fs.rmSync(dir, {recursive: true, force: true});
  }
});

const mkBeat = (o) => ({
  id: o.id,
  scene: o.scene || 'HeroText',
  text: o.text || '',
  start: o.start,
  end: o.end,
  dur: o.dur ?? o.end - o.start,
  voStart: o.voStart ?? o.start,
  voEnd: o.voEnd ?? o.end,
  visual: o.visual || {component: 'HeroText', props: {}},
});

test('rhythmCheck：语速过慢/过快提醒，>9 字/秒阻断', () => {
  const items = [];
  const add = (l, m) => items.push({l, m});
  const data = {
    beats: [
      mkBeat({id: 'slow', start: 0, end: 4, voStart: 0, voEnd: 4, text: '短'}),
      mkBeat({id: 'fast', start: 4, end: 8, voStart: 4, voEnd: 8, text: '一'.repeat(28)}), // 7/s
      mkBeat({id: 'boom', start: 8, end: 12, voStart: 8, voEnd: 12, text: '一'.repeat(40)}), // 10/s
    ],
  };
  const r = rhythmCheck({}, data, add);
  assert.equal(r.slow, 1);
  assert.equal(r.fast, 1);
  assert.ok(items.some((i) => i.l === 'warn' && i.m.includes('语速偏慢')));
  assert.ok(items.some((i) => i.l === 'warn' && i.m.includes('语速偏快')));
  assert.ok(items.some((i) => i.l === 'block' && i.m.includes('语速过快') && i.m.includes('boom')));
});

test('rhythmCheck：画面停留 >5.5s 提醒；media.broll 内切 shot 算画面变化', () => {
  const items = [];
  const add = (l, m) => items.push({l, m});
  const text = '一二三四五六七八九十'.repeat(3); // 30 字 / 8s = 3.75 字/秒，不触发语速
  const plain = {beats: [mkBeat({id: 'long', start: 0, end: 8, text})]};
  const r1 = rhythmCheck({}, plain, add);
  assert.equal(r1.holds, 1);
  assert.ok(items.some((i) => i.l === 'warn' && i.m.includes('画面停留过久') && i.m.includes('8.0s')));
  // 3 个镜头均分 8s → 每段 2.67s，无停留提醒
  const items2 = [];
  const broll = {
    beats: [
      mkBeat({
        id: 'broll',
        start: 0,
        end: 8,
        text,
        visual: {
          component: 'media.broll',
          props: {
            shots: [
              {src: 'a.mp4', duration: 2.5},
              {src: 'b.mp4', duration: 2.5},
              {src: 'c.mp4', duration: 2.5},
            ],
          },
        },
      }),
    ],
  };
  const r2 = rhythmCheck({}, broll, (l, m) => items2.push({l, m}));
  assert.equal(r2.holds, 0);
  assert.ok(!items2.some((i) => i.m.includes('画面停留过久')));
  // 两个镜头 1:9 权重 → 第二段 7.2s 触发
  const items3 = [];
  const lopsided = {
    beats: [
      mkBeat({
        id: 'broll2',
        start: 0,
        end: 8,
        text,
        visual: {component: 'media.broll', props: {shots: [{src: 'a.mp4', duration: 1}, {src: 'b.mp4', duration: 9}]}},
      }),
    ],
  };
  const r3 = rhythmCheck({}, lopsided, (l, m) => items3.push({l, m}));
  assert.equal(r3.holds, 1);
  assert.ok(items3.some((i) => i.m.includes('broll2#shot2') && i.m.includes('7.2s')));
});
