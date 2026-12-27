// fc-templates — 数据模板包：模板即 spec 数据（不是代码分支）；依赖 fc-spec
import fs from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {SPEC_VERSION, materializeSpec, validateSpec, stripInternal} from '../../fc-spec/src/index.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
export const TEMPLATES_DIR = path.resolve(HERE, '..', 'data');
export const SKELETON_DIR = path.resolve(HERE, '..', 'skeleton', 'project');

function semverTuple(v) {
  const m = String(v).replace(/^v/, '').match(/^(\d+)(?:\.(\d+))?(?:\.(\d+))?/);
  if (!m) throw new Error(`非法版本号: ${v}`);
  return [Number(m[1]), Number(m[2] || 0), Number(m[3] || 0)];
}
function cmpSemver(a, b) {
  const x = semverTuple(a);
  const y = semverTuple(b);
  for (let i = 0; i < 3; i++) if (x[i] !== y[i]) return x[i] - y[i];
  return 0;
}
/** 简化 semver 范围：空格分隔多个比较器（>=, <=, >, <, =），默认任意满足 */
export function satisfiesRange(range, version) {
  if (!range || typeof range !== 'string') return true;
  for (const part of range.trim().split(/\s+/)) {
    const m = part.match(/^(>=|<=|>|<|=)?(.+)$/);
    if (!m) return false;
    const op = m[1] || '=';
    const c = cmpSemver(version, m[2]);
    if (op === '>=' && c < 0) return false;
    if (op === '<=' && c > 0) return false;
    if (op === '>' && c <= 0) return false;
    if (op === '<' && c >= 0) return false;
    if (op === '=' && c !== 0) return false;
  }
  return true;
}

function readTemplateFile(file) {
  return JSON.parse(fs.readFileSync(file, 'utf8'));
}

export function listTemplates() {
  return fs
    .readdirSync(TEMPLATES_DIR)
    .filter((f) => f.endsWith('.json'))
    .sort()
    .map((f) => {
      const t = readTemplateFile(path.join(TEMPLATES_DIR, f));
      return {id: t.id, name: t.name, description: t.description, orientation: t.orientation, theme: t.theme, specVersion: t.specVersion, compatible: t.compatible};
    });
}

export function getTemplate(id) {
  const list = listTemplates();
  const found = list.find((t) => t.id === id);
  if (!found) throw new Error(`未知模板 "${id}"，可选: ${list.map((t) => t.id).join(', ')}`);
  return readTemplateFile(path.join(TEMPLATES_DIR, `${id}.json`));
}

/** 校验模板与当前 fc-spec 协议版本兼容 */
export function assertCompatible(tpl) {
  if (tpl.specVersion !== SPEC_VERSION) throw new Error(`模板 ${tpl.id} 的 specVersion=${tpl.specVersion}，当前 fc-spec 协议 v${SPEC_VERSION}`);
  if (!satisfiesRange(tpl.compatible, `${SPEC_VERSION}.0.0`)) throw new Error(`模板 ${tpl.id} 需要 fc-spec ${tpl.compatible}，当前 v${SPEC_VERSION}.0.0`);
  return tpl;
}

/** 把模板 spec 实例化为具体工程（填 name/slug，补齐默认值并校验） */
export function applyTemplate(tpl, {name, slug} = {}) {
  assertCompatible(tpl);
  const spec = JSON.parse(JSON.stringify(tpl.spec));
  if (name) {
    spec.meta.title = name;
    spec.meta.deliverName = `fcloop_${name}`;
    if (spec.meta.cover) spec.meta.cover.title = name;
  }
  if (slug) spec.meta.slug = slug;
  const mat = materializeSpec(spec);
  const errs = validateSpec(mat);
  if (errs.length) throw new Error(`模板 ${tpl.id} 实例化后校验失败:\n  - ${errs.join('\n  - ')}`);
  return stripInternal(mat);
}
