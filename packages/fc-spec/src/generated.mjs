// 动态生成组件（gen.*）在 spec 层的登记约定：只读 scripts/generated-components.json（不碰源码/子进程）
import path from 'node:path';
import {exists, readJson} from './utils.mjs';

export const GEN_PREFIX = 'gen.';
export const GENERATED_ID_RE = /^gen\.[A-Za-z][A-Za-z0-9]*(?:[-_][A-Za-z0-9]+)*$/;
export const GENERATED_MANIFEST_REL = path.join('scripts', 'generated-components.json');
export const GENERATED_DIR_REL = path.join('src', 'generated');
export const GENERATED_REGISTRY_REL = path.join('src', 'generated', 'registry.tsx');

/** 读工程生成组件清单；无文件/坏文件返回 [] */
export function readGeneratedManifest(root) {
  const file = path.join(root, GENERATED_MANIFEST_REL);
  if (!exists(file)) return null;
  try {
    const m = readJson(file, null);
    if (!m || typeof m !== 'object' || !Array.isArray(m.components)) return null;
    return m;
  } catch {
    return null;
  }
}

export function readGeneratedDefs(root) {
  const m = readGeneratedManifest(root);
  return m ? m.components.filter((c) => c && typeof c.id === 'string') : [];
}

/** 数组/映射 → {id: def} */
export function generatedMap(defs) {
  if (!defs) return {};
  if (Array.isArray(defs)) {
    const out = {};
    for (const d of defs) if (d && typeof d.id === 'string') out[d.id] = d;
    return out;
  }
  return defs;
}

/** gen.* 能否作为画面组件：存在且未降级（active） */
export function isGeneratedActive(def) {
  return !!def && (def.status === undefined || def.status === 'active') && !def.degraded;
}
