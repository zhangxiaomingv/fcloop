import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {listTemplates, getTemplate, assertCompatible, applyTemplate, satisfiesRange, TEMPLATES_DIR, SKELETON_DIR} from '../src/index.mjs';
import {materializeSpec, validateSpec, SPEC_VERSION} from '../../fc-spec/src/index.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const PKG = path.resolve(HERE, '..');

test('listTemplates 返回 5 个数据模板且都可实例化为合法 spec', () => {
  const list = listTemplates();
  assert.equal(list.length, 5);
  const ids = list.map((t) => t.id);
  assert.deepEqual(ids, ['horizontal-deck', 'vertical-blue', 'vertical-doc', 'vertical-opinion', 'vertical-paper']);
  for (const meta of list) {
    assert.ok(meta.name && meta.description && meta.orientation && meta.theme);
    const tpl = getTemplate(meta.id);
    assert.doesNotThrow(() => assertCompatible(tpl));
    const spec = applyTemplate(tpl, {name: `测试 ${meta.id}`, slug: `test-${meta.id}`});
    assert.equal(spec.meta.title, `测试 ${meta.id}`);
    assert.equal(spec.meta.slug, `test-${meta.id}`);
    assert.equal(spec.meta.deliverName, `fcloop_测试 ${meta.id}`);
    assert.deepEqual(validateSpec(materializeSpec(spec)), []);
    assert.ok(spec.beats.length >= 3);
    if (meta.orientation === 'horizontal') {
      assert.equal(spec.timing.width, 1920);
      assert.equal(spec.timing.height, 1080);
    } else {
      assert.equal(spec.timing.width, 1080);
      assert.equal(spec.timing.height, 1920);
    }
  }
  const deck = getTemplate('horizontal-deck');
  assert.ok(deck.spec.beats.some((b) => b.scene === 'HChart'));
  assert.ok(deck.spec.beats.some((b) => b.scene === 'HCta'));
});

test('未知模板报错列出可选 id', () => {
  assert.throws(() => getTemplate('nope'), /未知模板 "nope".*horizontal-deck/);
});

test('applyTemplate 不传 name/slug 时保留模板默认，且不修改原模板对象', () => {
  const tpl = getTemplate('vertical-opinion');
  const before = JSON.stringify(tpl);
  const spec = applyTemplate(tpl);
  assert.equal(JSON.stringify(tpl), before);
  assert.equal(spec.meta.title, tpl.spec.meta.title);
  assert.deepEqual(validateSpec(materializeSpec(spec)), []);
});

test('assertCompatible 拒绝版本不兼容的模板', () => {
  const ok = getTemplate('vertical-opinion');
  assert.equal(assertCompatible(ok), ok);
  assert.throws(() => assertCompatible({...ok, specVersion: 99}), /specVersion/);
  assert.throws(() => assertCompatible({...ok, compatible: '>=99.0.0'}), /需要 fc-spec/);
});

test('satisfiesRange 基本 semver 比较', () => {
  assert.equal(satisfiesRange('>=2.0.0', '2.1.0'), true);
  assert.equal(satisfiesRange('>=2.0.0 <3.0.0', '2.1.0'), true);
  assert.equal(satisfiesRange('>=3.0.0', '2.1.0'), false);
  assert.equal(satisfiesRange('=2.1.0', '2.1.0'), true);
  assert.equal(satisfiesRange('', '1.0.0'), true);
});

test('模板目录与骨架工程：Root.tsx bare import fc-scenes，模板 specVersion 等于当前协议', () => {
  assert.ok(fs.existsSync(TEMPLATES_DIR));
  assert.ok(fs.existsSync(path.join(SKELETON_DIR, 'src', 'Root.tsx')));
  assert.ok(fs.existsSync(path.join(SKELETON_DIR, 'scripts', 'spec.json')));
  const root = fs.readFileSync(path.join(SKELETON_DIR, 'src', 'Root.tsx'), 'utf8');
  assert.ok(/from\s+['"]fc-scenes['"]/.test(root));
  assert.ok(!fs.readFileSync(path.join(SKELETON_DIR, 'package.json'), 'utf8').includes('file:'));
  for (const f of fs.readdirSync(TEMPLATES_DIR)) {
    const t = JSON.parse(fs.readFileSync(path.join(TEMPLATES_DIR, f), 'utf8'));
    assert.equal(t.specVersion, SPEC_VERSION, f);
    assert.equal(t.spec.specVersion, SPEC_VERSION, f);
  }
});
