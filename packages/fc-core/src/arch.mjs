// 架构边界检查：包间依赖只能按白名单方向；fc-studio 只准走 fc-core/api.mjs
import fs from 'node:fs';
import path from 'node:path';
import {builtinModules} from 'node:module';
import {KIT} from '../pipeline/common.mjs';

const CODE_EXT = new Set(['.mjs', '.js', '.cjs', '.ts', '.tsx', '.jsx']);
const SCAN_DIRS = ['src', 'pipeline', 'scripts', 'bin'];
const SKIP_DIRS = new Set(['node_modules', 'test', 'tests', '__tests__', '.state', 'out', 'dist', 'fixtures', 'skeleton', 'data', 'assets']);

/** 包间依赖白名单：依赖方 → 允许的被依赖包 */
export const ALLOWED_DEPS = {
  'fc-spec': ['fc-spec'],
  'fc-scenes': ['fc-scenes'],
  'fc-templates': ['fc-templates', 'fc-spec'],
  'fc-brain': ['fc-brain', 'fc-spec'],
  'fc-assets': ['fc-assets'],
  'fc-core': ['fc-core', 'fc-spec', 'fc-templates', 'fc-brain'],
  'fc-cli': ['fc-cli', 'fc-core', 'fc-spec', 'fc-templates'],
  'fc-studio': ['fc-studio', 'fc-core'],
};

/** 允许的外部 bare import（按包） */
const EXTERNAL_DEPS = {
  'fc-scenes': [/^react$/, /^react-dom$/, /^remotion(\/.*)?$/, /^@remotion\/.*$/],
  'fc-core': [/^playwright-core$/],
};

const BUILTINS = new Set(builtinModules.flatMap((m) => [m, m.replace(/^node:/, '')]));
const FORBIDDEN = ['__KIT' + '_REL__'];

const IMPORT_RE = /(?:^|[^\w$.])(?:import|export)\s+(?:[^'"]*?\s+from\s+)?['"]([^'"]+)['"]|import\s*\(\s*['"]([^'"]+)['"]\s*\)|require\s*\(\s*['"]([^'"]+)['"]\s*\)/g;

function stripComments(code) {
  // 去掉 // 与 /* */ 注释里的伪 import（保留字符串字面量）
  return code.replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[^:\\])\/\/[^\n]*/g, '$1');
}

export function extractImports(code) {
  const out = [];
  const src = stripComments(code);
  let m;
  IMPORT_RE.lastIndex = 0;
  while ((m = IMPORT_RE.exec(src))) {
    const spec = m[1] || m[2] || m[3];
    if (spec) out.push(spec);
  }
  return out;
}

function walk(dir, acc = []) {
  let entries;
  try {
    entries = fs.readdirSync(dir, {withFileTypes: true});
  } catch {
    return acc;
  }
  for (const e of entries) {
    if (e.isDirectory()) {
      if (SKIP_DIRS.has(e.name)) continue;
      walk(path.join(dir, e.name), acc);
    } else if (e.isFile() && CODE_EXT.has(path.extname(e.name)) && !e.name.endsWith('.test.mjs')) {
      acc.push(path.join(dir, e.name));
    }
  }
  return acc;
}

function pkgOf(abs, packagesRoot) {
  const rel = path.relative(packagesRoot, abs);
  if (rel.startsWith('..') || path.isAbsolute(rel)) return null;
  const seg = rel.split(path.sep)[0];
  return seg || null;
}

/**
 * 检查 fc-kit 包架构边界
 * @param {{kitRoot?: string, projectRoots?: string[]}} opts
 */
export function checkArchitecture({kitRoot = KIT, projectRoots = null} = {}) {
  const packagesRoot = path.join(kitRoot, 'packages');
  const violations = [];
  const files = [];
  const packages = fs
    .readdirSync(packagesRoot, {withFileTypes: true})
    .filter((e) => e.isDirectory() && ALLOWED_DEPS[e.name])
    .map((e) => e.name);

  for (const pkg of packages) {
    const allowed = ALLOWED_DEPS[pkg];
    for (const sub of SCAN_DIRS) {
      for (const file of walk(path.join(packagesRoot, pkg, sub))) {
        files.push(file);
        const rel = path.relative(kitRoot, file);
        const code = fs.readFileSync(file, 'utf8');
        for (const bad of FORBIDDEN) {
          if (code.includes(bad)) violations.push({file: rel, kind: 'forbidden-token', spec: bad});
        }
        for (const spec of extractImports(code)) {
          if (spec.startsWith('.')) {
            const target = path.resolve(path.dirname(file), spec);
            const targetPkg = pkgOf(target, packagesRoot);
            if (!targetPkg) {
              violations.push({file: rel, kind: 'escape-packages', spec});
              continue;
            }
            if (!allowed.includes(targetPkg)) {
              violations.push({file: rel, kind: 'cross-package', spec, targetPkg});
              continue;
            }
            if (pkg === 'fc-studio' && targetPkg === 'fc-core' && target !== path.join(packagesRoot, 'fc-core', 'src', 'api.mjs')) {
              violations.push({file: rel, kind: 'studio-must-use-api', spec, target: path.relative(kitRoot, target)});
            }
          } else {
            const bare = spec.startsWith('node:') ? spec.slice(5) : spec;
            if (BUILTINS.has(bare)) continue;
            if (spec === pkg) continue;
            const ext = EXTERNAL_DEPS[pkg] || [];
            if (ext.some((re) => re.test(spec))) continue;
            if (ALLOWED_DEPS[pkg].includes(spec)) {
              violations.push({file: rel, kind: 'bare-internal-import', spec});
              continue;
            }
            violations.push({file: rel, kind: 'external-not-allowed', spec});
          }
        }
      }
    }
  }

  // 工程侧：Root.tsx 必须 bare import 'fc-scenes'，且不得引用 kit 内部相对路径
  const projectViolations = [];
  const checkedProjects = [];
  for (const root of projectRoots || []) {
    const rootTsx = path.join(root, 'src', 'Root.tsx');
    if (!fs.existsSync(rootTsx)) continue;
    checkedProjects.push(root);
    const code = fs.readFileSync(rootTsx, 'utf8');
    if (!/from\s+['"]fc-scenes['"]/.test(code)) projectViolations.push({project: root, file: 'src/Root.tsx', kind: 'must-import-fc-scenes-bare'});
    if (/fc-kit|\.\.\/\.\.\/\.\.\/|packages\/fc-scenes/.test(code)) projectViolations.push({project: root, file: 'src/Root.tsx', kind: 'hardcoded-kit-path'});
  }

  return {ok: violations.length === 0 && projectViolations.length === 0, packages, files: files.length, violations, projectViolations, checkedProjects};
}
