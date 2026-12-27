// 零依赖 JSON Schema 子集校验器（支持 type/required/properties/additionalProperties/items/enum/const/
// minimum/maximum/exclusiveMinimum/exclusiveMaximum/minLength/maxLength/minItems/maxItems/anyOf/oneOf/allOf/pattern）
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {readJson} from './utils.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
export const SCHEMA_DIR = path.resolve(HERE, '..', 'schemas');

const typeCache = new Map();
export function loadSchema(rel) {
  const file = path.isAbsolute(rel) ? rel : path.join(SCHEMA_DIR, rel);
  if (typeCache.has(file)) return typeCache.get(file);
  const s = readJson(file);
  typeCache.set(file, s);
  return s;
}

function fmtPath(parts) {
  if (!parts.length) return '$';
  let out = '$';
  for (const p of parts) out += typeof p === 'number' ? `[${p}]` : `.${p}`;
  return out;
}

export function valueType(v) {
  if (v === null) return 'null';
  if (Array.isArray(v)) return 'array';
  if (typeof v === 'number') return Number.isInteger(v) ? 'integer' : 'number';
  return typeof v;
}

function matchesType(v, t) {
  const vt = valueType(v);
  if (t === 'number') return vt === 'number' || vt === 'integer';
  return vt === t;
}

/**
 * 校验 value 是否符合 schema；返回错误字符串数组（空数组=通过）
 * @param {object} schema JSON Schema 子集
 * @param {any} value
 * @param {{path?: Array<string|number>, root?: object}} opts
 */
export function validateSchema(schema, value, {path: basePath = []} = {}) {
  const errors = [];
  if (!schema || typeof schema !== 'object') return errors;
  const rootSchema = schema;
  const resolveRef = (ref) => {
    if (typeof ref !== 'string' || !ref.startsWith('#/')) throw new Error(`不支持的 $ref: ${ref}`);
    let cur = rootSchema;
    for (const seg of ref.slice(2).split('/')) {
      cur = cur?.[seg.replace(/~1/g, '/').replace(/~0/g, '~')];
    }
    if (!cur) throw new Error(`$ref 解析不到: ${ref}`);
    return cur;
  };
  const walk = (s, v, p, depth = 0) => {
    const at = fmtPath(p);
    if (s === true || s === undefined) return;
    if (s === false) {
      errors.push(`${at}: 不允许出现`);
      return;
    }
    if (typeof s.$ref === 'string') {
      if (depth > 64) {
        errors.push(`${at}: $ref 嵌套过深`);
        return;
      }
      walk(resolveRef(s.$ref), v, p, depth + 1);
      return;
    }
    if (s.type !== undefined) {
      const types = Array.isArray(s.type) ? s.type : [s.type];
      if (!types.some((t) => matchesType(v, t))) {
        errors.push(`${at}: 类型应为 ${types.join('|')}，实际 ${valueType(v)}`);
        return;
      }
    }
    if (s.const !== undefined && v !== s.const) errors.push(`${at}: 必须等于 ${JSON.stringify(s.const)}（实际 ${JSON.stringify(v)}）`);
    if (Array.isArray(s.enum) && !s.enum.includes(v)) errors.push(`${at}: 必须为 ${s.enum.map((x) => JSON.stringify(x)).join(' | ')} 之一（实际 ${JSON.stringify(v)}）`);
    if (typeof v === 'number') {
      if (s.minimum !== undefined && v < s.minimum) errors.push(`${at}: 不能小于 ${s.minimum}（实际 ${v}）`);
      if (s.maximum !== undefined && v > s.maximum) errors.push(`${at}: 不能大于 ${s.maximum}（实际 ${v}）`);
      if (s.exclusiveMinimum !== undefined && v <= s.exclusiveMinimum) errors.push(`${at}: 必须大于 ${s.exclusiveMinimum}（实际 ${v}）`);
      if (s.exclusiveMaximum !== undefined && v >= s.exclusiveMaximum) errors.push(`${at}: 必须小于 ${s.exclusiveMaximum}（实际 ${v}）`);
    }
    if (typeof v === 'string') {
      if (s.minLength !== undefined && v.length < s.minLength) errors.push(`${at}: 长度不能小于 ${s.minLength}`);
      if (s.maxLength !== undefined && v.length > s.maxLength) errors.push(`${at}: 长度不能大于 ${s.maxLength}`);
      if (s.pattern && !new RegExp(s.pattern).test(v)) errors.push(`${at}: 不匹配 /${s.pattern}/`);
    }
    if (Array.isArray(v)) {
      if (s.minItems !== undefined && v.length < s.minItems) errors.push(`${at}: 至少 ${s.minItems} 项（实际 ${v.length}）`);
      if (s.maxItems !== undefined && v.length > s.maxItems) errors.push(`${at}: 最多 ${s.maxItems} 项（实际 ${v.length}）`);
      if (s.items && typeof s.items === 'object') v.forEach((it, i) => walk(s.items, it, [...p, i]));
      if (s.uniqueItems) {
        const seen = new Set();
        v.forEach((it, i) => {
          const k = JSON.stringify(it);
          if (seen.has(k)) errors.push(`${fmtPath([...p, i])}: 重复项`);
          seen.add(k);
        });
      }
    }
    if (v && typeof v === 'object' && !Array.isArray(v)) {
      const props = s.properties || {};
      if (Array.isArray(s.required)) {
        for (const k of s.required) if (!(k in v) || v[k] === undefined) errors.push(`${fmtPath([...p, k])}: 缺少必填字段`);
      }
      for (const [k, val] of Object.entries(v)) {
        if (val === undefined) continue; // JS 对象里 key 存在但值为 undefined 视同缺省
        if (k in props) walk(props[k], val, [...p, k]);
        else if (s.additionalProperties === false) errors.push(`${fmtPath([...p, k])}: 未知字段`);
        else if (s.additionalProperties && typeof s.additionalProperties === 'object') walk(s.additionalProperties, val, [...p, k]);
      }
    }
    if (Array.isArray(s.allOf)) for (const sub of s.allOf) walk(sub, v, p);
    if (Array.isArray(s.anyOf)) {
      const ok = s.anyOf.some((sub) => {
        const n = errors.length;
        walk(sub, v, p, depth + 1);
        const subErrs = errors.splice(n);
        return subErrs.length === 0;
      });
      if (!ok) errors.push(`${at}: 不满足任一 anyOf 分支`);
    }
    if (Array.isArray(s.oneOf)) {
      let n = 0;
      for (const sub of s.oneOf) {
        const k = errors.length;
        walk(sub, v, p, depth + 1);
        if (errors.splice(k).length === 0) n++;
      }
      if (n !== 1) errors.push(`${at}: oneOf 要求恰好命中 1 个分支（命中 ${n} 个）`);
    }
  };
  walk(schema, value, basePath);
  return errors;
}

export function assertSchema(schema, value, label) {
  const errs = validateSchema(schema, value);
  if (errs.length) throw new Error(`${label || 'schema'} 校验失败:\n  - ${errs.join('\n  - ')}`);
}
