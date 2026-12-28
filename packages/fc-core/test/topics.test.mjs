import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import {
  topicsFile,
  loadTopics,
  addTopic,
  getTopic,
  listTopics,
  parseCsv,
  importTopics,
  pickTopic,
  useTopic,
  topicToBrief,
  briefProject,
  briefFromTopic,
  briefHelp,
} from '../src/api.mjs';

function withTmp(fn) {
  const base = fs.mkdtempSync(path.join(os.tmpdir(), 'fc-topics-'));
  const prev = process.env.FC_TOPICS;
  process.env.FC_TOPICS = path.join(base, 'state', 'topics.json');
  try {
    return fn(base);
  } finally {
    if (prev === undefined) delete process.env.FC_TOPICS;
    else process.env.FC_TOPICS = prev;
    fs.rmSync(base, {recursive: true, force: true});
  }
}

const briefV = {
  title: '一页纸清单法',
  structure: 'pitfall',
  hook: {text: '每天都很忙，事情却没做完？'},
  points: [{title: '写在纸上', desc: '把待办全倒出来'}, {title: '挑出三件', desc: '只留三件最重要的'}],
  quote: '忙不是本事，做完才是',
  evidence: [{text: '一张纸写完清单，实测 3 分钟', source: '个人实测 2026-12'}],
  saveReason: '照着清单做，三分钟搞定',
  searchKeyword: '三分钟做完一件事',
};

test('topic 存储位置可用 FC_TOPICS 覆盖', () => {
  withTmp(() => {
    assert.ok(topicsFile().endsWith(path.join('state', 'topics.json')));
    assert.deepEqual(loadTopics().topics, []);
  });
});

test('add/list/pick/use/topicToBrief 全链路', () => {
  withTmp(() => {
    const a = addTopic({title: '一页纸清单法', structure: '避坑清单', heat: 80, searchKeyword: '清单', saveReason: '照着做', evidence: '实测 3 分钟｜个人实测'});
    assert.equal(a.topic.structure, 'pitfall');
    assert.equal(a.topic.evidence[0].source, '个人实测');
    const b = addTopic({title: '热点：AI 出片', structure: 'data', heat: 60, hotWord: 'AI 出片', tags: 'AI,出片'});
    assert.deepEqual(b.topic.tags, ['AI', '出片']);
    const list = listTopics();
    assert.equal(list.length, 2);
    assert.ok(list[0].score >= list[1].score);
    const picked = pickTopic();
    assert.equal(picked.id, a.topic.id);
    assert.ok(picked.reason);
    const brief = topicToBrief(picked);
    assert.equal(brief.title, '一页纸清单法');
    assert.equal(brief.searchKeyword, '清单');
    assert.equal(brief.evidence[0].text, '实测 3 分钟');
    const used = useTopic(picked.id, {project: '/tmp/x', slug: 'x'});
    assert.equal(used.status, 'used');
    assert.equal(used.useCount, 1);
    const again = pickTopic();
    assert.equal(again.id, b.topic.id);
    assert.equal(pickTopic().id, b.topic.id);
    assert.equal(pickTopic({includeUsed: true}).id, b.topic.id);
    assert.equal(pickTopic({structure: 'sop'}), null);
    assert.equal(getTopic(a.topic.id).title, '一页纸清单法');
  });
});

test('导入 CSV/JSON：中文表头、非法行不中断', () => {
  withTmp(() => {
    const csv = '标题,结构,热度,搜索词,收藏理由,证据\n"一条,带逗号",SOP,70,清单,照做,实测｜测试\n坏行,不存在的结构,1,,,\n';
    const rows = parseCsv(csv);
    assert.equal(rows.length, 2);
    assert.equal(rows[0].title, '一条,带逗号');
    const res = importTopics(csv, {format: 'csv'});
    assert.equal(res.total, 2);
    assert.equal(res.added, 1);
    assert.equal(res.errors.length, 1);
    assert.equal(res.errors[0].index, 1);
    const addRes = importTopics([{id: 'custom', title: 'JSON 选题', structure: '反常识', heat: 50}], {format: 'json'});
    assert.equal(addRes.added, 1);
    assert.equal(loadTopics().topics.length, 2);
    const up = importTopics([{id: 'custom', title: 'JSON 选题改', structure: '反常识', heat: 90}], {format: 'json'});
    assert.equal(up.updated, 1);
    assert.equal(getTopic('custom').heat, 90);
  });
});

test('briefProject：dry 不落盘；新目录自动建工程；已有 spec 备份后覆盖', async () => {
  const base = fs.mkdtempSync(path.join(os.tmpdir(), 'fc-brief-'));
  const prev = process.env.FC_TOPICS;
  process.env.FC_TOPICS = path.join(base, 'topics.json');
  try {
    const dry = await briefProject(path.join(base, 'dry-proj'), briefV, {orientation: 'vertical', dry: true});
    assert.equal(dry.ok, true);
    assert.equal(dry.spec.beats.at(-1).scene, 'Quote');
    assert.ok(!dry.spec.beats.some((b) => b.scene === 'SaveCard'));
    assert.ok(!fs.existsSync(path.join(base, 'dry-proj')));

    const dir = path.join(base, 'proj');
    const res = await briefProject(dir, briefV, {orientation: 'vertical', template: undefined});
    assert.equal(res.created, true);
    assert.equal(res.structure, 'pitfall');
    assert.equal(res.keyword, '三分钟做完一件事');
    assert.ok(fs.existsSync(path.join(dir, 'scripts', 'spec.json')));
    assert.ok(fs.existsSync(path.join(dir, 'fc.config.json')));
    const cfg = JSON.parse(fs.readFileSync(path.join(dir, 'fc.config.json'), 'utf8'));
    assert.equal(cfg.structure, 'pitfall');
    const spec1 = JSON.parse(fs.readFileSync(path.join(dir, 'scripts', 'spec.json'), 'utf8'));
    assert.equal(spec1.meta.search.keyword, '三分钟做完一件事');
    assert.equal(spec1.meta.save.reason, '照着清单做，三分钟搞定');
    assert.equal(spec1.beats.at(-1).scene, 'Quote');

    // 覆盖：旧 spec 备份为 spec.bak.json
    const res2 = await briefProject(dir, {...briefV, title: '第二版标题', structure: 'sop'}, {orientation: 'vertical'});
    assert.equal(res2.created, false);
    assert.ok(res2.backup && fs.existsSync(res2.backup));
    const bak = JSON.parse(fs.readFileSync(res2.backup, 'utf8'));
    assert.equal(bak.meta.title, spec1.meta.title);

    // 非法 brief 不落盘（保留旧 spec）
    const before = fs.readFileSync(path.join(dir, 'scripts', 'spec.json'), 'utf8');
    await assert.rejects(() => briefProject(dir, {...briefV, evidence: undefined}), /evidence/);
    assert.equal(fs.readFileSync(path.join(dir, 'scripts', 'spec.json'), 'utf8'), before);

    // 非空且不是工程目录报错
    const junk = path.join(base, 'junk');
    fs.mkdirSync(junk);
    fs.writeFileSync(path.join(junk, 'x.txt'), 'x');
    await assert.rejects(() => briefProject(junk, briefV), /非空/);
  } finally {
    if (prev === undefined) delete process.env.FC_TOPICS;
    else process.env.FC_TOPICS = prev;
    fs.rmSync(base, {recursive: true, force: true});
  }
});

test('briefFromTopic：选题 → 工程并标记 used；dry 不标记', async () => {
  const base = fs.mkdtempSync(path.join(os.tmpdir(), 'fc-brieftopic-'));
  const prev = process.env.FC_TOPICS;
  process.env.FC_TOPICS = path.join(base, 'topics.json');
  try {
    const t = addTopic({...briefV, title: '一页纸清单法', structure: 'pitfall', heat: 50}).topic;
    const dry = await briefFromTopic(path.join(base, 'dry'), t.id, {dry: true, orientation: 'vertical'});
    assert.equal(dry.spec.meta.structure, 'pitfall');
    assert.equal(getTopic(t.id).status, 'new');
    const dir = path.join(base, 'proj');
    const res = await briefFromTopic(dir, t.id, {orientation: 'vertical', overrides: {title: '覆盖标题'}});
    assert.equal(res.title, '三分钟做完一件事｜覆盖标题');
    assert.equal(res.topic.status, 'used');
    assert.equal(getTopic(t.id).useCount, 1);
    const t2 = addTopic({...briefV, title: '横屏选题', structure: 'case', heat: 10, orientation: 'horizontal'}).topic;
    const resH = await briefFromTopic(path.join(base, 'projH'), t2.id);
    assert.equal(resH.beats.at(-1), 'HQuote');
    assert.ok(!resH.beats.includes('HSaveCard'));
  } finally {
    if (prev === undefined) delete process.env.FC_TOPICS;
    else process.env.FC_TOPICS = prev;
    fs.rmSync(base, {recursive: true, force: true});
  }
});

test('briefHelp 暴露结构列表与 prompt', () => {
  const h = briefHelp();
  assert.ok(h.structures.length >= 7);
  assert.match(h.prompt, /evidence/);
  assert.match(h.prompt, /SaveCard/);
});
