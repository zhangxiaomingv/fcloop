// 场景/主题/转场注册表唯一来源：packages/fc-scenes/manifest.json
// 可用 FC_SCENES_MANIFEST 覆盖（测试或独立分发时）
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {readJson} from './utils.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
export const MANIFEST_FILE = process.env.FC_SCENES_MANIFEST || path.resolve(HERE, '..', '..', 'fc-scenes', 'manifest.json');

export const SCENE_MANIFEST = readJson(MANIFEST_FILE, null);
if (!SCENE_MANIFEST || !Array.isArray(SCENE_MANIFEST.scenes)) throw new Error(`fc-scenes manifest 缺失或格式错误: ${MANIFEST_FILE}`);

export const SCENES = SCENE_MANIFEST.scenes;
export const SCENE_NAMES = SCENES.map((s) => s.name);
export const VERTICAL_SCENES = SCENES.filter((s) => s.orientation === 'vertical').map((s) => s.name);
export const HORIZONTAL_SCENES = SCENES.filter((s) => s.orientation === 'horizontal').map((s) => s.name);
export const SCENE_BY_NAME = Object.fromEntries(SCENES.map((s) => [s.name, s]));
export const THEME_NAMES = [...SCENE_MANIFEST.themes];
export const TRANSITION_NAMES = [...SCENE_MANIFEST.transitions];
export const DEFAULT_TRANSITIONS = [...SCENE_MANIFEST.defaultTransitions];
export const AUTO_INFER = [...(SCENE_MANIFEST.autoInfer || [])];
export const FALLBACK_SCENE = SCENE_MANIFEST.fallbackScene || 'HookText';

// manifest 自检：每个主动规划规则引用的场景必须存在
for (const r of AUTO_INFER) {
  if (!SCENE_BY_NAME[r.scene]) throw new Error(`fc-scenes manifest autoInfer 引用了未知场景 "${r.scene}" (${MANIFEST_FILE})`);
}
if (new Set(SCENE_NAMES).size !== SCENE_NAMES.length) throw new Error(`fc-scenes manifest 场景名重复 (${MANIFEST_FILE})`);

// ---------- v3 组件注册表（唯一来源 packages/fc-scenes/registry.json；可用 FC_SCENES_REGISTRY 覆盖） ----------
export const REGISTRY_FILE = process.env.FC_SCENES_REGISTRY || path.resolve(HERE, '..', '..', 'fc-scenes', 'registry.json');
export const COMPONENT_REGISTRY = readJson(REGISTRY_FILE, null);
if (!COMPONENT_REGISTRY || !Array.isArray(COMPONENT_REGISTRY.components)) throw new Error(`fc-scenes registry 缺失或格式错误: ${REGISTRY_FILE}`);
export const COMPONENTS = COMPONENT_REGISTRY.components;
export const COMPONENT_BY_ID = Object.fromEntries(COMPONENTS.map((c) => [c.id, c]));
export const COMPONENT_IDS = COMPONENTS.map((c) => c.id);
export const LAYOUT_PRESETS = COMPONENT_REGISTRY.layouts?.presets || {};
export const LAYOUT_AREAS = COMPONENT_REGISTRY.layouts?.areas || {};
export const MOTION_IN = [...(COMPONENT_REGISTRY.motion?.in || [])];
export const MOTION_OUT = [...(COMPONENT_REGISTRY.motion?.out || [])];
export const ASSET_KINDS = [...(COMPONENT_REGISTRY.assets?.kinds || [])];
export const ASSET_ROLES = [...(COMPONENT_REGISTRY.assets?.roles || [])];
export const AI_MEDIA_ALLOWED_ROLES = [...(COMPONENT_REGISTRY.assets?.aiMediaAllowedRoles || [])];
export const LEGACY_PREFIX = COMPONENT_REGISTRY.legacyPrefix || 'legacy.';
export const REGISTRY_THEMES = [...(COMPONENT_REGISTRY.themes || THEME_NAMES)];
export const REGISTRY_TRANSITIONS = [...(COMPONENT_REGISTRY.transitions || TRANSITION_NAMES)];

for (const c of COMPONENTS) {
  if (!c || typeof c.id !== 'string' || !c.id) throw new Error(`fc-scenes registry 组件缺少 id (${REGISTRY_FILE})`);
  if (!c.propsSchema || typeof c.propsSchema !== 'object') throw new Error(`fc-scenes registry 组件 ${c.id} 缺少 propsSchema`);
}
if (new Set(COMPONENT_IDS).size !== COMPONENT_IDS.length) throw new Error(`fc-scenes registry 组件 id 重复 (${REGISTRY_FILE})`);
