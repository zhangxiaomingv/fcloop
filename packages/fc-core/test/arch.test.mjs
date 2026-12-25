import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import {KIT} from '../pipeline/common.mjs';
import {checkArchitecture, extractImports, ALLOWED_DEPS} from '../src/arch.mjs';

test('kit 架构边界全部合规', () => {
  const r = checkArchitecture({kitRoot: KIT});
  assert.deepEqual(r.violations, []);
  assert.equal(r.ok, true);
  assert.ok(r.files > 10);
  assert.ok(ALLOWED_DEPS['fc-studio'].includes('fc-core'));
});

test('六个已固定工程 Root.tsx 使用 bare fc-scenes', () => {
  const roots = [
    '/home/zxn/fc-accept-vertical',
    '/home/zxn/fc-accept-horizontal',
    '/home/zxn/fc/template',
    '/home/zxn/fc-xingdong-v2',
    '/home/zxn/fc-xingdong',
    '/home/zxn/fc-zuopin',
  ].filter((p) => fs.existsSync(path.join(p, 'src', 'Root.tsx')));
  assert.ok(roots.length >= 1, '至少存在一个工程');
  const r = checkArchitecture({kitRoot: KIT, projectRoots: roots});
  assert.deepEqual(r.projectViolations, []);
  assert.equal(r.checkedProjects.length, roots.length);
});

test('extractImports 提取静态/动态/require/export-from', () => {
  const code = `
    // import fake from './nope';
    import a from './a.mjs';
    import {b} from 'fc-scenes';
    export {c} from '../c.mjs';
    const d = await import('./d.mjs');
    const e = require('node:fs');
  `;
  const specs = extractImports(code);
  assert.deepEqual(specs, ['./a.mjs', 'fc-scenes', '../c.mjs', './d.mjs', 'node:fs']);
});

test('违规能被抓到：studio 绕过 api.mjs / 反向依赖 / 包外逃逸', () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'fc-arch-'));
  try {
    const mk = (p, s) => {
      const f = path.join(tmp, 'packages', p);
      fs.mkdirSync(path.dirname(f), {recursive: true});
      fs.writeFileSync(f, s);
    };
    mk('fc-studio/src/bad.mjs', `import {KIT} from '../../fc-core/pipeline/common.mjs';\n`);
    mk('fc-spec/src/bad.mjs', `import {x} from '../../fc-core/src/api.mjs';\n`);
    mk('fc-brain/src/bad.mjs', `import fs from 'node:fs';\nimport x from 'left-pad';\n`);
    mk('fc-cli/src/bad.mjs', `import x from '../../fc-scenes/src/index.ts';\n`);
    mk('fc-core/src/bad.mjs', `import y from '../../../bin/fc.mjs';\n`);
    for (const p of Object.keys(ALLOWED_DEPS)) fs.mkdirSync(path.join(tmp, 'packages', p), {recursive: true});
    const r = checkArchitecture({kitRoot: tmp});
    assert.equal(r.ok, false);
    const kinds = r.violations.map((v) => `${v.file}:${v.kind}`).sort();
    assert.ok(kinds.includes('packages/fc-studio/src/bad.mjs:studio-must-use-api'));
    assert.ok(kinds.includes('packages/fc-spec/src/bad.mjs:cross-package'));
    assert.ok(kinds.includes('packages/fc-brain/src/bad.mjs:external-not-allowed'));
    assert.ok(kinds.includes('packages/fc-cli/src/bad.mjs:cross-package'));
    assert.ok(kinds.includes('packages/fc-core/src/bad.mjs:escape-packages'));
  } finally {
    fs.rmSync(tmp, {recursive: true, force: true});
  }
});
