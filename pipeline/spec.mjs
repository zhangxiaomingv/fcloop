// FC Pipeline v2 — spec.json 读取 / 校验 / 默认值
import path from 'node:path';
import {readJson, exists, log, warn} from './common.mjs';
import {planBeats} from './planner.mjs';
import {SPEC_VERSION} from './kit.mjs';

/** 与 src/scenes.tsx 的 SCENE_REGISTRY 一一对应 */
export const SCENE_NAMES = ['HookText', 'PointsImage', 'Quote', 'Cta', 'Checklist', 'StatNumber', 'Compare', 'Recap', 'Chapter', 'Broll', 'HTitle', 'HPoints', 'HCode', 'HChart', 'HQuote', 'HCta'];

export const DEFAULT_TRANSITIONS = ['push-left', 'zoom', 'whip', 'fade'];

/** 可选主题（与 src/themes/*.ts 对应） */
export const THEME_NAMES = ['dark', 'paper', 'violet', 'gold'];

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

function mergeDeep(base, over) {
  if (Array.isArray(base) || Array.isArray(over)) return over ?? base;
  if (base && typeof base === 'object' && over && typeof over === 'object') {
    const out = {...base};
    for (const k of Object.keys(over)) out[k] = k in base ? mergeDeep(base[k], over[k]) : over[k];
    return out;
  }
  return over === undefined ? base : over;
}

/** 读 scripts/spec.json 并用默认值补齐 */
export function loadSpec(root, {quiet = false} = {}) {
  const file = path.join(root, 'scripts', 'spec.json');
  if (!exists(file)) throw new Error(`缺少 ${file} —— 运行 fc new <dir> 生成模板，或补写声明式 spec`);
  const raw = readJson(file);
  if (raw.specVersion === undefined) throw new Error(`${file} 缺少 specVersion（当前规范 v${SPEC_VERSION}）—— 运行 fcx pin <project> 补齐或手动加 "specVersion": ${SPEC_VERSION}`);
  if (raw.specVersion !== SPEC_VERSION) throw new Error(`${file} specVersion=${raw.specVersion}，当前 kit 只支持 v${SPEC_VERSION}；请迁移后再出片`);
  const spec = mergeDeep(defaultSpec(), raw);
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
  spec.beats = planBeats(mapped);
  const autoN = spec.beats.filter((b) => b.autoPlanned).length;
  const errs = validateSpec(spec);
  if (errs.length) throw new Error('spec.json 校验失败:\n  - ' + errs.join('\n  - '));
  if (!quiet) log(`spec: ${spec.meta.title} · ${spec.beats.length} beats · theme=${spec.meta.theme} · scenes: ${[...new Set(spec.beats.map((b) => b.scene))].join('/')}${autoN ? `（自动规划 ${autoN} 个）` : ''}`);
  return spec;
}

export function validateSpec(spec) {
  const errs = [];
  if (spec.specVersion !== SPEC_VERSION) errs.push(`specVersion 必须为 ${SPEC_VERSION}（实际 ${spec.specVersion}）`);
  if (!spec.beats.length) errs.push('beats 为空');
  const ids = new Set();
  spec.beats.forEach((b, i) => {
    const tag = `beats[${i}](${b.id})`;
    if (ids.has(b.id)) errs.push(`${tag} id 重复`);
    ids.add(b.id);
    if (!SCENE_NAMES.includes(b.scene)) errs.push(`${tag} 未知场景 "${b.scene}"，可选: ${SCENE_NAMES.join(', ')}`);
    if (!b.text || !b.text.trim()) errs.push(`${tag} text 为空`);
    if (b.transition && b.transition !== 'none' && !['push-left', 'push-right', 'push-up', 'zoom', 'whip', 'wipe', 'fade'].includes(b.transition)) errs.push(`${tag} 未知转场 "${b.transition}"`);
  });
  if (!THEME_NAMES.includes(spec.meta?.theme || 'dark')) errs.push(`未知主题 "${spec.meta?.theme}"，可选: ${THEME_NAMES.join(', ')}`);
  const disc = spec.meta?.disclosure;
  if (disc !== undefined) {
    if (!disc || typeof disc !== 'object' || Array.isArray(disc)) errs.push('meta.disclosure 必须是 {marketing: bool, ai: bool}');
    else for (const k of Object.keys(disc)) if (!['marketing', 'ai'].includes(k)) errs.push(`meta.disclosure 未知字段 "${k}"（只支持 marketing / ai）`);
  }
  const t = spec.timing;
  if (!(t.fps > 0)) errs.push('timing.fps 非法');
  if (!(t.maxUnits > 4)) errs.push('timing.maxUnits 过小');
  const em = spec.captions?.emphasis || [];
  if (!Array.isArray(em)) errs.push('captions.emphasis 必须是数组');
  return errs;
}

/** 兼容：由旧 vo_spec.json 生成最小 beats（fc migrate 用） */
export function beatsFromVoSpec(voSpec) {
  return voSpec.map((it) => ({id: it.beat, scene: 'HookText', text: it.text}));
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
