import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import {fileURLToPath} from 'node:url';
import {
  SPEC_VERSION, ARTIFACT_VERSION, SCENE_NAMES, VERTICAL_SCENES, HORIZONTAL_SCENES, THEME_NAMES, TRANSITION_NAMES,
  DEFAULT_TRANSITIONS, SPEC_SCHEMA_V2, SPEC_SCHEMA_V1, ARTIFACT_SCHEMA_V1, SCENE_BY_NAME,
  defaultSpec, mergeDeep, materializeSpec, stripInternal, validateSpec, validateSchema, assertSchema,
  validateArtifact, assertArtifact, beatsFromVoSpec, loadSpec,
} from '../src/index.mjs';
import {specValidate, specMigrate, specSchema} from '../src/commands.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const FIX = path.join(HERE, '..', 'fixtures');
const read = (f) => JSON.parse(fs.readFileSync(path.join(FIX, f), 'utf8'));

function tmpProject(specRaw, cfg = {}) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'fc-spec-'));
  fs.mkdirSync(path.join(dir, 'scripts'), {recursive: true});
  fs.writeFileSync(path.join(dir, 'scripts', 'spec.json'), JSON.stringify(specRaw, null, 2));
  fs.writeFileSync(path.join(dir, 'fc.config.json'), JSON.stringify(cfg));
  return dir;
}

test('元数据与场景表一致', () => {
  assert.equal(SPEC_VERSION, 2);
  assert.equal(ARTIFACT_VERSION, 1);
  assert.equal(SCENE_NAMES.length, 27);
  assert.equal(VERTICAL_SCENES.length + HORIZONTAL_SCENES.length, SCENE_NAMES.length);
  assert.deepEqual(THEME_NAMES, ['dark', 'paper', 'violet', 'gold', 'fcloop']);
  assert.ok(TRANSITION_NAMES.includes('fade'));
  assert.ok(Array.isArray(DEFAULT_TRANSITIONS) && DEFAULT_TRANSITIONS.includes('fade'));
  for (const n of SCENE_NAMES) assert.ok(SCENE_BY_NAME[n], `缺场景 ${n}`);
  assert.ok(SPEC_SCHEMA_V2 && SPEC_SCHEMA_V1 && ARTIFACT_SCHEMA_V1);
});

test('自定义 schema 校验器：type/required/enum/const/区间/items', () => {
  const schema = {
    type: 'object',
    required: ['a', 'b'],
    additionalProperties: false,
    properties: {
      a: {type: 'integer', minimum: 1, maximum: 3},
      b: {type: 'string', enum: ['x', 'y']},
      c: {type: 'array', items: {type: 'object', required: ['k'], properties: {k: {const: 7}}}},
      d: {anyOf: [{type: 'string'}, {type: 'number'}]},
    },
  };
  assert.deepEqual(validateSchema(schema, {a: 2, b: 'x', c: [{k: 7}], d: 1}), []);
  const errs = validateSchema(schema, {a: 1.5, b: 'z', c: [{k: 8}], d: true, extra: 1});
  assert.ok(errs.some((e) => e.includes('a')));
  assert.ok(errs.some((e) => e.includes('b')));
  assert.ok(errs.some((e) => e.includes('c[0].k')));
  assert.ok(errs.some((e) => e.includes('d')));
  assert.ok(validateSchema(schema, {a: 4, b: 'x', extra: 1}).some((e) => e.includes('extra')));
  assert.throws(() => assertSchema(schema, {a: 0, b: 'x'}, '测试'), /测试/);
});

test('fixture v2（竖屏）通过 loadSpec / validateSpec', () => {
  assert.deepEqual(validateSpec(materializeSpec(read('spec.v2.vertical.json'))), []);
  const dir = tmpProject(read('spec.v2.vertical.json'));
  try {
    const spec = loadSpec(dir, {quiet: true});
    assert.equal(spec.specVersion, 2);
    assert.equal(spec.timing.width, 1080);
    assert.equal(spec.timing.height, 1920);
    assert.ok(spec.beats.length >= 3);
  } finally {
    fs.rmSync(dir, {recursive: true, force: true});
  }
});

test('fixture v2（横屏）通过 loadSpec / validateSpec', () => {
  assert.deepEqual(validateSpec(materializeSpec(read('spec.v2.horizontal.json'))), []);
  const dir = tmpProject(read('spec.v2.horizontal.json'));
  try {
    const spec = loadSpec(dir, {quiet: true});
    assert.equal(spec.timing.width, 1920);
    assert.equal(spec.timing.height, 1080);
    assert.ok(spec.beats.some((b) => HORIZONTAL_SCENES.includes(b.scene)));
  } finally {
    fs.rmSync(dir, {recursive: true, force: true});
  }
});

test('migrate: v1 legacy → v2 且可写回校验', () => {
  const raw = read('spec.v1.legacy.json');
  assert.ok(!Array.isArray(raw));
  const dir = tmpProject(raw);
  try {
    const dry = specMigrate(dir, {write: false});
    assert.equal(dry.ok, true);
    assert.equal(dry.written, false);
    assert.equal(dry.report.fromVersion, 1);
    assert.equal(dry.report.toVersion, 2);
    assert.equal(dry.spec.specVersion, 2);
    assert.equal(JSON.parse(fs.readFileSync(path.join(dir, 'scripts', 'spec.json'), 'utf8')).specVersion, undefined, 'dry 不应写入');
    const w = specMigrate(dir, {write: true});
    assert.equal(w.ok, true);
    assert.equal(w.written, true);
    const v = specValidate(dir);
    assert.equal(v.ok, true, v.errors.join('; '));
    assert.equal(v.version, 2);
    assert.deepEqual(validateSpec(materializeSpec(JSON.parse(fs.readFileSync(path.join(dir, 'scripts', 'spec.json'), 'utf8')))), []);
    const again = specMigrate(dir, {write: false});
    assert.equal(again.ok, true);
    assert.equal(again.report.fromVersion, 2);
  } finally {
    fs.rmSync(dir, {recursive: true, force: true});
  }
});

test('migrate: vo_spec v1 数组 → beats（保留 voice/rate）', () => {
  const vo = read('vo_spec.v1.json');
  assert.ok(Array.isArray(vo));
  const dir = tmpProject(vo);
  try {
    const pre = specValidate(dir);
    assert.equal(pre.ok, false);
    assert.equal(pre.migrate, true);
    const w = specMigrate(dir, {write: true});
    assert.equal(w.ok, true, (w.errors || []).join('; '));
    assert.equal(w.spec.beats.length, vo.length);
    assert.deepEqual(w.spec.beats.map((b) => b.text), vo.map((x) => x.text));
    for (let i = 0; i < vo.length; i++) {
      if (vo[i].voice) assert.equal(w.spec.beats[i].voice, vo[i].voice);
      if (vo[i].rate) assert.equal(w.spec.beats[i].rate, vo[i].rate);
    }
    assert.equal(specValidate(dir).ok, true);
  } finally {
    fs.rmSync(dir, {recursive: true, force: true});
  }
});

test('specValidate: 缺版本/坏场景/坏转场/坏主题都有明确错误', () => {
  const good = read('spec.v2.vertical.json');
  const base = materializeSpec(structuredClone(good));
  const bad1 = structuredClone(base);
  bad1.beats[0].scene = 'NoSuchScene';
  assert.ok(validateSpec(bad1).some((e) => e.includes('未知场景')));
  const bad2 = structuredClone(base);
  bad2.beats[0].transition = 'wobble';
  assert.ok(validateSpec(bad2).some((e) => e.includes('未知转场')));
  const bad3 = structuredClone(base);
  bad3.meta.theme = 'neon';
  assert.ok(validateSpec(bad3).some((e) => e.includes('主题')));
  const bad4 = structuredClone(base);
  bad4.beats[1].id = bad4.beats[0].id;
  assert.ok(validateSpec(bad4).some((e) => e.includes('id 重复')));
  const bad5 = structuredClone(base);
  bad5.beats[0].text = '   ';
  assert.ok(validateSpec(bad5).some((e) => e.includes('text 为空')));
  // 缺 specVersion
  const dir = tmpProject({meta: good.meta, beats: good.beats});
  try {
    const r = specValidate(dir);
    assert.equal(r.ok, false);
    assert.equal(r.migrate, true);
  } finally {
    fs.rmSync(dir, {recursive: true, force: true});
  }
});

test('auto plan: scene=auto 按规则推断，stripInternal 去内部字段', () => {
  const raw = {
    specVersion: 2,
    meta: {title: 't', slug: 't', theme: 'dark'},
    beats: [
      {id: 'a', scene: 'auto', text: '开场', props: {titleLines: [{text: '开场'}]}},
      {id: 'b', scene: 'auto', text: '清单', props: {items: [{t: '一'}, {t: '二'}]}},
      {id: 'c', scene: 'auto', text: '陌生', props: {}},
      {id: 'd', scene: 'auto', text: '行动', props: {button: '关注'}},
    ],
  };
  const spec = materializeSpec(raw);
  const byId = Object.fromEntries(spec.beats.map((b) => [b.id, b.scene]));
  assert.equal(byId.a, 'HookText');
  assert.equal(byId.b, 'Checklist');
  assert.equal(byId.c, 'HookText', 'fallback 场景应为 HookText');
  assert.equal(byId.d, 'Cta');
  assert.ok(spec.beats.every((b) => typeof b.scene === 'string'));
  const stripped = stripInternal(structuredClone(spec));
  assert.ok(stripped.beats.every((b) => b.autoPlanned === undefined));
});

test('artifact v1 校验：合法通过、版本/越界/beat id 错误被拒', () => {
  const art = {
    artifactVersion: 1, fps: 30, width: 1080, height: 1920, totalSec: 1.2, totalFrames: 36,
    meta: {title: 't', slug: 's', theme: 'dark'},
    timing: {fps: 30},
    beats: [{id: 'b1', n: 0, start: 0, voStart: 0.1, voEnd: 1, end: 1.2, text: 'hi', dur: 1, scene: 'HookText', props: {}, transition: 'fade', trFrames: 0}],
    captions: [{beat: 'b1', text: 'hi', start: 0.1, end: 1, chars: []}],
    sfx: [{at: 0, src: 'x.wav', vol: 0.2}],
    bgm: {src: 'bgm.m4a', vol: 0.2},
  };
  assert.deepEqual(validateArtifact(art), []);
  assert.doesNotThrow(() => assertArtifact(art));
  assert.ok(validateArtifact({...art, artifactVersion: 2}).length > 0);
  assert.ok(validateArtifact({...art, captions: [{beat: 'b1', text: 'hi', start: 2, end: 1, chars: []}]}).some((e) => e.includes('end')));
  assert.ok(validateArtifact({...art, captions: [{beat: 'nope', text: 'hi', start: 0.1, end: 0.5, chars: []}]}).some((e) => e.includes('不在 beats')));
  assert.ok(validateArtifact({...art, totalFrames: 0}).length > 0);
  assert.throws(() => assertArtifact({...art, fps: 0}), /artifact/);
  const {bgm, ...noBgm} = art;
  assert.ok(validateArtifact(noBgm).some((e) => e.includes('bgm')));
});

test('specSchema / specMigrate 不修改非法输入；specSchema 拒绝未知名字', () => {
  assert.equal(specSchema('v2').ok, true);
  assert.ok(JSON.stringify(specSchema('artifact').schema).includes('artifactVersion'));
  assert.equal(specSchema('nope').ok, false);
  const dir = tmpProject({foo: 1});
  try {
    const r = specMigrate(dir, {write: true});
    assert.equal(r.ok, false);
    assert.equal(JSON.parse(fs.readFileSync(path.join(dir, 'scripts', 'spec.json'), 'utf8')).foo, 1);
  } finally {
    fs.rmSync(dir, {recursive: true, force: true});
  }
});

test('defaultSpec 可合并且 beats 追加不丢默认', () => {
  const d = defaultSpec();
  assert.equal(d.specVersion, 2);
  const merged = mergeDeep(d, {meta: {title: 'X'}});
  assert.equal(merged.meta.title, 'X');
  assert.equal(merged.timing.fps, d.timing.fps);
  assert.ok(beatsFromVoSpec([{beat: 'b1', text: '你好', voice: 'v'}])[0].voice === 'v');
});

test('bgm: fcloop 主题按 slug/title 稳定挑曲库；mood 简写与显式 file 优先', () => {
  const base = {specVersion: 2, meta: {theme: 'fcloop', slug: 's1', title: '标题'}, beats: []};
  const a = materializeSpec(base).audio.bgm.file;
  const b = materializeSpec(base).audio.bgm.file;
  assert.equal(a, b);
  assert.match(a, /^audio\/bgm\/(calm|focus|warm|upbeat|tech)\.m4a$/);
  assert.equal(materializeSpec({...base, audio: {bgm: {mood: 'warm'}}}).audio.bgm.file, 'audio/bgm/warm.m4a');
  assert.equal(materializeSpec({...base, audio: {bgm: {file: 'audio/custom.mp3'}}}).audio.bgm.file, 'audio/custom.mp3');
  assert.equal(materializeSpec({...base, audio: {bgm: {mood: false}}}).audio.bgm.file, false);
  assert.throws(() => materializeSpec({...base, audio: {bgm: {mood: 'nope'}}}), /audio\.bgm\.mood/);
  assert.equal(materializeSpec({specVersion: 2, meta: {theme: 'dark'}, beats: []}).audio.bgm.file, 'audio/bgm.m4a');
  assert.equal(materializeSpec({...base, audio: {bgm: {mood: 'calm'}}}).audio.bgm.mood, undefined);
});
