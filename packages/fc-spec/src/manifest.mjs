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
