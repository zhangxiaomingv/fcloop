// 工程发现 / 只读状态（fc-studio、CLI 共用；不改任何文件）
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {exists, readJson} from '../pipeline/common.mjs';
import {kitIdentity, kitMismatch} from '../pipeline/kit.mjs';
import {readState, STAGE_ORDER} from '../pipeline/state.mjs';
import {loadSchema, validateSchema, SCENE_MANIFEST, THEME_NAMES} from '../../fc-spec/src/index.mjs';

const SPEC_SCHEMA_V2 = loadSchema('spec.v2.schema.json');

export function defaultProjectsRoot() {
  return process.env.FC_PROJECTS_ROOT || os.homedir();
}

function isProjectDir(p) {
  return exists(path.join(p, 'fc.config.json')) && exists(path.join(p, 'scripts', 'spec.json'));
}

function safeStat(p) {
  try {
    return fs.statSync(p);
  } catch {
    return null;
  }
}

/** 扫描候选工程目录（~/fc-* 与 ~/fc/<child> 两级；跳过 fc-kit / archive / 隐藏目录 / .state） */
export function discoverProjectPaths(projectsRoot = defaultProjectsRoot()) {
  const root = path.resolve(projectsRoot);
  const out = [];
  let names;
  try {
    names = fs.readdirSync(root).sort();
  } catch {
    return out;
  }
  for (const name of names) {
    if (name.startsWith('.') || name === 'node_modules' || name === 'archive') continue;
    if (name === 'fc-kit') continue;
    const p = path.join(root, name);
    const st = safeStat(p);
    if (!st || !st.isDirectory()) continue;
    if (name === 'fc') {
      let kids = [];
      try {
        kids = fs.readdirSync(p).sort();
      } catch {}
      for (const k of kids) {
        if (k.startsWith('.') || k === 'archive' || k === 'node_modules') continue;
        const kp = path.join(p, k);
        const kst = safeStat(kp);
        if (kst && kst.isDirectory() && isProjectDir(kp)) out.push(kp);
      }
      continue;
    }
    if (!/^fc[-_.]/.test(name)) continue;
    if (isProjectDir(p)) out.push(p);
  }
  return out;
}

/** 单工程只读摘要（永不抛异常，错误放进 error 字段） */
export function projectSummary(root, projectsRoot = defaultProjectsRoot()) {
  const abs = path.resolve(root);
  const id = path.relative(path.resolve(projectsRoot), abs).split(path.sep).join('/');
  const base = {id, project: abs, name: path.basename(abs), title: null, slug: null, orientation: null, theme: null, specOk: false, specError: null, pinned: null, kit: kitIdentity(), mismatches: [], stages: {}, running: false};
  try {
    const cfg = readJson(path.join(abs, 'fc.config.json'), {});
    base.pinned = cfg.kit || null;
    base.mismatches = kitMismatch(abs);
    base.slug = cfg.slug || null;
    const state = readState(abs);
    base.stages = Object.fromEntries(
      STAGE_ORDER.map((s) => {
        const st = state.stages?.[s];
        return [s, st ? {status: st.status, fingerprint: st.fingerprint || null, at: st.at || null, error: st.error ? String(st.error).split('\n')[0] : null} : {status: 'pending'}];
      })
    );
    base.running = Object.values(base.stages).some((s) => s.status === 'running');
    const raw = readJson(path.join(abs, 'scripts', 'spec.json'), null);
    if (!raw || Array.isArray(raw)) throw new Error(Array.isArray(raw) ? '旧 v1 vo_spec，需迁移' : 'spec.json 读取失败');
    const errs = validateSchema(SPEC_SCHEMA_V2, raw);
    const theme = raw.meta?.theme || 'dark';
    if (!THEME_NAMES.includes(theme)) errs.push(`未知主题 "${theme}"`);
    const w = raw.timing?.width ?? 1080;
    const h = raw.timing?.height ?? 1920;
    base.title = raw.meta?.title || null;
    base.slug = raw.meta?.slug || base.slug;
    base.orientation = raw.specVersion === 2 ? (w > h ? 'horizontal' : 'vertical') : null;
    base.theme = theme;
    base.beats = Array.isArray(raw.beats) ? raw.beats.length : 0;
    base.specOk = errs.length === 0;
    base.specError = errs.length ? errs.slice(0, 3).join('; ') : null;
  } catch (e) {
    base.specError = String(e.message || e);
  }
  return base;
}

export function listProjects({projectsRoot = defaultProjectsRoot()} = {}) {
  const root = path.resolve(projectsRoot);
  return discoverProjectPaths(root).map((p) => projectSummary(p, root));
}

/** 按 id（相对 projectsRoot）或绝对路径取单工程摘要；越界/不存在返回 null */
export function getProject(id, {projectsRoot = defaultProjectsRoot()} = {}) {
  const root = path.resolve(projectsRoot);
  if (typeof id !== 'string' || !id) return null;
  const abs = path.resolve(root, id);
  if (abs !== root && !abs.startsWith(root + path.sep)) return null;
  if (!isProjectDir(abs)) return null;
  return projectSummary(abs, root);
}

export const PROJECT_STAGE_NAMES = [...STAGE_ORDER];
export {SCENE_MANIFEST};
