import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {SCENE_NAMES, VERTICAL_SCENES, HORIZONTAL_SCENES, THEME_NAMES, TRANSITION_NAMES} from '../../fc-spec/src/index.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const PKG = path.resolve(HERE, '..');
const manifest = JSON.parse(fs.readFileSync(path.join(PKG, 'manifest.json'), 'utf8'));
const src = (f) => fs.readFileSync(path.join(PKG, 'src', f), 'utf8');

test('manifest 与 fc-spec 协议表一致', () => {
  assert.equal(manifest.name, 'fc-scenes');
  assert.ok(manifest.manifestVersion);
  assert.equal(manifest.scenes.length, 26);
  const names = manifest.scenes.map((s) => s.name);
  assert.equal(new Set(names).size, 26, '场景名不可重复');
  assert.deepEqual([...names].sort(), [...SCENE_NAMES].sort());
  const vert = manifest.scenes.filter((s) => s.orientation === 'vertical').map((s) => s.name);
  const horz = manifest.scenes.filter((s) => s.orientation === 'horizontal').map((s) => s.name);
  assert.deepEqual([...vert].sort(), [...VERTICAL_SCENES].sort());
  assert.deepEqual([...horz].sort(), [...HORIZONTAL_SCENES].sort());
  assert.deepEqual(manifest.themes, THEME_NAMES);
  assert.deepEqual(manifest.transitions, TRANSITION_NAMES);
});

test('autoInfer / defaultTransitions / fallbackScene 引用合法场景', () => {
  const names = new Set(manifest.scenes.map((s) => s.name));
  assert.ok(Array.isArray(manifest.autoInfer) && manifest.autoInfer.length >= 6);
  for (const r of manifest.autoInfer) {
    assert.ok(names.has(r.scene), `autoInfer 场景不存在: ${r.scene}`);
    assert.ok(typeof r.rule === 'string' && r.rule);
  }
  for (const s of manifest.scenes) {
    assert.ok(s.component, `${s.name} 缺 component`);
    assert.ok(s.summary, `${s.name} 缺 summary`);
    assert.ok(s.propsSchema && s.propsSchema.type === 'object', `${s.name} 缺 propsSchema`);
    if (manifest.defaultTransitions && manifest.defaultTransitions[s.name] !== undefined) {
      const t = manifest.defaultTransitions[s.name];
      assert.ok(TRANSITION_NAMES.includes(t), `${s.name} 默认转场非法: ${t}`);
    }
  }
  assert.ok(names.has(manifest.fallbackScene), `fallbackScene 非法: ${manifest.fallbackScene}`);
});

function registryKeys(code, re) {
  const m = code.match(re);
  assert.ok(m, '找不到注册表定义');
  return [...m[1].matchAll(/([A-Za-z0-9_]+)\s*,/g)].map((x) => x[1]);
}

test('scenes.tsx / scenes-h.tsx 的注册表与 manifest 完全一致', () => {
  const vKeys = registryKeys(src('scenes.tsx'), /export const SCENE_REGISTRY[^=]*=\s*\{([\s\S]*?)\};/);
  const hKeys = registryKeys(src('scenes-h.tsx'), /export const H_SCENE_REGISTRY[^=]*=\s*\{([\s\S]*?)\};/);
  const vert = manifest.scenes.filter((s) => s.orientation === 'vertical').map((s) => s.name);
  const horz = manifest.scenes.filter((s) => s.orientation === 'horizontal').map((s) => s.name);
  assert.deepEqual([...vKeys].sort(), [...vert].sort());
  assert.deepEqual([...hKeys].sort(), [...horz].sort());
});

test('index.ts 导出 FcVideo/FcCover/注册表，package.json 入口指向 src/index.ts', () => {
  const idx = src('index.ts');
  for (const sym of ['FcVideo', 'FcCover', 'SCENE_REGISTRY', 'H_SCENE_REGISTRY', 'THEMES', 'THEME_NAMES', 'getTheme']) {
    assert.ok(idx.includes(sym), `index.ts 缺导出 ${sym}`);
  }
  const pkg = JSON.parse(fs.readFileSync(path.join(PKG, 'package.json'), 'utf8'));
  assert.equal(pkg.name, 'fc-scenes');
  assert.ok(String(pkg.main || '').includes('src/index.ts'));
  // 场景包不得引用流水线代码
  for (const f of fs.readdirSync(path.join(PKG, 'src'))) {
    if (!/\.(ts|tsx|mjs|js)$/.test(f)) continue;
    const code = src(f);
    assert.ok(!/fc-core|pipeline\/|fc-spec/.test(code), `${f} 引用了非场景包代码`);
  }
});

test('brand.name 显式为空时隐藏 logo 与名称；未定义才回落 fcloop', () => {
  for (const f of ['FcVideo.tsx', 'FcCover.tsx', 'scenes-h.tsx']) {
    const code = src(f);
    assert.ok(code.includes("brand.name === undefined ? 'fcloop' : brand.name"), `${f} 缺 brandName 回落逻辑`);
    assert.ok(code.includes("brandName !== ''"), `${f} 缺无品牌隐藏分支`);
    assert.ok(!/brand\.name \|\| 'fcloop'/.test(code), `${f} 仍有空串回落 fcloop`);
  }
});
