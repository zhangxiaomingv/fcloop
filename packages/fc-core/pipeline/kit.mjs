// FC Pipeline v2 — 生产主版本 / 依赖锁定 / 工程固定校验
import fs from 'node:fs';
import path from 'node:path';
import {execFileSync} from 'node:child_process';
import {KIT, ensureDir, exists, readJson, writeJson} from './common.mjs';
import {SPEC_VERSION as PROTO_SPEC_VERSION, ARTIFACT_VERSION, SUPPORTED_SPEC_VERSIONS} from '../../fc-spec/src/index.mjs';

export const KIT_META = readJson(path.join(KIT, 'fc-kit.json'));
export const KIT_DEPS = readJson(path.join(KIT, 'deps.lock.json'));
export const KIT_VERSION = KIT_META.version;
export const kitVersion = KIT_VERSION;
export const SPEC_VERSION = KIT_META.specVersion;
if (SPEC_VERSION !== PROTO_SPEC_VERSION) throw new Error(`fc-kit.json specVersion=${SPEC_VERSION} 与 fc-spec 协议版本 v${PROTO_SPEC_VERSION} 不一致`);
export {ARTIFACT_VERSION};

let _commit;
export function kitCommit() {
  if (_commit !== undefined) return _commit;
  try {
    _commit = execFileSync('git', ['-C', KIT, 'rev-parse', 'HEAD'], {encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore']}).trim();
  } catch {
    _commit = 'uncommitted';
  }
  return _commit;
}
export function kitIdentity() {
  return {version: KIT_VERSION, commit: kitCommit(), specVersion: SPEC_VERSION};
}
function actualVersion(root, pkg) {
  for (const base of [path.join(root, 'node_modules'), path.join(KIT, 'node_modules')]) {
    try {
      return readJson(path.join(base, pkg, 'package.json')).version;
    } catch {}
  }
  return null;
}
/** 校验依赖锁定：project package.json + 实际 node_modules 版本都要等于 deps.lock.json */
export function checkDeps(root) {
  const errs = [];
  const pkgFile = path.join(root, 'package.json');
  const pkg = exists(pkgFile) ? readJson(pkgFile, {}) : {};
  const want = KIT_DEPS.deps || {};
  const have = pkg.dependencies || {};
  for (const [name, ver] of Object.entries(want)) {
    if (have[name] !== ver) errs.push(`package.json ${name}=${have[name] ?? '缺失'}，锁定要求 ${ver}`);
    const actual = actualVersion(root, name);
    if (actual !== ver) errs.push(`node_modules ${name}=${actual ?? '未安装'}，锁定要求 ${ver}`);
  }
  // fc-scenes 包版本必须 = kit 主版本（工程通过 node_modules/fc-scenes 解析场景包）
  const scenesVer = actualVersion(root, 'fc-scenes');
  if (scenesVer !== KIT_VERSION) errs.push(`node_modules fc-scenes=${scenesVer ?? '未安装'}，锁定要求 ${KIT_VERSION}`);
  return errs;
}
function allowMismatch(flags = {}) {
  return !!(flags.allowKitMismatch || process.env.FC_ALLOW_KIT_MISMATCH === '1');
}
export function kitMismatch(root) {
  const cfgFile = path.join(root, 'fc.config.json');
  if (!exists(cfgFile)) return [`缺少 fc.config.json: ${root}`];
  const cfg = readJson(cfgFile, {});
  const want = kitIdentity();
  const pin = cfg.kit;
  const errs = [];
  if (!pin || typeof pin !== 'object') {
    errs.push('工程未固定 kit 版本（fc.config.json 缺 kit 字段）—— 请运行: fcx pin <project>');
  } else {
    if (pin.version !== want.version) errs.push(`kit 版本不一致：工程 ${pin.version} ≠ 当前 ${want.version}`);
    if (pin.commit !== want.commit) errs.push(`kit commit 不一致：工程 ${String(pin.commit).slice(0, 10)} ≠ 当前 ${want.commit.slice(0, 10)}`);
    if (pin.specVersion !== want.specVersion) errs.push(`spec 版本不一致：工程 ${pin.specVersion} ≠ 当前 ${want.specVersion}`);
  }
  errs.push(...checkDeps(root));
  return errs;
}
/** 运行任何生产命令前调用：工程必须 pin 到当前 kit version/commit/specVersion 且依赖锁定一致 */
export function verifyProject(root, flags = {}) {
  const cfgFile = path.join(root, 'fc.config.json');
  if (!exists(cfgFile)) throw new Error(`缺少 fc.config.json: ${root}`);
  const cfg = readJson(cfgFile, {});
  const want = kitIdentity();
  const errs = kitMismatch(root);
  if (errs.length && !allowMismatch(flags)) {
    throw new Error(
      '版本/依赖一致性校验失败（禁止不同工程悄悄使用不同生产规范）：\n  - ' +
        errs.join('\n  - ') +
        `\n  处理: 确认后用 fcx pin ${root} 固定到当前 kit；或临时加 --allowKitMismatch（仅调试）`
    );
  }
  if (errs.length) errs.forEach((e) => console.warn('! [版本校验已放行] ' + e));
  return {cfg, pin: cfg.kit, identity: want, mismatches: errs};
}
/** 固定工程到当前 kit，并补齐 specVersion */
export function pinProject(root) {
  const cfgFile = path.join(root, 'fc.config.json');
  if (!exists(cfgFile)) throw new Error(`缺少 ${cfgFile}`);
  const depErrs = checkDeps(root);
  if (depErrs.length) throw new Error('依赖锁定校验失败:\n  - ' + depErrs.join('\n  - ') + '\n  请先对齐 package.json / node_modules 版本');
  const cfg = readJson(cfgFile, {});
  const id = kitIdentity();
  cfg.kit = id;
  writeJson(cfgFile, cfg);
  const specFile = path.join(root, 'scripts', 'spec.json');
  if (exists(specFile)) {
    const spec = readJson(specFile);
    if (spec.specVersion === undefined) {
      spec.specVersion = SPEC_VERSION;
      writeJson(specFile, spec);
    } else if (!SUPPORTED_SPEC_VERSIONS.includes(spec.specVersion)) {
      throw new Error(`specVersion=${spec.specVersion} 不在支持列表 ${SUPPORTED_SPEC_VERSIONS.join(', ')} 中，需人工迁移`);
    }
  }
  return id;
}
/** 新工程模板 package.json 写入锁定版本 */
export function lockedPackageJson(name = 'fc-video') {
  return {name, version: '0.1.0', private: true, scripts: {studio: 'remotion studio', render: 'remotion render Main out/video-raw.mp4 --concurrency=4 --crf=20'}, dependencies: {...KIT_DEPS.deps}};
}
export {allowMismatch};
