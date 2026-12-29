import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import {execFileSync} from 'node:child_process';
import {defaultSpecV3, validateSpec, loadSpec} from '../../fc-spec/src/index.mjs';
import {resolveVisualProps, runBuild} from '../pipeline/timeline.mjs';
import {
  scanGeneratedSource,
  syncGenerated,
  probeGenerated,
  renderRegistrySource,
  degradeBeat,
  readGeneratedManifest,
  GENERATED_MANIFEST_REL,
  GENERATED_REGISTRY_REL,
  GENERATED_DIR_REL,
} from '../pipeline/generated.mjs';

const GOOD = `import React from 'react';
import {AbsoluteFill, useCurrentFrame, interpolate} from 'remotion';

export const propsSchema = {
  "type": "object",
  "required": ["label"],
  "properties": {"label": {"type": "string", "minLength": 1}},
  "additionalProperties": false
};
export const defaults = {"label": "默认标题"};

const Hand: React.FC<any> = ({label}) => {
  const frame = useCurrentFrame();
  const opacity = interpolate(frame, [0, 20], [0, 1], {extrapolateRight: 'clamp'});
  return <AbsoluteFill style={{opacity, justifyContent: 'center', alignItems: 'center'}}><div>{label}</div></AbsoluteFill>;
};
export default Hand;
`;

function tmpDir(tag = 'fc-gen-') {
  return fs.mkdtempSync(path.join(os.tmpdir(), tag));
}

function setupProject(tag = 'fc-gen-proj-') {
  const root = tmpDir(tag);
  fs.mkdirSync(path.join(root, 'scripts'), {recursive: true});
  fs.mkdirSync(path.join(root, GENERATED_DIR_REL), {recursive: true});
  fs.writeFileSync(path.join(root, 'src', 'generated', 'Hand.tsx'), GOOD);
  fs.writeFileSync(path.join(root, GENERATED_MANIFEST_REL), JSON.stringify({version: 1, components: [{id: 'gen.hand', file: 'src/generated/Hand.tsx'}]}, null, 2));
  return root;
}

test('scanGeneratedSource：合法源码通过；危险 API / 非白名单导入 / 缺导出 / 坏 propsSchema 被拒', () => {
  const ok = scanGeneratedSource(GOOD);
  assert.equal(ok.ok, true, ok.errors.join('\n'));
  assert.equal(ok.propsSchema.type, 'object');
  assert.deepEqual(ok.propsSchema.required, ['label']);
  assert.deepEqual(ok.defaults, {label: '默认标题'});

  const cases = [
    [GOOD.replace('const frame = useCurrentFrame();', "const frame = useCurrentFrame(); fetch('http://x');"), /fetch/],
    [GOOD.replace("import React from 'react';", "import React from 'react';\nimport fs from 'node:fs';"), /不允许的导入 "node:fs"/],
    [GOOD.replace("import React from 'react';", "import React from 'react';\nimport cp from 'child_process';"), /不允许的导入 "child_process"/],
    [GOOD.replace('const frame = useCurrentFrame();', "const frame = eval('1');"), /eval/],
    [GOOD.replace('const frame = useCurrentFrame();', "const frame = new Function('return 1')();"), /new Function/],
    [GOOD.replace('style={{opacity, justifyContent', 'dangerouslySetInnerHTML={{__html: label}} style={{opacity, justifyContent'), /dangerouslySetInnerHTML/],
    [GOOD.replace('const frame = useCurrentFrame();', "const frame = useCurrentFrame(); const ws = new WebSocket('ws://x');"), /WebSocket/],
    [GOOD.replace('const frame = useCurrentFrame();', "const frame = useCurrentFrame(); import('./x');"), /动态 import/],
    [GOOD.replace('const frame = useCurrentFrame();', 'const frame = useCurrentFrame(); const k = process.env.K;'), /process\.env/],
    [GOOD.replace('const frame = useCurrentFrame();', 'const frame = Math.random() * 30;'), /Math\.random/],
    [GOOD.replace('const frame = useCurrentFrame();', 'const frame = Date.now() % 30;'), /Date\.now/],
    [GOOD.replace('const frame = useCurrentFrame();', 'const frame = new Date().getSeconds();'), /new Date/],
    [GOOD.replace('export default Hand;', ''), /缺少 export default/],
    [GOOD.replace(/export const propsSchema = \{[\s\S]*?\};\n/, ''), /缺少 propsSchema/],
    [GOOD.replace(/"label": "默认标题"/, 'label: getLabel()'), /不支持的标识符 getLabel/],
  ];
  for (const [src, re] of cases) {
    const r = scanGeneratedSource(src);
    assert.equal(r.ok, false, `应被拒绝：${re}`);
    assert.ok(r.errors.some((e) => re.test(e)), r.errors.join('\n'));
  }
  assert.equal(scanGeneratedSource('').ok, false);

  // LLM 常写 JS 对象字面量（单引号 / 未加引号的键 / 尾逗号）：宽容解析为 schema 与 defaults
  const jsLit = GOOD
    .replace(
      /export const propsSchema = \{[\s\S]*?\};\n/,
      "export const propsSchema = {type: 'object', required: ['label'], properties: {label: {type: 'string', minLength: 1}}, additionalProperties: false,};\n",
    )
    .replace('export const defaults = {"label": "默认标题"};', "export const defaults = {label: '默认标题',};");
  const r2 = scanGeneratedSource(jsLit);
  assert.equal(r2.ok, true, r2.errors.join('\n'));
  assert.equal(r2.propsSchema.type, 'object');
  assert.deepEqual(r2.propsSchema.required, ['label']);
  assert.deepEqual(r2.defaults, {label: '默认标题'});
});

test('renderRegistrySource：只登记 active，import 路径相对 src/generated', () => {
  const manifest = {components: [
    {id: 'gen.a', file: 'src/generated/A.tsx', status: 'active'},
    {id: 'gen.b', file: 'src/generated/B.tsx', status: 'degraded', reason: 'x'},
  ]};
  const src = renderRegistrySource(manifest);
  assert.ok(src.includes("'gen.a'"));
  assert.ok(!src.includes("'gen.b'"));
  assert.ok(!src.includes('import '));
  assert.ok(src.includes('export default GENERATED_COMPONENTS'));
  const root = tmpDir();
  try {
    fs.mkdirSync(path.join(root, GENERATED_DIR_REL), {recursive: true});
    fs.writeFileSync(path.join(root, 'src', 'generated', 'A.tsx'), 'x');
    const src2 = renderRegistrySource(manifest, root);
    assert.ok(src2.includes("import G0 from './A';"), src2);
    assert.ok(!/gen\.b/.test(src2));
  } finally {
    fs.rmSync(root, {recursive: true, force: true});
  }
});

test('syncGenerated：无清单零影响；合法→active 写注册表；坏源码/编译失败/越界路径→degraded 剔除注册表', () => {
  const bare = tmpDir();
  try {
    const r0 = syncGenerated(bare);
    assert.equal(r0.skipped, true);
    assert.equal(fs.existsSync(path.join(bare, GENERATED_REGISTRY_REL)), false);
    assert.equal(fs.existsSync(path.join(bare, GENERATED_MANIFEST_REL)), false);
  } finally {
    fs.rmSync(bare, {recursive: true, force: true});
  }

  const root = setupProject();
  try {
    const r1 = syncGenerated(root);
    assert.equal(r1.ok, true, (r1.errors || []).join('\n'));
    assert.deepEqual(r1.active, ['gen.hand']);
    assert.equal(r1.manifest.components[0].status, 'active');
    assert.deepEqual(r1.manifest.components[0].defaults, {label: '默认标题'});
    const reg = fs.readFileSync(path.join(root, GENERATED_REGISTRY_REL), 'utf8');
    assert.ok(reg.includes("import G0 from './Hand';"), reg);
    assert.ok(reg.includes("'gen.hand': G0"));
    const r1b = syncGenerated(root);
    assert.equal(r1b.registryWritten, false);

    const root2 = setupProject();
    try {
      const r2 = syncGenerated(root2, {runCompile: () => ({ok: false, error: 'TS2322: type error'})});
      assert.ok(r2.degraded.some((d) => d.id === 'gen.hand' && /编译失败/.test(d.reason)), JSON.stringify(r2.degraded));
      assert.ok(!fs.readFileSync(path.join(root2, GENERATED_REGISTRY_REL), 'utf8').includes('Hand'));
      const r2b = syncGenerated(root2, {runCompile: () => ({ok: true})});
      assert.deepEqual(r2b.active, ['gen.hand']);
    } finally {
      fs.rmSync(root2, {recursive: true, force: true});
    }

    fs.writeFileSync(path.join(root, 'src', 'generated', 'Hand.tsx'), GOOD.replace('const frame = useCurrentFrame();', 'const frame = Math.random() * 30;'));
    const r3 = syncGenerated(root);
    assert.deepEqual(r3.active, []);
    assert.equal(r3.manifest.components[0].status, 'degraded');
    assert.match(r3.manifest.components[0].reason, /静态扫描失败.*Math\.random/);
    assert.ok(!fs.readFileSync(path.join(root, GENERATED_REGISTRY_REL), 'utf8').includes('Hand'));
  } finally {
    fs.rmSync(root, {recursive: true, force: true});
  }

  const root3 = tmpDir();
  try {
    fs.mkdirSync(path.join(root3, 'scripts'), {recursive: true});
    fs.writeFileSync(path.join(root3, GENERATED_MANIFEST_REL), JSON.stringify({version: 1, components: [
      {id: 'gen.escape', file: '../evil.tsx'},
      {id: 'gen.missing', file: 'src/generated/Nope.tsx'},
      {id: 'bad-id', file: 'src/generated/A.tsx'},
      {id: 'gen.dup', file: 'src/generated/A.tsx'},
      {id: 'gen.dup', file: 'src/generated/A.tsx'},
    ]}));
    const r = syncGenerated(root3);
    const byId = Object.fromEntries(r.components.map((c) => [`${c.id}#${c.file}`, c]));
    assert.match(byId['gen.escape#../evil.tsx'].reason, /必须在 src\/generated\//);
    assert.match(byId['gen.missing#src/generated/Nope.tsx'].reason, /文件不存在/);
    assert.match(byId['bad-id#src/generated/A.tsx'].reason, /非法组件 id/);
    assert.match(byId['gen.dup#src/generated/A.tsx'].reason, /重复|文件不存在/);
    assert.equal(r.active.length, 0);
  } finally {
    fs.rmSync(root3, {recursive: true, force: true});
  }

  // 清单 JSON 损坏：sync 返回错误不写盘，probe 报错
  const root4 = tmpDir();
  try {
    fs.mkdirSync(path.join(root4, 'scripts'), {recursive: true});
    fs.writeFileSync(path.join(root4, GENERATED_MANIFEST_REL), '{bad json');
    const r = syncGenerated(root4);
    assert.equal(r.ok, false);
    assert.match(r.errors[0], /清单解析失败/);
    const p = probeGenerated(root4, defaultSpecV3(), {});
    assert.equal(p.ok, false);
    assert.match(p.error, /损坏/);
  } finally {
    fs.rmSync(root4, {recursive: true, force: true});
  }
});

test('validateSpec / resolveVisualProps：active gen.* 校验 propsSchema、合并 defaults；未登记拒绝；degraded 放行并回落 text.quote', () => {
  const spec = defaultSpecV3();
  const base = spec.beats[0];
  const beat = (props = {}) => ({...base, id: 'hand', text: '手写生成组件的口播文字', visual: {component: 'gen.hand', props, layout: {preset: 'center'}, motion: {in: 'fade-up'}}});
  const activeDef = {id: 'gen.hand', file: 'src/generated/Hand.tsx', status: 'active', propsSchema: {
    type: 'object', required: ['label'], properties: {label: {type: 'string', minLength: 1}}, additionalProperties: false,
  }, defaults: {label: '默认标题'}};

  // 未登记 → 校验报错
  const unknown = validateSpec({...spec, beats: [beat({label: 'x'})]});
  assert.ok(unknown.some((e) => /未知生成组件 "gen\.hand"/.test(e)), unknown.join('\n'));
  // 已登记但 props 不合 schema → 报错
  const badProps = validateSpec({...spec, beats: [beat({label: 123})]}, {generated: [activeDef]});
  assert.ok(badProps.some((e) => /gen\.hand|beats\[0\].*visual\.props/.test(e)), badProps.join('\n'));
  // 合法 props → 通过
  const ok = validateSpec({...spec, beats: [beat({label: 'hello'})]}, {generated: [activeDef]});
  assert.deepEqual(ok, []);
  // degraded 定义：不校验 props，放行（渲染期回落 text.quote）
  const degradedDef = {...activeDef, status: 'degraded', degraded: true, reason: 'still 探针失败: boom'};
  assert.deepEqual(validateSpec({...spec, beats: [beat({label: 123})]}, {generated: [degradedDef]}), []);

  // resolveVisualProps：active 合并 defaults
  const root = setupProject();
  try {
    syncGenerated(root);
    const item = beat({});
    const r1 = resolveVisualProps(root, spec, item, {});
    assert.equal(r1.visual.component, 'gen.hand');
    assert.equal(r1.visual.props.label, '默认标题');
    assert.equal(r1.degraded, undefined);

    // 降级定义 → text.quote + degraded 记录
    fs.writeFileSync(path.join(root, GENERATED_MANIFEST_REL), JSON.stringify({version: 1, components: [{...activeDef, status: 'degraded', degraded: true, reason: 'still 探针失败: boom'}]}));
    const r2 = resolveVisualProps(root, spec, item, {});
    assert.equal(r2.scene, 'text.quote');
    assert.equal(r2.visual.component, 'text.quote');
    assert.equal(r2.degraded.from, 'gen.hand');
    assert.match(r2.degraded.reason, /still 探针失败/);
    assert.equal(r2.visual.props._degradedFrom, 'gen.hand');
    assert.ok([...r2.visual.props.text].length <= 40);

    // 未登记 → 同样回落
    fs.rmSync(path.join(root, GENERATED_MANIFEST_REL));
    const r3 = resolveVisualProps(root, spec, item, {});
    assert.equal(r3.scene, 'text.quote');
    assert.match(r3.degraded.reason, /未登记生成组件/);
  } finally {
    fs.rmSync(root, {recursive: true, force: true});
  }
});

test('loadSpec：清单里 active gen.* 合并源码 defaults 并通过校验；坏 props 报错；未登记报错', () => {
  const root = setupProject();
  try {
    syncGenerated(root);
    const spec = defaultSpecV3();
    spec.beats = [{...spec.beats[0], id: 'hand', text: '读取生成组件的口播', visual: {component: 'gen.hand', props: {}, layout: {preset: 'center'}, motion: {in: 'fade-up'}}}];
    fs.writeFileSync(path.join(root, 'scripts', 'spec.json'), JSON.stringify(spec, null, 2));
    const loaded = loadSpec(root, {quiet: true});
    assert.equal(loaded.beats[0].visual.component, 'gen.hand');
    assert.equal(loaded.beats[0].visual.props.label, '默认标题');

    spec.beats[0].visual.props = {label: 42};
    fs.writeFileSync(path.join(root, 'scripts', 'spec.json'), JSON.stringify(spec, null, 2));
    assert.throws(() => loadSpec(root, {quiet: true}), /gen\.hand|label/);

    spec.beats[0].visual = {component: 'gen.nope', props: {label: 'x'}};
    fs.writeFileSync(path.join(root, 'scripts', 'spec.json'), JSON.stringify(spec, null, 2));
    assert.throws(() => loadSpec(root, {quiet: true}), /未知生成组件 "gen\.nope"/);
  } finally {
    fs.rmSync(root, {recursive: true, force: true});
  }
});

test('probeGenerated：still 成功→checks.probe=pass 并缓存；still 失败/编译失败→degraded + 注册表剔除 + data 改写 text.quote + report', () => {
  const data = {
    fps: 30,
    beats: [
      {id: 'b1', n: 1, start: 0, end: 2, text: '手写组件探针测试口播', scene: 'gen.hand', props: {}, transition: 'none', trFrames: 0,
        visual: {component: 'gen.hand', layout: {preset: 'center'}, motion: {in: 'fade-up'}, props: {label: 'x'}}},
      {id: 'b2', n: 2, start: 2, end: 3, text: '普通标题', scene: 'text.headline', props: {text: '普通标题'}, transition: 'fade', trFrames: 8,
        visual: {component: 'text.headline', layout: {preset: 'center'}, motion: {in: 'fade-up'}, props: {text: '普通标题'}}},
    ],
  };
  const data0 = JSON.parse(JSON.stringify(data));
  const root = setupProject();
  const dataFile = path.join(root, 'src', 'data.generated.json');
  try {
    fs.writeFileSync(dataFile, JSON.stringify(data, null, 2));
    let stillCalls = 0;
    let compileCalls = 0;
    const runCompile = () => { compileCalls++; return {ok: true}; };
    const runStill = () => { stillCalls++; fs.mkdirSync(path.join(root, 'out', 'generated'), {recursive: true}); return {ok: true}; };
    // sync 先登记 active（模拟 runBuild 顺序）
    syncGenerated(root, {runCompile});
    const p1 = probeGenerated(root, null, {data, runCompile, runStill});
    assert.equal(p1.ok, true);
    assert.equal(stillCalls, 1);
    const m1 = readGeneratedManifest(root);
    assert.equal(m1.components[0].status, 'active');
    assert.equal(m1.components[0].checks.probe, 'pass');
    assert.equal(m1.components[0].checks.frame, 30);
    assert.ok(p1.data.beats[0].visual.component === 'gen.hand');
    assert.ok(fs.readFileSync(path.join(root, GENERATED_REGISTRY_REL), 'utf8').includes('gen.hand'));
    const rep1 = JSON.parse(fs.readFileSync(path.join(root, 'out', 'generated-report.json'), 'utf8'));
    assert.equal(rep1.degraded.length, 0);
    // 第二次：hash 相同 & probe pass → 不再调 still
    const p1b = probeGenerated(root, null, {data, runCompile, runStill});
    assert.equal(stillCalls, 1);
    assert.equal(p1b.changed, false);
    // force 重新探针
    probeGenerated(root, null, {data, runCompile, runStill, force: true});
    assert.equal(stillCalls, 2);

    // still 失败（源码改一处触发重探）→ degraded
    fs.writeFileSync(path.join(root, 'src', 'generated', 'Hand.tsx'), GOOD + '\n// v2\n');
    const p2 = probeGenerated(root, null, {data, runCompile, runStill: () => ({ok: false, error: 'remotion still exit 1: boom'})});
    assert.equal(p2.ok, true);
    const m2 = readGeneratedManifest(root);
    assert.equal(m2.components[0].status, 'degraded');
    assert.match(m2.components[0].reason, /still 探针失败.*boom/);
    assert.equal(m2.components[0].checks.probe, 'fail');
    assert.ok(!fs.readFileSync(path.join(root, GENERATED_REGISTRY_REL), 'utf8').includes('Hand'));
    assert.equal(p2.data.beats[0].scene, 'text.quote');
    assert.equal(p2.data.beats[0].visual.component, 'text.quote');
    assert.equal(p2.data.beats[0].degraded.from, 'gen.hand');
    assert.equal(p2.data.beats[0].visual.props._degradedFrom, 'gen.hand');
    assert.equal(p2.data.beats[1].visual.component, 'text.headline');
    const written = JSON.parse(fs.readFileSync(dataFile, 'utf8'));
    assert.equal(written.beats[0].degraded.from, 'gen.hand');
    assert.equal(written.beats[0].scene, 'text.quote');
    const rep2 = JSON.parse(fs.readFileSync(path.join(root, 'out', 'generated-report.json'), 'utf8'));
    assert.ok(rep2.degraded.some((d) => d.id === 'gen.hand'));
    assert.equal(rep2.components[0].status, 'degraded');

    // 编译失败也能降级（恢复 active 后注入失败 compile）
    const root2 = setupProject();
    try {
      const data2 = JSON.parse(JSON.stringify(data0));
      fs.writeFileSync(path.join(root2, 'src', 'data.generated.json'), JSON.stringify(data2, null, 2));
      syncGenerated(root2, {runCompile: () => ({ok: true})});
      const r = probeGenerated(root2, null, {data: data2, runCompile: () => ({ok: false, error: 'esbuild parse error'}), runStill: () => ({ok: true})});
      assert.equal(r.ok, true);
      const mm = readGeneratedManifest(root2);
      assert.equal(mm.components[0].status, 'degraded');
      assert.match(mm.components[0].reason, /编译失败.*esbuild parse error/);
      assert.equal(r.data.beats[0].scene, 'text.quote');
    } finally {
      fs.rmSync(root2, {recursive: true, force: true});
    }
  } finally {
    fs.rmSync(root, {recursive: true, force: true});
  }
});

test('degradeBeat：保留 layout/motion，改写为合法 text.quote beat', () => {
  const b = {id: 'b1', text: '这是一句要被摘录成引用卡的口播文本，长度超过四十个字也只会截取前四十个字。', scene: 'gen.x', visual: {component: 'gen.x', layout: {preset: 'left'}, motion: {in: 'slide'}, props: {foo: 1}}, props: {foo: 1}};
  const d = degradeBeat(b, 'gen.x', 'boom');
  assert.equal(d.scene, 'text.quote');
  assert.equal(d.visual.component, 'text.quote');
  assert.deepEqual(d.visual.layout, {preset: 'left'});
  assert.deepEqual(d.visual.motion, {in: 'slide'});
  assert.equal(d.visual.props._degradedFrom, 'gen.x');
  assert.equal(d.visual.props._degradeReason, 'boom');
  assert.deepEqual(d.degraded, {from: 'gen.x', reason: 'boom'});
  assert.deepEqual(d.props, {});
  assert.ok([...d.visual.props.text].length <= 40);
  assert.equal(b.scene, 'gen.x', '不修改入参');
});

test('骨架：Root.tsx 引入 generated/registry 并传 extraComponents；registry 默认空；Compositor/FcVideo 支持 extraComponents', () => {
  const sk = path.resolve(import.meta.dirname, '..', '..', 'fc-templates', 'skeleton', 'project', 'src');
  const rootTsx = fs.readFileSync(path.join(sk, 'Root.tsx'), 'utf8');
  assert.match(rootTsx, /from '\.\/generated\/registry'/);
  assert.match(rootTsx, /extraComponents=\{GENERATED_COMPONENTS\}/);
  const reg = fs.readFileSync(path.join(sk, 'generated', 'registry.tsx'), 'utf8');
  assert.match(reg, /export const GENERATED_COMPONENTS/);
  assert.match(reg, /export default GENERATED_COMPONENTS/);
  const comp = fs.readFileSync(path.resolve(import.meta.dirname, '..', '..', 'fc-scenes', 'src', 'Compositor.tsx'), 'utf8');
  assert.match(comp, /extraComponents/);
  const fv = fs.readFileSync(path.resolve(import.meta.dirname, '..', '..', 'fc-scenes', 'src', 'FcVideo.tsx'), 'utf8');
  assert.match(fv, /extraComponents/);
});

function makeVo(root, text, dur = 0.8) {
  fs.mkdirSync(path.join(root, 'audio', 'vo'), {recursive: true});
  const mp3 = path.join(root, 'audio', 'vo', 'vo1.mp3');
  execFileSync('ffmpeg', ['-hide_banner', '-loglevel', 'error', '-y', '-f', 'lavfi', '-i', `sine=frequency=440:duration=${dur}`, '-q:a', '9', mp3]);
  const step = dur / [...text].length;
  const words = [...text].map((ch, i) => ({text: ch, start: +(i * step).toFixed(4), dur: +step.toFixed(4)}));
  fs.writeFileSync(path.join(root, 'audio', 'vo', 'vo1.words.json'), JSON.stringify(words));
  // 字幕对齐由 words 提供，不需要 spoken.txt
}

test('runBuild 集成：gen.* 可路由并通过 defaults 注入；源码损坏 → 自动降级 text.quote 并留下 degraded/报告', () => {
  const root = setupProject('fc-gen-build-');
  makeVo(root, '你好世界');
  const spec = {
    specVersion: 3,
    meta: {title: '生成组件测试', slug: 'gen-build', theme: 'dark', orientation: 'vertical', structure: 'sop'},
    timing: {fps: 30, width: 1080, height: 1920, lead: 0.2, gap: 0.1, tail: 1.0, maxUnits: 11},
    captions: {maxChars: 13, maxLines: 2},
    audio: {},
    assets: {},
    beats: [{id: 'b1', text: '你好世界', visual: {component: 'gen.hand', props: {}, layout: {preset: 'center'}, motion: {in: 'fade-up'}}, transition: 'fade'}],
  };
  try {
    const d1 = runBuild(root, spec, {force: true});
    assert.equal(d1.beats[0].visual.component, 'gen.hand');
    assert.equal(d1.beats[0].visual.props.label, '默认标题');
    assert.equal(d1.beats[0].degraded, undefined);
    const disk1 = JSON.parse(fs.readFileSync(path.join(root, 'src', 'data.generated.json'), 'utf8'));
    assert.equal(disk1.beats[0].visual.component, 'gen.hand');
    assert.ok(fs.readFileSync(path.join(root, GENERATED_REGISTRY_REL), 'utf8').includes("'gen.hand'"));

    // 源码损坏（禁用 API）→ 下一次 build 捕获并降级
    fs.writeFileSync(path.join(root, 'src', 'generated', 'Hand.tsx'), GOOD.replace('const frame = useCurrentFrame();', "const frame = useCurrentFrame(); fetch('http://evil');"));
    const d2 = runBuild(root, spec, {force: true});
    assert.equal(d2.beats[0].scene, 'text.quote');
    assert.equal(d2.beats[0].visual.component, 'text.quote');
    assert.equal(d2.beats[0].degraded.from, 'gen.hand');
    assert.match(d2.beats[0].degraded.reason, /静态扫描失败/);
    assert.equal(d2.beats[0].visual.props._degradedFrom, 'gen.hand');
    const disk2 = JSON.parse(fs.readFileSync(path.join(root, 'src', 'data.generated.json'), 'utf8'));
    assert.equal(disk2.beats[0].scene, 'text.quote');
    assert.equal(disk2.beats[0].degraded.from, 'gen.hand');
    const man = readGeneratedManifest(root);
    assert.equal(man.components[0].status, 'degraded');
    assert.ok(!fs.readFileSync(path.join(root, GENERATED_REGISTRY_REL), 'utf8').includes('Hand'));
    const rep = JSON.parse(fs.readFileSync(path.join(root, 'out', 'generated-report.json'), 'utf8'));
    assert.ok(rep.degraded.some((d) => d.id === 'gen.hand'));
  } finally {
    fs.rmSync(root, {recursive: true, force: true});
  }
});
