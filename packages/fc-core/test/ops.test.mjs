import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import {fileURLToPath} from 'node:url';
import {newProject, projectStatus, versionInfo, STAGES, listProjects, getProject, defaultProjectsRoot, kitIdentity} from '../src/api.mjs';
import {specValidate} from '../../fc-spec/src/commands.mjs';
import {STAGE_ORDER} from '../pipeline/state.mjs';
import {lockedPackageJson} from '../pipeline/kit.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const FIX = path.resolve(HERE, '..', '..', 'fc-spec', 'fixtures', 'spec.v2.vertical.json');

test('versionInfo / STAGES 与阶段顺序一致', () => {
  const info = versionInfo();
  assert.equal(info.version, '2.2.0');
  assert.equal(info.specVersion, 2);
  assert.ok(info.commit);
  assert.deepEqual(STAGES, STAGE_ORDER);
  assert.deepEqual(STAGES, ['assets', 'voice', 'build', 'preview', 'render', 'post', 'qc']);
});

test('newProject --template horizontal-deck 生成可校验工程', async () => {
  const base = fs.mkdtempSync(path.join(os.tmpdir(), 'fc-ops-'));
  const dir = path.join(base, 'proj');
  try {
    const res = await newProject([dir], {template: 'horizontal-deck', name: '测试演示', slug: 'fc-ops-demo', modules: path.join(base, 'no-mods')});
    assert.equal(res.dir, dir);
    assert.equal(res.template, 'horizontal-deck');
    assert.equal(res.slug, 'fc-ops-demo');
    assert.equal(res.kit.version, '2.2.0');
    const spec = JSON.parse(fs.readFileSync(path.join(dir, 'scripts', 'spec.json'), 'utf8'));
    assert.equal(spec.meta.title, '测试演示');
    assert.equal(spec.meta.slug, 'fc-ops-demo');
    const cfg = JSON.parse(fs.readFileSync(path.join(dir, 'fc.config.json'), 'utf8'));
    assert.equal(cfg.slug, 'fc-ops-demo');
    assert.equal(cfg.kit.version, '2.2.0');
    assert.ok(fs.existsSync(path.join(dir, 'src', 'Root.tsx')));
    const root = fs.readFileSync(path.join(dir, 'src', 'Root.tsx'), 'utf8');
    assert.ok(/from\s+['"]fc-scenes['"]/.test(root));
    const v = specValidate(dir);
    assert.equal(v.ok, true, v.errors.join('; '));
    assert.equal(v.beats, 6);
    await assert.rejects(() => newProject([dir], {template: 'vertical-opinion'}), /目录非空/);
  } finally {
    fs.rmSync(base, {recursive: true, force: true});
  }
});

test('newProject 默认骨架 + 未知模板报错', async () => {
  const base = fs.mkdtempSync(path.join(os.tmpdir(), 'fc-ops-'));
  const dir = path.join(base, 'proj2');
  try {
    await assert.rejects(() => newProject([dir], {template: 'nope', modules: path.join(base, 'no-mods')}), /未知模板/);
    const res = await newProject([path.join(base, 'proj3')], {name: '默认工程', modules: path.join(base, 'no-mods')});
    assert.equal(res.template, null);
    const v = specValidate(path.join(base, 'proj3'));
    assert.equal(v.ok, true, v.errors.join('; '));
    await assert.rejects(() => newProject([], {}), /用法: fc new/);
  } finally {
    fs.rmSync(base, {recursive: true, force: true});
  }
});

test('listProjects / getProject / projectStatus：读取临时工程，不抛异常', async () => {
  const base = fs.mkdtempSync(path.join(os.tmpdir(), 'fc-ops-'));
  const root = path.join(base, 'fc-demo');
  try {
    fs.mkdirSync(path.join(root, 'scripts'), {recursive: true});
    fs.copyFileSync(FIX, path.join(root, 'scripts', 'spec.json'));
    const id = kitIdentity();
    fs.writeFileSync(path.join(root, 'fc.config.json'), JSON.stringify({kit: id}));
    fs.writeFileSync(path.join(root, 'package.json'), JSON.stringify(lockedPackageJson('fc-demo')));
    const list = listProjects({projectsRoot: base});
    assert.equal(list.length, 1);
    assert.equal(list[0].id, 'fc-demo');
    assert.equal(list[0].orientation, 'vertical');
    assert.equal(list[0].specOk, true);
    assert.deepEqual(list[0].mismatches, []);
    assert.ok(list[0].beats >= 3);
    const p = getProject('fc-demo', {projectsRoot: base});
    assert.equal(p.id, 'fc-demo');
    assert.equal(getProject('../escape', {projectsRoot: base}), null);
    const st = projectStatus(root);
    assert.equal(st.mismatch.length, 0);
    assert.equal(st.pinned.version, id.version);
    assert.equal(st.stages.length, 7);
    assert.equal(st.stages[0].stage, 'assets');
    assert.equal(st.stages[0].status, null);
    assert.equal(typeof defaultProjectsRoot(), 'string');
  } finally {
    fs.rmSync(base, {recursive: true, force: true});
  }
});
