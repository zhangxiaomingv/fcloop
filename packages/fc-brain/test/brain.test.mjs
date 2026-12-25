import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import {spawnSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';
import {briefToSpec, intentFromBrief, promptTemplate, ORIENTATIONS} from '../src/index.mjs';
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
  hook: {text: '三分钟做完一件事，你信吗？', sub: '看完就会', subKw: '看完'},
  points: [{t: '先列清单', d: '一张纸写完', kw: '清单'}, '再动手'],
  quote: {lines: ['慢就是快', '少即是多'], by: '老话'},
  cta: {title: '关注我，下期见', button: '关注 FC引擎'},
};

const briefH = {
  title: '一句需求如何变成成片',
  orientation: 'horizontal',
  audience: '老板', goal: '演示',
  hook: {text: '一句需求，直接出片', title: '一句需求直接出片'},
  points: [{t: '写 spec', d: '声明式'}, {t: '跑流水线', d: '一条命令'}],
  quote: {lines: ['自动化不是魔法', '是把重复的事标准化'], by: 'FC'},
  chart: {title: '耗时对比', source: '实测', bars: [{label: '手工', value: 120}, {label: 'FC', value: 8}]},
  cta: {title: '关注 FC引擎', button: '立即关注', pill: '关注'},
};

test('竖屏 brief → 合法 spec v2（钩子/清单/金句/Cta，meta.intent）', () => {
  const spec = briefToSpec(briefV);
  assert.equal(spec.specVersion, SPEC_VERSION);
  assert.equal(spec.timing.width, 1080);
  assert.equal(spec.timing.height, 1920);
  assert.equal(spec.meta.theme, 'dark');
  assert.equal(spec.meta.voice, 'zh-CN-YunxiNeural');
  assert.equal(spec.meta.rate, '+10%');
  assert.equal(spec.meta.tag, '实测');
  assert.deepEqual(spec.meta.intent, {audience: '中小商家', style: '口播观点', goal: '涨粉'});
  assert.deepEqual(spec.beats.map((b) => b.scene), ['HookText', 'Checklist', 'Quote', 'Cta']);
  assert.ok(spec.beats.every((b) => b.autoPlanned === undefined));
  assert.deepEqual(spec.beats[1].props.items.map((i) => i.t), ['先列清单', '再动手']);
  assert.ok(spec.meta.cover && spec.meta.cover.title === briefV.title);
  assert.deepEqual(validateSpec(materializeSpec(spec)), []);
});

test('横屏 brief → 合法 spec v2（HTitle/HPoints/HQuote/HChart/HCta）', () => {
  const spec = briefToSpec(briefH);
  assert.equal(spec.specVersion, SPEC_VERSION);
  assert.equal(spec.timing.width, 1920);
  assert.equal(spec.timing.height, 1080);
  assert.equal(spec.meta.theme, 'gold');
  assert.equal(spec.meta.intent.audience, '老板');
  assert.equal(spec.meta.intent.style, ORIENTATIONS.horizontal.defaultStyle);
  assert.deepEqual(spec.beats.map((b) => b.scene), ['HTitle', 'HPoints', 'HQuote', 'HChart', 'HCta']);
  assert.equal(spec.beats[3].props.bars.length, 2);
  assert.equal(spec.beats[3].props.bars[1].value, 8);
  assert.ok(spec.meta.deliver.file.includes('横屏'));
  assert.deepEqual(validateSpec(materializeSpec(spec)), []);
});

test('orientation 可由参数覆盖 brief；theme/slug 可指定', () => {
  const spec = briefToSpec({...briefV, orientation: 'vertical'}, {orientation: 'horizontal'});
  assert.equal(spec.timing.width, 1920);
  assert.ok(spec.beats[0].scene === 'HTitle');
  const s2 = briefToSpec({title: 'Paper Talk', theme: 'paper', slug: 'My Demo 01'});
  assert.equal(s2.meta.theme, 'paper');
  assert.equal(s2.meta.slug, 'my-demo-01');
  assert.deepEqual(validateSpec(materializeSpec(s2)), []);
});

test('仅 title 也能生成最小合法 spec（只有 hook beat）', () => {
  for (const orientation of ['vertical', 'horizontal']) {
    const spec = briefToSpec({title: '最小输入', orientation});
    assert.equal(spec.beats.length, 1);
    assert.deepEqual(validateSpec(materializeSpec(spec)), []);
    assert.ok(spec.meta.intent.audience && spec.meta.intent.style && spec.meta.intent.goal);
  }
});

test('brief.beats 显式数组原样透传（含 transition/voice/rate）并校验', () => {
  const spec = briefToSpec({
    title: '显式',
    beats: [
      {id: 'a', scene: 'HookText', text: '开场', props: {titleLines: [{text: '开场'}]}, transition: 'fade', voice: 'v1'},
      {id: 'b', scene: 'Cta', text: '关注', props: {title: '关注', button: '关注'}, rate: '+5%'},
    ],
  });
  assert.deepEqual(spec.beats.map((b) => b.scene), ['HookText', 'Cta']);
  assert.equal(spec.beats[0].voice, 'v1');
  assert.equal(spec.beats[1].rate, '+5%');
  assert.deepEqual(validateSpec(materializeSpec(spec)), []);
});

test('非法 brief 抛明确错误', () => {
  assert.throws(() => briefToSpec(null), /brief 必须是 JSON 对象/);
  assert.throws(() => briefToSpec([]), /brief 必须是 JSON 对象/);
  assert.throws(() => briefToSpec({}), /缺少 title/);
  assert.throws(() => briefToSpec({title: 'x', orientation: 'square'}), /未知 orientation/);
  assert.throws(() => briefToSpec({title: 'x', beats: [{id: 'a', scene: 'NoSuch', text: 'hi'}]}), /校验失败/);
});

test('intentFromBrief / promptTemplate', () => {
  assert.deepEqual(intentFromBrief({intent: {audience: 'A', style: 'S', goal: 'G'}}, 'vertical'), {audience: 'A', style: 'S', goal: 'G'});
  assert.equal(intentFromBrief({target: '商家'}, 'vertical').audience, '商家');
  assert.equal(intentFromBrief({}, 'horizontal').style, '专业演示');
  const p = promptTemplate();
  assert.ok(p.includes('"title"') && p.includes('orientation') && p.includes('fc-brain'));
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
