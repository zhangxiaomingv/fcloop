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
} from './manifest.mjs';
import {loadSchema, validateSchema, assertSchema, SCHEMA_DIR} from './schema.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
export const SPEC_META = readJson(path.resolve(HERE, '..', 'spec-meta.json'));
export const SPEC_VERSION = SPEC_META.specVersion;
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
  loadSchema,
  validateSchema,
  assertSchema,
  SCHEMA_DIR,
};

export const SPEC_SCHEMA_V2 = loadSchema('spec.v2.schema.json');
export const SPEC_SCHEMA_V1 = loadSchema('spec.v1.schema.json');
export const ARTIFACT_SCHEMA_V1 = loadSchema('artifact.v1.schema.json');

export function defaultSpec() {
  return {
    specVersion: SPEC_VERSION,
    meta: {
      title: '未命名作品',
      slug: 'fc-video',
      deliverName: 'FC引擎_未命名作品',
      category: '观点',
      tag: 'FC引擎',
      brand: {name: 'FC引擎', tagline: '自动化内容生产引擎', footer: '抖音搜索「FC引擎」· 看更多'},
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
        footerSub: '抖音搜索「FC引擎」',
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

/**
 * 把任意 v2 spec 原始对象补齐默认值并做字段归一 + 场景规划（不校验、不落盘）
 * 返回带 autoPlanned 标记的 spec（落盘前用 stripInternal 清理）
 */
export function materializeSpec(raw, {plan = true} = {}) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) throw new Error('spec 必须是 JSON 对象（数组形态是 v1 旧 vo_spec，请先 fc spec migrate）');
  const spec = mergeDeep(defaultSpec(), raw);
  spec.specVersion = raw.specVersion ?? SPEC_VERSION;
  // 字段级归一：captions.maxChars 优先，其次 timing.maxChars
  spec.captions.maxChars = raw.captions?.maxChars ?? spec.timing.maxChars;
  spec.captions.maxLines = raw.captions?.maxLines ?? spec.timing.maxLines;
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

/** 读 scripts/spec.json 并用默认值补齐 */
export function loadSpec(root, {quiet = false} = {}) {
  const file = path.join(root, 'scripts', 'spec.json');
  if (!exists(file)) throw new Error(`缺少 ${file} —— 运行 fc new <dir> 生成模板，或补写声明式 spec`);
  const raw = readJson(file);
  if (Array.isArray(raw)) throw new Error(`${file} 是旧 v1 vo_spec 数组格式 —— 运行 fc spec migrate ${root} 转为 v${SPEC_VERSION}`);
  if (raw.specVersion === undefined) throw new Error(`${file} 缺少 specVersion（当前规范 v${SPEC_VERSION}）—— 运行 fcx pin <project> 补齐或手动加 "specVersion": ${SPEC_VERSION}`);
  if (raw.specVersion !== SPEC_VERSION) throw new Error(`${file} specVersion=${raw.specVersion}，当前 kit 只支持 v${SPEC_VERSION}；请迁移后再出片`);
  const spec = materializeSpec(raw);
  const autoN = spec.beats.filter((b) => b.autoPlanned).length;
  const errs = validateSpec(spec);
  if (errs.length) throw new Error('spec.json 校验失败:\n  - ' + errs.join('\n  - '));
  if (!quiet) log(`spec: ${spec.meta.title} · ${spec.beats.length} beats · theme=${spec.meta.theme} · scenes: ${[...new Set(spec.beats.map((b) => b.scene))].join('/')}${autoN ? `（自动规划 ${autoN} 个）` : ''}`);
  return spec;
}

/**
 * 校验 spec（默认先跑 JSON Schema 再跑语义规则）
 * @param {object} spec 已补齐默认值且场景已规划（loadSpec / materializeSpec 的产物）
 * @param {{schema?: boolean}} opts
 * @returns {string[]} 错误列表
 */
export function validateSpec(spec, {schema = true} = {}) {
  const errs = [];
  if (schema) errs.push(...validateSchema(SPEC_SCHEMA_V2, spec));
  if (spec.specVersion !== SPEC_VERSION) errs.push(`specVersion 必须为 ${SPEC_VERSION}（实际 ${spec.specVersion}）`);
  if (!Array.isArray(spec.beats) || !spec.beats.length) {
    errs.push('beats 为空');
    return errs;
  }
  const ids = new Set();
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
  if (!THEME_NAMES.includes(spec.meta?.theme || 'dark')) errs.push(`未知主题 "${spec.meta?.theme}"，可选: ${THEME_NAMES.join(', ')}`);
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
  const meta = spec.meta || {};
  if (meta.structure !== undefined && !['opinion', 'debunk', 'case', 'pitfall', 'sop', 'data', 'counter'].includes(meta.structure)) {
    errs.push(`meta.structure 未知结构 "${meta.structure}"`);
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
  if (meta.search !== undefined || meta.save !== undefined || meta.series !== undefined) {
    const last = spec.beats[spec.beats.length - 1];
    const want = meta.orientation === 'horizontal' || (spec.width || 0) > (spec.height || 0) ? 'HSaveCard' : 'SaveCard';
    const hasSave = spec.beats.some((b) => b.scene === 'SaveCard' || b.scene === 'HSaveCard');
    if (!hasSave) errs.push(`声明了 meta.search/save/series 时必须有 ${want} 收藏终卡 beat`);
    if (last && last.scene !== 'SaveCard' && last.scene !== 'HSaveCard') errs.push(`收藏终卡（${want}）必须放在最后一个 beat（实际最后是 ${last.scene}）`);
  }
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
