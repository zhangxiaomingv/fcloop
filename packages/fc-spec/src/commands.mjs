// fc-spec 命令层实现（纯数据返回，CLI 负责打印/写盘/JSON 输出）
import fs from 'node:fs';
import path from 'node:path';
import {exists, readJson} from './utils.mjs';
import {SPEC_VERSION, SPEC_SCHEMA_V1, SPEC_SCHEMA_V2, ARTIFACT_SCHEMA_V1, materializeSpec, validateSpec} from './index.mjs';
import {validateSchema} from './schema.mjs';
import {migrateSpecData} from './migrate.mjs';

export const SCHEMAS = {
  v1: SPEC_SCHEMA_V1,
  v2: SPEC_SCHEMA_V2,
  artifact: ARTIFACT_SCHEMA_V1,
};

function specFile(root) {
  return path.join(root, 'scripts', 'spec.json');
}

/** 校验工程 scripts/spec.json；返回 {ok, file, version, errors, warnings}（不抛异常） */
export function specValidate(root) {
  const file = specFile(root);
  if (!exists(file)) return {ok: false, file, errors: [`缺少 ${file}`], warnings: []};
  let raw;
  try {
    raw = readJson(file);
  } catch (e) {
    return {ok: false, file, errors: [e.message], warnings: []};
  }
  const warnings = [];
  if (Array.isArray(raw)) {
    const errs = validateSchema(SPEC_SCHEMA_V1, raw);
    return {
      ok: false,
      file,
      version: 1,
      errors: errs.length ? errs : ['旧 v1 vo_spec 数组格式，需运行 fc spec migrate 转为 v2'],
      warnings,
      migrate: true,
    };
  }
  const version = raw.specVersion === undefined ? 1 : raw.specVersion;
  if (version !== SPEC_VERSION) {
    return {
      ok: false,
      file,
      version,
      errors: [`specVersion=${raw.specVersion ?? '(缺失)'}，当前规范 v${SPEC_VERSION}；运行 fc spec migrate ${root} --write 迁移`],
      warnings,
      migrate: true,
    };
  }
  const spec = materializeSpec(raw);
  const errors = validateSpec(spec);
  spec.beats.forEach((b, i) => {
    if (b.autoPlanned) warnings.push(`beats[${i}](${b.id}) scene 为自动规划 → ${b.scene}`);
  });
  return {ok: errors.length === 0, file, version, errors, warnings, beats: spec.beats.length, scenes: [...new Set(spec.beats.map((b) => b.scene))]};
}

/** 迁移 scripts/spec.json 到当前规范；write=true 时原子写回 */
export function specMigrate(root, {write = false, file} = {}) {
  const target = file ? path.resolve(file) : specFile(root);
  if (!exists(target)) return {ok: false, file: target, errors: [`缺少 ${target}`]};
  let raw;
  try {
    raw = readJson(target);
  } catch (e) {
    return {ok: false, file: target, errors: [e.message]};
  }
  let res;
  try {
    res = migrateSpecData(raw);
  } catch (e) {
    return {ok: false, file: target, errors: [e.message]};
  }
  const already = res.report.fromVersion === SPEC_VERSION && res.report.changes.length === 0;
  let written = false;
  if (write && !already) {
    const tmp = `${target}.tmp-${process.pid}`;
    fs.writeFileSync(tmp, JSON.stringify(res.spec, null, 2) + '\n');
    fs.renameSync(tmp, target);
    written = true;
  }
  return {ok: true, file: target, written, changed: res.report.changes.length > 0, report: res.report, spec: res.spec};
}

/** 取 schema（name: v1 | v2 | artifact）；name 为空时列出全部 */
export function specSchema(name) {
  if (!name) return {ok: true, schemas: Object.keys(SCHEMAS)};
  const schema = SCHEMAS[name];
  if (!schema) return {ok: false, errors: [`未知 schema "${name}"，可选: ${Object.keys(SCHEMAS).join(', ')}`]};
  return {ok: true, name, schema};
}
