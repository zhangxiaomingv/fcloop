// FC 协议包 fc-spec — spec.json 读取 / 校验 / 默认值 / 产物(artifact)校验
// 零依赖：不 import fc-core；场景/主题/转场列表来自 packages/fc-scenes/manifest.json
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {readJson, exists, log, warn} from './utils.mjs';
import {planBeats} from './planner.mjs';
import {
  SCENE_MANIFEST,
  SCENE_NAMES,
  SCENES,
  VERTICAL_SCENES,
  HORIZONTAL_SCENES,
  SCENE_BY_NAME,
  THEME_NAMES,
  TRANSITION_NAMES,
  DEFAULT_TRANSITIONS,
  REGISTRY_FILE,
  COMPONENT_REGISTRY,
  COMPONENTS,
  COMPONENT_BY_ID,
  COMPONENT_IDS,
  LAYOUT_PRESETS,
  LAYOUT_AREAS,
  MOTION_IN,
  MOTION_OUT,
  ASSET_KINDS,
  ASSET_ROLES,
  AI_MEDIA_ALLOWED_ROLES,
  LEGACY_PREFIX,
  REGISTRY_THEMES,
  REGISTRY_TRANSITIONS,
} from './manifest.mjs';
import {loadSchema, validateSchema, assertSchema, SCHEMA_DIR} from './schema.mjs';
import {QUALITY_PROFILES, QUALITY_PROFILE_IDS, DEFAULT_QUALITY_PROFILE, normalizeQualityProfile, resolveQualityProfile} from './quality.mjs';
import {V4_VERSION, compileV4, isV4Spec} from './v4.mjs';
import {GEN_PREFIX, generatedMap, isGeneratedActive, readGeneratedDefs} from './generated.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
export const SPEC_META = readJson(path.resolve(HERE, '..', 'spec-meta.json'));
export const SPEC_VERSION = SPEC_META.specVersion;
export const V3_VERSION = 3;
export const ARTIFACT_VERSION = SPEC_META.artifactVersion;
export const SUPPORTED_SPEC_VERSIONS = [...SPEC_META.supportedSpecVersions];

export {
  SCENE_MANIFEST,
  SCENE_NAMES,
  SCENES,
  VERTICAL_SCENES,
  HORIZONTAL_SCENES,
  SCENE_BY_NAME,
  THEME_NAMES,
  TRANSITION_NAMES,
  DEFAULT_TRANSITIONS,
  REGISTRY_FILE,
  COMPONENT_REGISTRY,
  COMPONENTS,
  COMPONENT_BY_ID,
  COMPONENT_IDS,
  LAYOUT_PRESETS,
  LAYOUT_AREAS,
  MOTION_IN,
  MOTION_OUT,
  ASSET_KINDS,
  ASSET_ROLES,
  AI_MEDIA_ALLOWED_ROLES,
  LEGACY_PREFIX,
  REGISTRY_THEMES,
  REGISTRY_TRANSITIONS,
  loadSchema,
  validateSchema,
  assertSchema,
  SCHEMA_DIR,
};

export {QUALITY_PROFILES, QUALITY_PROFILE_IDS, DEFAULT_QUALITY_PROFILE, normalizeQualityProfile, resolveQualityProfile} from './quality.mjs';
export {V4_VERSION, compileV4, isV4Spec} from './v4.mjs';
export {GEN_PREFIX, GENERATED_ID_RE, GENERATED_MANIFEST_REL, GENERATED_DIR_REL, GENERATED_REGISTRY_REL, readGeneratedManifest, readGeneratedDefs, generatedMap, isGeneratedActive} from './generated.mjs';

export const SPEC_SCHEMA_V2 = loadSchema('spec.v2.schema.json');
export const SPEC_SCHEMA_V3 = loadSchema('spec.v3.schema.json');
export const SPEC_SCHEMA_V4 = loadSchema('spec.v4.schema.json');
export const SPEC_SCHEMA_V1 = loadSchema('spec.v1.schema.json');
export const ARTIFACT_SCHEMA_V1 = loadSchema('artifact.v1.schema.json');

export function defaultSpec() {
  return {
    specVersion: SPEC_VERSION,
    meta: {
      title: '未命名作品',
      slug: 'fc-video',
      deliverName: 'fcloop_未命名作品',
      category: '观点',
      tag: 'fcloop',
      brand: {name: 'fcloop', tagline: '自媒体内容生产系统', footer: '抖音搜索「fcloop」· 看更多'},
      voice: 'zh-CN-YunjianNeural',
      rate: '+12%',
      ttsProvider: 'edge',
      theme: 'dark',
      // 抖音合规标识：marketing=含品牌/引导（画面常驻「含营销信息」）；ai=AI 生成内容（画面常驻「AI 生成」）
      disclosure: {marketing: true, ai: false},
      cover: {
        title: '未命名作品',
        lines: [{text: '第一行标题', size: 150}, {text: '第二行标题', size: 150}, {text: '强调词', hl: '强调', size: 118}],
        footerA: '没有作品，就没有你 ——',
        footerB: '你的作品，就是你',
        footerSub: '抖音搜索「fcloop」',
      },
    },
    timing: {fps: 30, width: 1080, height: 1920, lead: 0.3, gap: 0.12, tail: 1.2, maxUnits: 11, maxChars: 13, maxLines: 2, holdMax: 3.6, trFrames: 8},
    captions: {emphasis: [], maxChars: 13, maxLines: 2},
    audio: {bgm: {file: 'audio/bgm.m4a', speak: 0.14, idle: 0.26, fadeIn: 1.0, fadeOut: 2.2}, sfxAuto: true, transitionSfx: 'sfx/whoosh-short.mp3', transitionVol: 0.5},
    assets: {images: {}},
    beats: [],
  };
}

export function mergeDeep(base, over) {
  if (Array.isArray(base) || Array.isArray(over)) return over ?? base;
  if (base && typeof base === 'object' && over && typeof over === 'object') {
    const out = {...base};
    for (const k of Object.keys(over)) out[k] = k in base ? mergeDeep(base[k], over[k]) : over[k];
    return out;
  }
  return over === undefined ? base : over;
}

export function defaultSpecV3() {
  const s = defaultSpec();
  s.specVersion = V3_VERSION;
  s.meta.brand = {name: '', tagline: '', footer: ''};
  s.meta.orientation = 'vertical';
  s.pipeline = {engine: 'v3'};
  return s;
}

export const isV3Spec = (spec) => !!spec && spec.specVersion === V3_VERSION;

/** v3 visual 归一：layout 字符串→{preset}，motion 字符串→{in}，props 合并组件默认值（含 gen.* 生成组件默认值） */
function normalizeVisual(v, genMap = {}) {
  if (!v || typeof v !== 'object' || Array.isArray(v)) return v;
  const out = {...v};
  const comp = COMPONENT_BY_ID[v.component] || (isGeneratedActive(genMap[v.component]) ? genMap[v.component] : null);
  if (typeof out.layout === 'string') out.layout = {preset: out.layout};
  if (typeof out.motion === 'string') out.motion = {in: out.motion};
  const props = {...(comp?.defaults || {}), ...(v.props || {})};
  out.props = props;
  return out;
}

function normalizeV3Beat(b, i, genMap = {}) {
  const base = {
    id: b.id || `b${i + 1}`,
    text: b.text || '',
    transition: b.transition,
    ...(b.voice ? {voice: b.voice} : {}),
    ...(b.rate ? {rate: b.rate} : {}),
    ...(b.provider ? {provider: b.provider} : {}),
    ...(b.tts ? {tts: b.tts} : {}),
    ...(b.lang ? {lang: b.lang} : {}),
    ...(b.sfx ? {sfx: b.sfx} : {}),
    ...(b.duration !== undefined ? {duration: b.duration} : {}),
    ...(b.version !== undefined ? {version: b.version} : {}),
    ...(b.locked !== undefined ? {locked: b.locked} : {}),
    ...(b.source ? {source: b.source} : {}),
    ...(b.assets ? {assets: b.assets} : {}),
  };
  if (b.visual) {
    const visual = normalizeVisual(b.visual, genMap);
    return {...base, visual, scene: visual.component};
  }
  // 兼容 v2 场景 beat 混写
  return {...base, scene: b.scene || 'auto', props: b.props || {}};
}

/** fcloop 内置 BGM 曲库（packages/fc-assets/assets/audio/bgm/<mood>.m4a） */
export const FCLOOP_BGM_MOODS = ['calm', 'focus', 'warm', 'upbeat', 'tech'];

export function fcloopBgmTrack(seed) {
  const s = String(seed || '');
  let h = 0x811c9dc5;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 0x01000193) >>> 0;
  }
  return `audio/bgm/${FCLOOP_BGM_MOODS[h % FCLOOP_BGM_MOODS.length]}.m4a`;
}

/** 解析 audio.bgm：mood 简写、fcloop 主题按 slug/title 稳定挑曲；显式 file 优先 */
function resolveBgm(spec, raw, ver) {
  const A = spec.audio;
  if (!A || !A.bgm || typeof A.bgm !== 'object') return;
  const mood = A.bgm.mood;
  if (mood !== undefined) {
    delete A.bgm.mood;
    if (mood === false) {
      A.bgm.file = false;
      return;
    }
    if (!FCLOOP_BGM_MOODS.includes(mood)) throw new Error(`audio.bgm.mood="${mood}" 未知，可选: ${FCLOOP_BGM_MOODS.join(', ')}`);
    A.bgm.file = `audio/bgm/${mood}.m4a`;
    return;
  }
  if (ver === V3_VERSION) return;
  if (raw.audio?.bgm?.file !== undefined) return;
  if (spec.meta?.theme !== 'fcloop') return;
  A.bgm.file = fcloopBgmTrack(`${spec.meta.slug || ''}|${spec.meta.title || ''}`);
}

/**
 * 把任意 spec 原始对象补齐默认值并做字段归一（v2 会 + 场景规划）
 * 返回带 autoPlanned 标记的 spec（落盘前用 stripInternal 清理）
 */
export function materializeSpec(raw, {plan = true, generated = null} = {}) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) throw new Error('spec 必须是 JSON 对象（数组形态是 v1 旧 vo_spec，请先 fc spec migrate）');
  const ver = raw.specVersion ?? SPEC_VERSION;
  const spec = mergeDeep(ver === V3_VERSION ? defaultSpecV3() : defaultSpec(), raw);
  spec.specVersion = ver;
  resolveBgm(spec, raw, ver);
  // 字段级归一：captions.maxChars 优先，其次 timing.maxChars
  spec.captions.maxChars = raw.captions?.maxChars ?? spec.timing.maxChars;
  spec.captions.maxLines = raw.captions?.maxLines ?? spec.timing.maxLines;
  if (ver === V3_VERSION) {
    const genMap = generatedMap(generated);
    spec.beats = (raw.beats || []).map((b, i) => normalizeV3Beat(b, i, genMap));
    return spec;
  }
  const mapped = (raw.beats || []).map((b, i) => ({
    id: b.id || `b${i + 1}`,
    scene: b.scene || 'auto',
    text: b.text || '',
    props: b.props || {},
    transition: b.transition,
    ...(b.voice ? {voice: b.voice} : {}),
    ...(b.rate ? {rate: b.rate} : {}),
    ...(b.provider ? {provider: b.provider} : {}),
    ...(b.tts ? {tts: b.tts} : {}),
    ...(b.lang ? {lang: b.lang} : {}),
    ...(b.sfx ? {sfx: b.sfx} : {}),
  }));
  spec.beats = plan ? planBeats(mapped) : mapped;
  return spec;
}

/** 清理内部字段（autoPlanned），得到可落盘的干净 spec */
export function stripInternal(spec) {
  return {...spec, beats: spec.beats.map(({autoPlanned, ...b}) => b)};
}

/** 读 scripts/spec.json 并用默认值补齐（支持 v2 / v3） */
export function loadSpec(root, {quiet = false} = {}) {
  const file = path.join(root, 'scripts', 'spec.json');
  if (!exists(file)) throw new Error(`缺少 ${file} —— 运行 fc new <dir> 生成模板，或补写声明式 spec`);
  const raw = readJson(file);
  if (Array.isArray(raw)) throw new Error(`${file} 是旧 v1 vo_spec 数组格式 —— 运行 fc spec migrate ${root} 转为 v${SPEC_VERSION}`);
  if (raw.specVersion === undefined) throw new Error(`${file} 缺少 specVersion（当前规范 v${SPEC_VERSION}）—— 运行 fcx pin <project> 补齐或手动加 "specVersion": ${SPEC_VERSION}`);
  if (![SPEC_VERSION, V3_VERSION, V4_VERSION].includes(raw.specVersion)) throw new Error(`${file} specVersion=${raw.specVersion}，当前 kit 只支持 v${SPEC_VERSION} / v${V3_VERSION} / v${V4_VERSION}；请迁移后再出片`);
  const generated = readGeneratedDefs(root);
  let input = raw;
  if (raw.specVersion === V4_VERSION) {
    const v4Errs = validateSpec(raw, {generated});
    if (v4Errs.length) throw new Error('spec.json 校验失败:\n  - ' + v4Errs.join('\n  - '));
    input = compileV4(raw);
  }
  const spec = materializeSpec(input, {generated});
  const autoN = spec.beats.filter((b) => b.autoPlanned).length;
  const errs = validateSpec(spec, {generated});
  if (errs.length) throw new Error('spec.json 校验失败:\n  - ' + errs.join('\n  - '));
  if (!quiet) log(`spec: ${spec.meta.title} · ${spec.beats.length} beats · ${raw.specVersion === V4_VERSION ? 'v4→v3 编译' : `v${spec.specVersion}`} · theme=${spec.meta.theme} · scenes: ${[...new Set(spec.beats.map((b) => b.scene))].join('/')}${autoN ? `（自动规划 ${autoN} 个）` : ''}`);
  return spec;
}

/**
 * 校验 spec（默认先跑 JSON Schema 再跑语义规则）
 * @param {object} spec 已补齐默认值且场景已规划（loadSpec / materializeSpec 的产物）
 * @param {{schema?: boolean}} opts
 * @returns {string[]} 错误列表
 */
function validateLayout(layout, at) {
  if (layout === undefined) return [];
  if (typeof layout === 'string') return LAYOUT_PRESETS[layout] ? [] : [`${at} 未知布局 "${layout}"，可选: ${Object.keys(LAYOUT_PRESETS).join(', ')}`];
  if (!layout || typeof layout !== 'object' || Array.isArray(layout)) return [`${at} 必须是预设名或对象`];
  const errs = [];
  if (layout.preset !== undefined && !LAYOUT_PRESETS[layout.preset]) errs.push(`${at}.preset 未知 "${layout.preset}"，可选: ${Object.keys(LAYOUT_PRESETS).join(', ')}`);
  if (layout.align !== undefined && !['left', 'center', 'right'].includes(layout.align)) errs.push(`${at}.align 必须是 left|center|right（实际 ${JSON.stringify(layout.align)}）`);
  if (layout.anchor !== undefined && !['top', 'center', 'bottom'].includes(layout.anchor)) errs.push(`${at}.anchor 必须是 top|center|bottom（实际 ${JSON.stringify(layout.anchor)}）`);
  for (const k of ['x', 'y', 'w', 'h']) {
    if (layout[k] !== undefined && (typeof layout[k] !== 'number' || layout[k] < 0 || layout[k] > 1)) errs.push(`${at}.${k} 必须是 0..1 的数字`);
  }
  const base = LAYOUT_PRESETS[layout.preset] || {x: 0, y: 0, w: 1, h: 1};
  const x = layout.x ?? base.x;
  const y = layout.y ?? base.y;
  const w = layout.w ?? base.w;
  const h = layout.h ?? base.h;
  if (typeof w === 'number' && typeof h === 'number') {
    if (w <= 0 || h <= 0) errs.push(`${at} 宽高必须 > 0`);
    if (typeof x === 'number' && typeof y === 'number' && (x + w > 1.0001 || y + h > 1.0001)) errs.push(`${at} 超出内容区（x+w=${(x + w).toFixed(2)}, y+h=${(y + h).toFixed(2)} 应 ≤ 1）`);
  }
  return errs;
}

function validateMotion(m, at) {
  if (m === undefined) return [];
  if (typeof m === 'string') return MOTION_IN.includes(m) ? [] : [`${at} 未知入场动效 "${m}"，可选: ${MOTION_IN.join(', ')}`];
  if (!m || typeof m !== 'object' || Array.isArray(m)) return [`${at} 必须是动效名或对象`];
  const errs = [];
  if (m.in !== undefined && !MOTION_IN.includes(m.in)) errs.push(`${at}.in 未知 "${m.in}"，可选: ${MOTION_IN.join(', ')}`);
  if (m.out !== undefined && !MOTION_OUT.includes(m.out)) errs.push(`${at}.out 未知 "${m.out}"，可选: ${MOTION_OUT.join(', ')}`);
  for (const k of ['dur', 'outDur', 'delay', 'stagger']) {
    if (m[k] !== undefined && (typeof m[k] !== 'number' || m[k] < 0 || m[k] > 5)) errs.push(`${at}.${k} 必须是 0..5 的数字`);
  }
  return errs;
}

function specOrientation(spec) {
  const meta = spec.meta || {};
  if (meta.orientation === 'horizontal') return 'horizontal';
  if (meta.orientation === 'vertical') return 'vertical';
  return (spec.timing?.width || 0) > (spec.timing?.height || 0) ? 'horizontal' : 'vertical';
}

function validateV3Beats(spec, label = 'beats', genMap = {}) {
  const errs = [];
  const orient = specOrientation(spec);
  const ids = new Set();
  spec.beats.forEach((b, i) => {
    const tag = `${label}[${i}](${b.id})`;
    if (ids.has(b.id)) errs.push(`${tag} id 重复`);
    ids.add(b.id);
    if (!b.text || !String(b.text).trim()) errs.push(`${tag} text 为空`);
    if (b.transition && b.transition !== 'none' && !REGISTRY_TRANSITIONS.includes(b.transition)) errs.push(`${tag} 未知转场 "${b.transition}"，可选: ${REGISTRY_TRANSITIONS.join(', ')}`);
    if (b.duration !== undefined && !(b.duration > 0)) errs.push(`${tag} duration 必须 > 0`);
    const v = b.visual;
    if (!v) {
      // 兼容 v2 场景混写
      const sc = SCENE_BY_NAME[b.scene];
      if (!sc) errs.push(`${tag} 既无 visual 也不是已知 v2 场景 "${b.scene}"`);
      else if (sc.propsSchema && b.props !== undefined) errs.push(...validateSchema(sc.propsSchema, b.props, {path: [label, i, 'props']}));
      return;
    }
    if (!v.component || typeof v.component !== 'string') { errs.push(`${tag}.visual.component 缺失`); return; }
    const compId = v.component;
    if (compId.startsWith(LEGACY_PREFIX)) {
      const name = compId.slice(LEGACY_PREFIX.length);
      const sc = SCENE_BY_NAME[name];
      if (!sc) { errs.push(`${tag} 未知 legacy 场景 "${name}"，可选: ${SCENE_NAMES.join(', ')}`); return; }
      if (sc.orientation && sc.orientation !== orient) errs.push(`${tag} ${compId} 是 ${sc.orientation} 场景，与当前画布 ${orient} 不符`);
      if (v.props !== undefined) errs.push(...validateSchema(sc.propsSchema || {type: 'object'}, v.props, {path: [label, i, 'visual', 'props']}));
      return;
    }
    const isGen = compId.startsWith(GEN_PREFIX);
    if (isGen) {
      const def = genMap[compId];
      if (!def) { errs.push(`${tag} 未知生成组件 "${compId}"（未在 scripts/generated-components.json 登记）`); return; }
      if (isGeneratedActive(def)) {
        // 生成组件的 defaults 先补位再按 propsSchema 校验（与 materializeSpec 合并语义一致）
        const props = {...(def.defaults || {}), ...(v.props || {})};
        if (def.propsSchema) errs.push(...validateSchema(def.propsSchema, props, {path: [label, i, 'visual', 'props']}));
      }
      // 已降级（status=degraded）：渲染期确定性回落 text.quote 并写 degraded 记录，不阻断校验
    } else {
      const comp = COMPONENT_BY_ID[compId];
      if (!comp) { errs.push(`${tag} 未知组件 "${compId}"，可选: ${COMPONENT_IDS.join(', ')}`); return; }
      if (Array.isArray(comp.orientation) && !comp.orientation.includes(orient)) errs.push(`${tag} 组件 ${compId} 不支持 ${orient} 画布`);
      const props = v.props || {};
      errs.push(...validateSchema(comp.propsSchema, props, {path: [label, i, 'visual', 'props']}));
      const needs = comp.requiresAssets || [];
      if (needs.includes('image') && !props.asset && !props.src) errs.push(`${tag} ${compId} 需要 props.asset 或 props.src`);
      if (needs.includes('screenshot') && !props.asset && !props.img && !props.src) errs.push(`${tag} ${compId} 需要 props.asset / props.img / props.src`);
      if (needs.includes('video') && !props.asset && !props.src) errs.push(`${tag} ${compId} 需要 props.asset 或 props.src`);
      if (props.asset && !(Array.isArray(b.assets) && b.assets.some((a) => a && a.id === props.asset))) {
        errs.push(`${tag} props.asset="${props.asset}" 未在 beat.assets 中声明`);
      }
    }
    errs.push(...validateLayout(v.layout, `${label}[${i}].visual.layout`));
    errs.push(...validateMotion(v.motion, `${label}[${i}].visual.motion`));
    if (Array.isArray(b.assets)) {
      const localIds = new Set();
      for (const [j, a] of b.assets.entries()) {
        const at = `${label}[${i}].assets[${j}]`;
        if (!a || typeof a !== 'object') continue;
        if (localIds.has(a.id)) errs.push(`${at} 素材 id 重复 "${a.id}"`);
        localIds.add(a.id);
        if ((a.kind === 'ai_image' || a.kind === 'ai_video') && a.role === 'evidence') {
          errs.push(`${at} ${a.kind} 不能作 evidence（AI 生成素材只能作 ${AI_MEDIA_ALLOWED_ROLES.join('/')}）`);
        }
      }
    }
  });
  return errs;
}

export function validateSpec(spec, {schema = true, generated = null} = {}) {
  const v4 = isV4Spec(spec);
  const v3 = v4 || isV3Spec(spec);
  const errs = [];
  if (v4) {
    if (schema) errs.push(...validateSchema(SPEC_SCHEMA_V4, spec));
    if (spec.scenes !== undefined && !Array.isArray(spec.scenes)) errs.push('scenes 必须是数组');
  } else if (v3) {
    if (schema) errs.push(...validateSchema(SPEC_SCHEMA_V3, spec));
  } else {
    if (schema) errs.push(...validateSchema(SPEC_SCHEMA_V2, spec));
    if (spec.specVersion !== SPEC_VERSION) errs.push(`specVersion 必须为 ${SPEC_VERSION}（实际 ${spec.specVersion}）`);
  }
  // v4：scenes 与 v3 beats 同构；meta 缺失字段按 compileV4 的规则从导演层回落
  let work = spec;
  if (v4) {
    const vl = spec.visual_language && typeof spec.visual_language === 'object' ? spec.visual_language : {};
    const cd = spec.creative_direction && typeof spec.creative_direction === 'object' ? spec.creative_direction : {};
    const nl = spec.narrative && typeof spec.narrative === 'object' ? spec.narrative : {};
    const meta0 = spec.meta && typeof spec.meta === 'object' ? spec.meta : {};
    const meta = {...meta0};
    if (meta.theme === undefined && vl.theme) meta.theme = vl.theme;
    if (meta.structure === undefined && (nl.structure || cd.structure)) meta.structure = nl.structure || cd.structure;
    if (meta.title === undefined && cd.title) meta.title = cd.title;
    work = {...spec, meta, beats: Array.isArray(spec.scenes) ? spec.scenes : []};
  }
  if (!Array.isArray(work.beats) || !work.beats.length) {
    errs.push(v4 ? 'scenes 为空' : 'beats 为空');
    return errs;
  }
  const ids = new Set();
  if (v3) {
    errs.push(...validateV3Beats(work, v4 ? 'scenes' : 'beats', generatedMap(generated)));
  } else {
    spec.beats.forEach((b, i) => {
      const tag = `beats[${i}](${b.id})`;
      if (ids.has(b.id)) errs.push(`${tag} id 重复`);
      ids.add(b.id);
      const sc = SCENE_BY_NAME[b.scene];
      if (!sc) errs.push(`${tag} 未知场景 "${b.scene}"，可选: ${SCENE_NAMES.join(', ')}`);
      if (!b.text || !String(b.text).trim()) errs.push(`${tag} text 为空`);
      if (b.transition && b.transition !== 'none' && !TRANSITION_NAMES.includes(b.transition)) errs.push(`${tag} 未知转场 "${b.transition}"`);
      if (sc && sc.propsSchema && b.props !== undefined) errs.push(...validateSchema(sc.propsSchema, b.props, {path: ['beats', i, 'props']}));
    });
  }
  const themeNames = v3 ? REGISTRY_THEMES : THEME_NAMES;
  if (!themeNames.includes(work.meta?.theme || 'dark')) errs.push(`未知主题 "${work.meta?.theme}"，可选: ${themeNames.join(', ')}`);
  if (v4 && spec.visual_language?.theme !== undefined && !REGISTRY_THEMES.includes(spec.visual_language.theme)) errs.push(`visual_language.theme 未知主题 "${spec.visual_language.theme}"，可选: ${REGISTRY_THEMES.join(', ')}`);
  const disc = spec.meta?.disclosure;
  if (disc !== undefined) {
    if (!disc || typeof disc !== 'object' || Array.isArray(disc)) errs.push('meta.disclosure 必须是 {marketing: bool, ai: bool}');
    else for (const k of Object.keys(disc)) if (!['marketing', 'ai'].includes(k)) errs.push(`meta.disclosure 未知字段 "${k}"（只支持 marketing / ai）`);
  }
  const t = spec.timing || {};
  if (!(t.fps > 0)) errs.push('timing.fps 非法');
  if (!(t.maxUnits > 4)) errs.push('timing.maxUnits 过小');
  const em = spec.captions?.emphasis || [];
  if (!Array.isArray(em)) errs.push('captions.emphasis 必须是数组');
  const meta = work.meta || {};
  const STRUCTURES = ['opinion', 'debunk', 'case', 'pitfall', 'sop', 'data', 'counter'];
  if (meta.structure !== undefined && !STRUCTURES.includes(meta.structure)) {
    errs.push(`${v4 && spec.meta?.structure === undefined ? 'narrative.structure' : 'meta.structure'} 未知结构 "${meta.structure}"`);
  }
  if (meta.search !== undefined) {
    if (!meta.search || typeof meta.search !== 'object' || Array.isArray(meta.search)) errs.push('meta.search 必须是对象 {keyword,...}');
    else if (!meta.search.keyword || !String(meta.search.keyword).trim()) errs.push('meta.search.keyword 不能为空');
  }
  if (meta.save !== undefined) {
    if (!meta.save || typeof meta.save !== 'object' || Array.isArray(meta.save)) errs.push('meta.save 必须是对象 {reason}');
    else if (meta.save.reason !== undefined && !String(meta.save.reason).trim()) errs.push('meta.save.reason 不能为空串');
  }
  if (meta.series !== undefined) {
    if (!meta.series || typeof meta.series !== 'object' || Array.isArray(meta.series)) errs.push('meta.series 必须是对象');
    else {
      if (meta.series.episode !== undefined && !/^S\d{2}E\d{2}$/.test(String(meta.series.episode))) errs.push(`meta.series.episode 必须形如 S01E01（实际 "${meta.series.episode}"）`);
      if (meta.series.total !== undefined && !(meta.series.total > 0)) errs.push('meta.series.total 必须为正数');
    }
  }
  if (spec.quality_control !== undefined) {
    const qc = spec.quality_control;
    if (!qc || typeof qc !== 'object' || Array.isArray(qc)) errs.push('quality_control 必须是对象 {profile}');
    else if (qc.profile !== undefined) {
      try {
        normalizeQualityProfile(qc.profile);
      } catch (e) {
        errs.push(e.message);
      }
    }
  }
  if (meta.docreel !== undefined) errs.push(...validateDocReel(work, meta.docreel, ids));
  if (meta.search !== undefined || meta.save !== undefined || meta.series !== undefined) {
    const last = work.beats[work.beats.length - 1];
    const isSave = (b) => b.visual?.component === 'card.cta' || b.scene === 'SaveCard' || b.scene === 'HSaveCard';
    const want = v3 ? 'card.cta' : meta.orientation === 'horizontal' || (spec.width || 0) > (spec.height || 0) ? 'HSaveCard' : 'SaveCard';
    const hasSave = work.beats.some(isSave);
    if (!hasSave) errs.push(`声明了 meta.search/save/series 时必须有 ${want} 收藏终卡 beat`);
    if (last && !isSave(last)) errs.push(`收藏终卡（${want}）必须放在最后一个 beat（实际最后是 ${last.visual?.component || last.scene}）`);
  }
  return errs;
}

/** 文档流（doc-reel）分镜校验：meta.docreel = {chapters?, shots:[{type, from, to, fadeIn?, fadeOut?, props}]} */
export const DOCREEL_SHOT_TYPES = ['docStage', 'docTiles', 'docStat', 'docQuote', 'docTerminal', 'docSave'];
const DOCREEL_ANCHOR_RE = /^@([A-Za-z0-9_-]+)(\.end)?([+-]\d*\.?\d+)?$/;
function validateDocReel(spec, dr, ids) {
  const errs = [];
  const P = 'meta.docreel';
  const checkTime = (v, tag, {optional = false} = {}) => {
    if (v === undefined || v === null) {
      if (!optional) errs.push(`${tag} 缺失（秒数或锚点 "@beatId" / "@beatId.end" / "@end" ±偏移）`);
      return;
    }
    if (typeof v === 'number') {
      if (!Number.isFinite(v) || v < 0) errs.push(`${tag} 必须是非负秒数（实际 ${v}）`);
      return;
    }
    const m = DOCREEL_ANCHOR_RE.exec(String(v).trim());
    if (!m) {
      errs.push(`${tag} 锚点格式非法 "${v}"（示例: 1.5 或 "@hook" / "@hook+2.1" / "@expert.end" / "@end"）`);
      return;
    }
    if (m[1] !== 'end' && !ids.has(m[1])) errs.push(`${tag} 锚点引用了不存在的 beat "${m[1]}"`);
  };
  if (!dr || typeof dr !== 'object' || Array.isArray(dr)) return [`${P} 必须是对象 {chapters?, shots:[...]}`];
  const isH = spec.meta?.orientation === 'horizontal' || (spec.width || 0) > (spec.height || 0);
  if (isH) errs.push(`${P} 只支持竖屏（横屏请用 H* 场景）`);
  if (dr.chapters !== undefined) {
    if (!dr.chapters || typeof dr.chapters !== 'object' || Array.isArray(dr.chapters)) errs.push(`${P}.chapters 必须是 {beatId: 章节标签}`);
    else for (const [k, v] of Object.entries(dr.chapters)) {
      if (!ids.has(k)) errs.push(`${P}.chapters 的键 "${k}" 不是 beat id`);
      if (typeof v !== 'string') errs.push(`${P}.chapters["${k}"] 必须是字符串`);
    }
  }
  const shots = dr.shots;
  if (!Array.isArray(shots) || !shots.length) {
    errs.push(`${P}.shots 必须是非空数组`);
    return errs;
  }
  shots.forEach((s, i) => {
    const tag = `${P}.shots[${i}]`;
    if (!s || typeof s !== 'object' || Array.isArray(s)) {
      errs.push(`${tag} 必须是对象 {type, from, to, props}`);
      return;
    }
    if (!DOCREEL_SHOT_TYPES.includes(s.type)) errs.push(`${tag} 未知镜头类型 "${s.type}"，可选: ${DOCREEL_SHOT_TYPES.join(', ')}`);
    checkTime(s.from, `${tag}.from`);
    checkTime(s.to, `${tag}.to`);
    if (typeof s.from === 'number' && typeof s.to === 'number' && s.to <= s.from) errs.push(`${tag} to(${s.to}) 必须大于 from(${s.from})`);
    for (const k of ['fadeIn', 'fadeOut']) {
      if (s[k] !== undefined && (!(typeof s[k] === 'number') || s[k] < 0)) errs.push(`${tag}.${k} 必须是非负秒数`);
    }
    const p = s.props;
    if (!p || typeof p !== 'object' || Array.isArray(p)) {
      errs.push(`${tag}.props 必须是对象`);
      return;
    }
    // 递归检查所有 at/from/to 之外的时间字段（at/from 等）：shot 内时间字段统一命名 *At / at / countAt / markAt / outAt / inAt / pulseAt
    const walk = (obj, path) => {
      if (!obj || typeof obj !== 'object') return;
      if (Array.isArray(obj)) return obj.forEach((v, j) => walk(v, `${path}[${j}]`));
      for (const [k, v] of Object.entries(obj)) {
        if (k === 'at' || /At$/.test(k)) checkTime(v, `${path}.${k}`, {optional: true});
        else if (v && typeof v === 'object') walk(v, `${path}.${k}`);
      }
    };
    walk(p, `${tag}.props`);
    if (s.type === 'docStage') {
      if (!p.img || typeof p.img !== 'string') errs.push(`${tag}(docStage).props.img 必填（相对 public/ 的截图路径）`);
      if (p.iw !== undefined && !(p.iw > 0)) errs.push(`${tag}(docStage).props.iw 必须为正数`);
      if (p.ih !== undefined && !(p.ih > 0)) errs.push(`${tag}(docStage).props.ih 必须为正数`);
      if (p.camera !== undefined && !Array.isArray(p.camera)) errs.push(`${tag}(docStage).props.camera 必须是数组 [{at,x,y,s}]`);
    }
    if (s.type === 'docTiles') {
      if (!Array.isArray(p.tiles) || !p.tiles.length) errs.push(`${tag}(docTiles).props.tiles 必须是非空数组 [{num,label,at,left,top,color}]`);
      else p.tiles.forEach((t, j) => {
        if (typeof t?.at !== 'number' && typeof t?.at !== 'string') errs.push(`${tag}(docTiles).props.tiles[${j}].at 必填`);
      });
    }
    if (s.type === 'docStat') {
      if (typeof p.countAt !== 'number' && typeof p.countAt !== 'string') errs.push(`${tag}(docStat).props.countAt 必填`);
      if (typeof p.barsAt !== 'number' && typeof p.barsAt !== 'string') errs.push(`${tag}(docStat).props.barsAt 必填`);
      if (!Array.isArray(p.bars) || !p.bars.length) errs.push(`${tag}(docStat).props.bars 必须是非空数组（第一根固定基准，grow:true 的为成长柱）`);
    }
    if (s.type === 'docQuote') {
      if (!p.line1 || !p.line2hl) errs.push(`${tag}(docQuote).props.line1 / line2hl 必填`);
      if (p.line1At === undefined) errs.push(`${tag}(docQuote).props.line1At 必填`);
      if (p.line2At === undefined) errs.push(`${tag}(docQuote).props.line2At 必填`);
    }
    if (s.type === 'docTerminal') {
      if (!p.cmd || typeof p.cmd !== 'string') errs.push(`${tag}(docTerminal).props.cmd 必填`);
      if (p.cmdAt === undefined) errs.push(`${tag}(docTerminal).props.cmdAt 必填`);
      if (!Array.isArray(p.lines)) errs.push(`${tag}(docTerminal).props.lines 必须是数组 [{at,text}]`);
      if (!Array.isArray(p.stages) || !p.stages.length) errs.push(`${tag}(docTerminal).props.stages 必须是非空数组 [{label,at,hot?}]`);
    }
    if (s.type === 'docSave') {
      if (!p.headline || !p.big) errs.push(`${tag}(docSave).props.headline / big 必填`);
    }
  });
  return errs;
}

/** 校验 build 产物 data.generated.json 是否符合 artifact v1 协议 */
export function validateArtifact(data) {
  const errs = validateSchema(ARTIFACT_SCHEMA_V1, data);
  if (data && data.artifactVersion !== ARTIFACT_VERSION) errs.push(`artifactVersion 必须为 ${ARTIFACT_VERSION}（实际 ${data.artifactVersion}）`);
  if (data && Array.isArray(data.beats) && Array.isArray(data.captions)) {
    for (let i = 0; i < data.captions.length; i++) {
      const c = data.captions[i];
      if (c.end < c.start) errs.push(`$.captions[${i}]: end(${c.end}) < start(${c.start})`);
      if (c.beat !== undefined && !data.beats.some((b) => b.id === c.beat)) errs.push(`$.captions[${i}]: beat ${c.beat} 不在 beats id 中`);
    }
  }
  return errs;
}

export function assertArtifact(data) {
  const errs = validateArtifact(data);
  if (errs.length) throw new Error('artifact 校验失败（data.generated.json 不符合 artifact v' + ARTIFACT_VERSION + ' 协议）:\n  - ' + errs.join('\n  - '));
}

/** 兼容：由旧 vo_spec.json 生成最小 beats（migrate 用） */
export function beatsFromVoSpec(voSpec) {
  return voSpec.map((it) => ({id: it.beat, scene: 'HookText', text: it.text, ...(it.voice ? {voice: it.voice} : {}), ...(it.rate ? {rate: it.rate} : {})}));
}

export function warnSpec(spec) {
  const scenes = new Set(spec.beats.map((b) => b.scene));
  if (scenes.has('PointsImage')) {
    spec.beats.filter((b) => b.scene === 'PointsImage').forEach((b) => {
      if (!b.props?.items?.length) warn(`beat ${b.id}: PointsImage 缺少 props.items`);
      (b.props?.items || []).forEach((it, i) => {
        if (!it.kw) warn(`beat ${b.id} item ${i + 1} 缺少 kw（字幕对齐关键词），将按均分排期`);
      });
    });
  }
}
