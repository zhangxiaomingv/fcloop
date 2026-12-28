import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import {
  V3_VERSION, V4_VERSION, SUPPORTED_SPEC_VERSIONS, SPEC_SCHEMA_V4,
  isV4Spec, compileV4, validateSpec, loadSpec,
} from '../src/index.mjs';
import {migrateSpecData} from '../src/migrate.mjs';
import {specValidate, specMigrate, specSchema} from '../src/commands.mjs';

const V3_SPEC = {
  specVersion: 3,
  meta: {
    title: 'AI 出片第一步',
    slug: 'v4-test',
    deliverName: 'fcloop_AI 出片第一步',
    theme: 'dark',
    orientation: 'vertical',
    structure: 'sop',
    voice: 'zh-CN-YunjianNeural',
    rate: '+12%',
    search: {keyword: 'AI 出片'},
    save: {reason: '三步流程照着做'},
  },
  timing: {fps: 30, width: 1080, height: 1920, lead: 0.3, gap: 0.12, tail: 1.2, maxUnits: 11},
  captions: {emphasis: ['AI 出片'], maxChars: 13, maxLines: 2},
  audio: {bgm: {file: 'audio/bgm/calm.m4a', speak: 0.14, idle: 0.26}},
  assets: {images: {}},
  quality_control: {profile: 'seo'},
  beats: [
    {id: 'hook', text: 'AI 出片第一步先拆口播', visual: {component: 'text.headline', props: {text: 'AI 出片第一步', highlight: 'AI 出片'}, layout: {preset: 'center'}, motion: {in: 'fade-up'}}, transition: 'fade'},
    {id: 'stat', text: '十分钟完成一条视频', visual: {component: 'card.stat', props: {value: 10, unit: '分钟', label: '制作周期'}, layout: {preset: 'center'}, motion: {in: 'zoom-in'}, notes: '数字镜头'}, assets: [{id: 'a1', kind: 'image', role: 'illustration', path: 'assets/a1.png'}]},
    {id: 'cta', text: '全程由 AI 生成，先收藏，关注我', visual: {component: 'card.cta', props: {headline: '先收藏', reason: '三步流程照着做', keyword: 'AI 出片', button: '关注', action: '想学 AI 出片，关注我'}, layout: {preset: 'center'}, motion: {in: 'fade-up'}}},
  ],
  pipeline: {engine: 'v3'},
};

function tmpProject(specRaw) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'fc-spec-v4-'));
  fs.mkdirSync(path.join(dir, 'scripts'), {recursive: true});
  fs.writeFileSync(path.join(dir, 'scripts', 'spec.json'), JSON.stringify(specRaw, null, 2));
  return dir;
}

function v4Minimal(over = {}) {
  const {report, spec} = migrateSpecData(V3_SPEC, {to: 4});
  assert.deepEqual(report.errors || [], []);
  return {...spec, ...over};
}

test('spec v4：schema/版本元数据导出完整', () => {
  assert.equal(V4_VERSION, 4);
  assert.ok(SUPPORTED_SPEC_VERSIONS.includes(4));
  assert.ok(SPEC_SCHEMA_V4 && SPEC_SCHEMA_V4.properties.scenes);
  assert.equal(specSchema('v4').ok, true);
  assert.equal(specSchema('v3').ok, true);
});

test('v4 迁移：v3→v4 结构完整，compileV4 往返 beats 逐字段一致（无损）', () => {
  const before = JSON.stringify(V3_SPEC);
  const {spec, report} = migrateSpecData(V3_SPEC, {to: 4});
  assert.equal(JSON.stringify(V3_SPEC), before, '迁移不修改入参');
  assert.equal(report.fromVersion, 3);
  assert.equal(report.toVersion, 4);
  assert.equal(spec.specVersion, 4);
  assert.ok(!('beats' in spec));
  assert.deepEqual(spec.scenes, V3_SPEC.beats);
  assert.equal(spec.meta.title, 'AI 出片第一步');
  assert.deepEqual(spec.quality_control, {profile: 'seo'});
  assert.equal(spec.creative_direction.title, 'AI 出片第一步');
  assert.equal(spec.creative_direction.theme, 'dark');
  assert.equal(spec.creative_direction.structure, 'sop');
  assert.equal(spec.creative_direction.searchKeyword, 'AI 出片');
  assert.equal(spec.creative_direction.saveReason, '三步流程照着做');
  assert.equal(spec.narrative.structure, 'sop');
  assert.equal(spec.narrative.hook, V3_SPEC.beats[0].text);
  assert.deepEqual(spec.narrative.acts[0].sceneIds, ['hook', 'stat', 'cta']);
  assert.equal(spec.visual_language.theme, 'dark');
  assert.deepEqual(validateSpec(spec), []);

  // 往返：compileV4(spec).beats 与源 v3 beats 逐字段一致
  const compiled = compileV4(spec);
  assert.deepEqual(compiled.beats, V3_SPEC.beats);
  assert.equal(compiled.specVersion, V3_VERSION);
  assert.equal(compiled.pipeline.compiledFrom, 4);
  assert.equal(compiled.scenes, undefined);
  assert.equal(compiled.creative_direction, undefined);
  assert.equal(compiled.meta.title, 'AI 出片第一步');
  assert.deepEqual(validateSpec(compiled), []);

  // 幂等：v4 再迁到 v4 无变更
  const again = migrateSpecData(spec, {to: 4});
  assert.deepEqual(again.report.changes, []);
  assert.deepEqual(again.spec, spec);
  // 不支持降级/未知目标
  assert.throws(() => migrateSpecData(spec, {to: 3}), /不支持降级/);
  assert.throws(() => migrateSpecData(spec, {to: 5}), /只支持迁移到/);
});

test('v4 迁移：v2 → v4 自动经 v2→v3 转换（legacy 场景组件 + props 保留）', () => {
  const v2 = JSON.parse(fs.readFileSync(new URL('../fixtures/spec.v2.vertical.json', import.meta.url), 'utf8'));
  const {spec, report} = migrateSpecData(v2, {to: 4});
  assert.equal(report.toVersion, 4);
  assert.equal(spec.specVersion, 4);
  assert.equal(spec.scenes.length, v2.beats.length);
  for (const [i, sc] of spec.scenes.entries()) {
    assert.equal(sc.visual.component, `legacy.${v2.beats[i].scene}`);
    assert.deepEqual(sc.visual.props, v2.beats[i].props || {});
    assert.equal(sc.props, undefined);
  }
  assert.deepEqual(validateSpec(spec), []);
  const compiled = compileV4(spec);
  assert.equal(compiled.beats.length, v2.beats.length);
  assert.deepEqual(validateSpec(compiled), []);
  // 同样支持显式迁移到 v3
  const r3 = migrateSpecData(v2, {to: 3});
  assert.equal(r3.spec.specVersion, 3);
  assert.equal(r3.spec.beats[0].visual.component, `legacy.${v2.beats[0].scene}`);
  assert.deepEqual(validateSpec(r3.spec), []);
});

test('spec v4 校验：合法 v4 通过；空 scenes / 坏组件 / 坏主题 / 坏结构有明确错误', () => {
  const v4 = v4Minimal();
  assert.deepEqual(validateSpec(v4), []);
  assert.equal(isV4Spec(v4), true);

  const empty = validateSpec({...v4, scenes: []});
  assert.ok(empty.some((e) => /scenes 为空/.test(e)), empty.join('\n'));

  const badComp = validateSpec({...v4, scenes: [{id: 'x', text: 'x', visual: {component: 'nope.comp', props: {}}}]});
  assert.ok(badComp.some((e) => /scenes\[0\]\(x\) 未知组件 "nope\.comp"/.test(e)), badComp.join('\n'));

  const badTheme = validateSpec({...v4, meta: {...v4.meta, theme: undefined}, visual_language: {theme: 'not-a-theme'}});
  assert.ok(badTheme.some((e) => /未知主题|visual_language\.theme/.test(e)), badTheme.join('\n'));

  const badStruct = validateSpec({...v4, meta: {...v4.meta, structure: undefined}, narrative: {...v4.narrative, structure: 'weird'}});
  assert.ok(badStruct.some((e) => /未知结构 "weird"/.test(e)), badStruct.join('\n'));

  const badSceneSchema = validateSpec({...v4, scenes: [v4.scenes[0], {id: 'noText', visual: {component: 'text.headline', props: {text: 'x'}}}]});
  assert.ok(badSceneSchema.some((e) => /scenes\[1\].*text/.test(e)), badSceneSchema.join('\n'));
});

test('v4 loadSpec：项目 scripts/spec.json 为 v4 时编译为 v3 beats 供下游消费', () => {
  const dir = tmpProject(v4Minimal());
  try {
    const spec = loadSpec(dir, {quiet: true});
    assert.equal(spec.specVersion, 3);
    assert.deepEqual(spec.beats.map((b) => b.visual.component), ['text.headline', 'card.stat', 'card.cta']);
    assert.equal(spec.meta.theme, 'dark');
    assert.deepEqual(spec.quality_control, {profile: 'seo'});
    assert.equal(spec.pipeline.compiledFrom, 4);
    const v = specValidate(dir);
    assert.equal(v.ok, true, v.errors.join('\n'));
    assert.equal(v.version, 4);
    assert.equal(v.beats, 3);
  } finally {
    fs.rmSync(dir, {recursive: true, force: true});
  }
  // 坏 v4 项目 loadSpec 抛明确错误
  const badDir = tmpProject({...v4Minimal(), scenes: [{id: 's1', text: 'x', visual: {component: 'nope.comp'}}]});
  try {
    assert.throws(() => loadSpec(badDir, {quiet: true}), /校验失败[\s\S]*未知组件/);
  } finally {
    fs.rmSync(badDir, {recursive: true, force: true});
  }
});

test('v4 CLI 命令层：spec migrate --to=4 报告/写盘，specValidate 通过', () => {
  const dir = tmpProject(V3_SPEC);
  try {
    const dry = specMigrate(dir, {to: 4});
    assert.equal(dry.ok, true, (dry.errors || []).join('\n'));
    assert.equal(dry.written, false);
    assert.equal(dry.report.toVersion, 4);
    assert.equal(JSON.parse(fs.readFileSync(path.join(dir, 'scripts', 'spec.json'), 'utf8')).specVersion, 3);
    const w = specMigrate(dir, {to: 'v4', write: true});
    assert.equal(w.ok, true, (w.errors || []).join('\n'));
    assert.equal(w.written, true);
    const written = JSON.parse(fs.readFileSync(path.join(dir, 'scripts', 'spec.json'), 'utf8'));
    assert.equal(written.specVersion, 4);
    assert.equal(written.scenes.length, 3);
    const again = specMigrate(dir, {to: 4});
    assert.deepEqual(again.report.changes, []);
    const v = specValidate(dir);
    assert.equal(v.ok, true, v.errors.join('\n'));
  } finally {
    fs.rmSync(dir, {recursive: true, force: true});
  }
});
