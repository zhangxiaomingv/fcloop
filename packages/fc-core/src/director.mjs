// FC AI Director（spec v4）：文章 → analyst → director v4（创意方向/叙事/视觉语言/分镜/动态组件请求）
// → 工程师生成 gen.* TSX → 同步降级/注册 → 确定性编译校验 → 写入 v4 工程
import fs from 'node:fs';
import path from 'node:path';
import {
  analystPrompt,
  normalizeAnalysis,
  buildV3Spec,
  v3RepairPrompt,
  renderPromptTemplate,
  KNOWLEDGE_DIR,
  ORIENTATIONS,
  componentCatalog,
} from '../../fc-brain/src/index.mjs';
import {
  COMPONENTS,
  LAYOUT_AREAS,
  LAYOUT_PRESETS,
  MOTION_IN,
  MOTION_OUT,
  REGISTRY_THEMES,
  REGISTRY_TRANSITIONS,
  resolveQualityProfile,
  validateSpec,
  generatedMap,
  readGeneratedDefs,
  GENERATED_ID_RE,
} from '../../fc-spec/src/index.mjs';
import {ARTICLE_DEFAULTS, callArticleLLM, extractJson, normalizePublish, checkPublish} from './article.mjs';
import {exists, ensureDir, readJson, writeJson} from '../pipeline/common.mjs';
import {scanGeneratedSource, syncGenerated} from '../pipeline/generated.mjs';
import {newProject} from './ops.mjs';
import {makeAttempt, writeAttempts} from './attempts.mjs';
import {resolveMediaLibrary, mediaLibraryPromptBlock, libraryDeclFor} from './media.mjs';

const KNOWLEDGE_DOMAINS = ['storytelling', 'cinematography', 'motion-design', 'visual-language', 'platform-guidelines'];
const ENGINEER_SYSTEM = '你是 FC Remotion 工程师。只输出一个可在 Remotion 中渲染的 TSX 源文件，不要 markdown 代码块，不要解释文字。';

/** v4 统一视觉基准：蓝色科技风（深蓝渐变底 + 玻璃卡片 + 白字 + 黄高亮 #FFE23A + 青 #37D5FF） */
export const V4_THEME = 'blue';
export const V4_PALETTE = {
  bg: '#041549',
  surface: 'rgba(255,255,255,0.10)',
  sand: 'rgba(255,255,255,0.16)',
  ink: '#FFFFFF',
  inkSoft: '#D6E4FF',
  muted: 'rgba(214,228,255,0.72)',
  accent: '#FFE23A',
  accentDeep: '#FFC61A',
  accentInk: '#37D5FF',
  accentSoft: 'rgba(55,213,255,0.16)',
  line: 'rgba(255,255,255,0.22)',
  contentBg: 'rgba(8,28,88,0.66)',
  contentSurface: 'rgba(255,255,255,0.10)',
  contentInk: '#FFFFFF',
  contentInkSoft: '#D6E4FF',
  contentAccent: '#FFE23A',
  note: '外框/横屏：深蓝渐变底（#07227E→#041549→#020B2B）+ 顶部蓝色光晕/光束/漂浮粒子 + 玻璃卡片（rgba(255,255,255,0.10) + 1.5px 半透明边）+ 白字 #FFFFFF + 青色辅助 #37D5FF + 黄高亮 #FFE23A，深色字压在亮色块上用 #06143F；竖屏中间内容区：16:9 深蓝玻璃卡片（圆角 28，青边），信息用亮字深底（#FFFFFF / #D6E4FF / 卡片 rgba(255,255,255,0.10) / 强调 #FFE23A / #37D5FF）；不要墨绿、不要白色底、不要紫色霓虹',
};

/** 五域知识库全文注入导演 prompt */
export function loadKnowledgeText() {
  return KNOWLEDGE_DOMAINS.map((d) => {
    const f = path.join(KNOWLEDGE_DIR, d, 'principles.md');
    return `### ${d}\n${exists(f) ? fs.readFileSync(f, 'utf8').trim() : ''}`;
  }).join('\n\n');
}

function layoutCatalogText() {
  return Object.entries(LAYOUT_PRESETS || {}).map(([k, v]) => `- ${k}: ${JSON.stringify(v)}`).join('\n');
}

/** 导演 v4 prompt：组件目录 + 五域知识库 + 质量档位 */
export function directorV4Prompt({article, analysis, orientation = 'vertical', source = '', title = '', profile = 'seo', industry = '', mediaLibrary = null} = {}) {
  const text = String(article || '').trim();
  if (!text) throw new Error('directorV4Prompt: 文章内容为空');
  const ori = orientation === 'horizontal' ? 'horizontal' : 'vertical';
  const conf = ORIENTATIONS[ori];
  const area = LAYOUT_AREAS[ori];
  const okComps = COMPONENTS.filter((c) => !c.orientation || c.orientation.includes(ori));
  return renderPromptTemplate('director-v4.md', {
    KNOWLEDGE: loadKnowledgeText() + (String(industry || '').trim() ? `\n\n${String(industry).trim()}` : ''),
    PROFILE: profile,
    THEMES: V4_THEME,
    DEFAULT_THEME: V4_THEME,
    TRANSITIONS: REGISTRY_TRANSITIONS.join(' | '),
    ORI: ori,
    COMP_COUNT: okComps.length,
    COMPONENT_CATALOG: componentCatalog(ori),
    MAIN_AREA: JSON.stringify(area.main),
    CANVAS_W: area.canvas.w,
    CANVAS_H: area.canvas.h,
    LAYOUT_CATALOG: layoutCatalogText(),
    MOTION_IN: MOTION_IN.join(', '),
    MOTION_OUT: MOTION_OUT.join(', '),
    MEDIA_LIBRARY: typeof mediaLibrary === 'string' && mediaLibrary.trim() ? mediaLibrary.trim() : mediaLibraryPromptBlock(mediaLibrary),
    ANALYSIS_JSON: JSON.stringify(analysis || {}, null, 1),
    ARTICLE: text,
  });
}

const asObj = (v) => (v && typeof v === 'object' && !Array.isArray(v) ? v : {});
const str = (v) => String(v ?? '').trim();
const arr = (v) => (Array.isArray(v) ? v : []);

/** 规范化导演给出的动态组件请求 */
export function normalizeGeneratedRequests(raw) {
  const list = Array.isArray(raw) ? raw : [];
  const out = [];
  const seen = new Set();
  for (const item of list) {
    if (!item || typeof item !== 'object') continue;
    const id = str(item.id);
    if (!GENERATED_ID_RE.test(id) || seen.has(id)) continue;
    seen.add(id);
    const name = id.slice(4);
    const schemaIn = asObj(item.propsSchema);
    const propsSchema = {
      ...schemaIn,
      type: 'object',
      additionalProperties: false,
      properties: asObj(schemaIn.properties),
      ...(Array.isArray(schemaIn.required) ? {required: schemaIn.required.map(String).filter((k) => Object.prototype.hasOwnProperty.call(asObj(schemaIn.properties), k))} : {}),
    };
    out.push({
      id,
      name,
      description: str(item.description || item.purpose || item.summary),
      propsSchema,
      defaults: asObj(item.defaults),
    });
  }
  return out;
}

function normalizeVisualLanguage(vlIn, theme) {
  const v = asObj(vlIn);
  let palette = v.palette;
  if (Array.isArray(palette)) palette = {colors: palette.map(String)};
  else if (typeof palette === 'string') palette = {primary: palette};
  else palette = asObj(palette);
  let typography = v.typography;
  if (typeof typography === 'string') typography = {note: typography};
  else typography = asObj(typography);
  let motion = v.motion;
  if (typeof motion === 'string') motion = {style: motion};
  else motion = asObj(motion);
  return {
    ...v,
    theme: str(v.theme || theme),
    palette,
    typography,
    motifs: arr(v.motifs),
    motion,
    rules: arr(v.rules).map((x) => (typeof x === 'string' ? x : JSON.stringify(x))),
  };
}

/**
 * 把导演 v4 原始输出确定性组装并校验为 spec v4（内部先走 v3 组装，再恢复 v4 导演层）。
 * opts: {orientation, defaults, source, title, article, generated}
 */
export function buildV4Spec(raw, analysis, opts = {}) {
  const {defaults = {}, generated = null, minGenerated = 1, minScreenshots = 0, minInfoScenes = 0, shotCatalog = null, mediaLibrary = null} = opts;
  const minGen = Math.max(1, Number(minGenerated) || 1);
  // v4 主题统一对齐蓝色科技风基准（忽略导演给出的其它主题）
  const r0 = asObj(raw);
  const r = {...r0, theme: V4_THEME, visual_language: {...asObj(r0.visual_language), theme: V4_THEME}};
  const rawScenes = Array.isArray(r.scenes) ? r.scenes : Array.isArray(r.beats) ? r.beats : [];
  // 行业真实截图：按素材 id / url 归一化 scene.assets 与 props，避免导演写错地址或漏声明导致降级
  const shots = Array.isArray(shotCatalog) ? shotCatalog.filter((s) => s && s.id) : [];
  const shotById = new Map(shots.map((s) => [String(s.id), s]));
  const shotByUrl = new Map(shots.map((s) => [String(s.url), s]));
  const scenesIn = rawScenes.map((s) => {
    if (!s || typeof s !== 'object') return s;
    const sc = structuredClone(s);
    if (sc.visual?.component !== 'media.screenshot') return sc;
    const props = {...(sc.visual.props || {})};
    let hit = props.asset ? shotById.get(String(props.asset)) : null;
    if (!hit) {
      for (const a of Array.isArray(sc.assets) ? sc.assets : []) {
        const d = a && typeof a === 'object' ? a : {};
        hit = (d.id && shotById.get(String(d.id))) || (d.url && shotByUrl.get(String(d.url))) || null;
        if (hit) break;
      }
    }
    if (!hit && shots.length === 1) hit = shots[0];
    if (!hit) return sc;
    props.asset = hit.id;
    if (!props.url || /^(https?:|www\.)/i.test(String(props.url))) props.url = hit.barLabel || hit.name || '页面截图';
    if (Array.isArray(hit.annotations) && hit.annotations.length) props.annotations = structuredClone(hit.annotations);
    if (!props.focus || typeof props.focus !== 'object') props.focus = {x: 0.5, y: 0.5, zoom: 1.04};
    // 运镜：导演可自己写 camera（纯 x/y/zoom）；没写则用素材目录的 selector 巡游（经 timeline 按真实元素坐标解析）
    const cleanCam = (list) =>
      (Array.isArray(list) ? list : [])
        .filter((k) => k && typeof k === 'object')
        .map((k) => ({
          at: Math.max(0, Number(k.at) || 0),
          x: Math.max(0, Math.min(1, Number.isFinite(Number(k.x)) ? Number(k.x) : 0.5)),
          y: Math.max(0, Math.min(1, Number.isFinite(Number(k.y)) ? Number(k.y) : 0.5)),
          zoom: Math.max(1, Math.min(4, Number(k.zoom) || 1.04)),
        }))
        .sort((a, b) => a.at - b.at);
    const ownCam = Array.isArray(props.camera) && props.camera.length > 0;
    const cam = ownCam ? cleanCam(props.camera) : cleanCam(hit.camera);
    if (cam.length) props.camera = cam;
    sc.visual = {...sc.visual, props};
    const decls = Array.isArray(sc.assets) ? sc.assets.filter((a) => a && typeof a === 'object') : [];
    const normDecl = (base) => ({
      id: hit.id,
      kind: 'screenshot',
      url: hit.url,
      role: base?.role || 'evidence',
      license: hit.license || base?.license || 'own',
      credit: hit.credit || base?.credit || 'fcloop.com',
      w: Number(hit.w) || 1620,
      h: Number(hit.h) || 1200,
      wait: Number(hit.wait) || 5000,
      ...(hit.selector ? {selector: hit.selector} : {}),
      ...(hit.scrollY != null ? {scrollY: Number(hit.scrollY)} : {}),
      ...(hit.scrollOffset != null ? {scrollOffset: Number(hit.scrollOffset)} : {}),
      ...(Array.isArray(hit.annotate) && hit.annotate.length ? {annotate: structuredClone(hit.annotate)} : {}),
      ...(!ownCam && Array.isArray(hit.camera) && hit.camera.length ? {camera: structuredClone(hit.camera)} : {}),
      ...(Array.isArray(hit.hide) && hit.hide.length ? {hide: structuredClone(hit.hide)} : {}),
      ...(hit.settle != null ? {settle: Number(hit.settle)} : {}),
    });
    const sameShot = (a) => String(a.id) === String(hit.id) || String(a.url) === String(hit.url);
    if (decls.some(sameShot)) sc.assets = decls.map((a) => (sameShot(a) ? {...a, ...normDecl(a)} : a));
    else sc.assets = [normDecl(null), ...decls];
    return sc;
  });
  // 本地素材库：导演用了素材库 id 但漏写/写残 scene.assets 时，自动按库条目补全声明
  const libById = new Map((Array.isArray(mediaLibrary) ? mediaLibrary : []).filter((e) => e && e.id).map((e) => [String(e.id), e]));
  if (libById.size) {
    const MEDIA_SHOT_COMPS = new Set(['media.broll', 'media.split', 'media.video']);
    for (const sc of scenesIn) {
      if (!sc || typeof sc !== 'object' || !MEDIA_SHOT_COMPS.has(String(sc?.visual?.component || ''))) continue;
      const props = sc.visual.props && typeof sc.visual.props === 'object' ? sc.visual.props : {};
      const ids = [];
      if (props.asset) ids.push(String(props.asset));
      for (const sh of Array.isArray(props.shots) ? props.shots : []) if (sh && sh.asset) ids.push(String(sh.asset));
      const decls = Array.isArray(sc.assets) ? sc.assets.filter((a) => a && typeof a === 'object') : [];
      let changed = false;
      for (const id of ids) {
        const entry = libById.get(id);
        if (!entry) continue;
        const want = libraryDeclFor(entry, sc);
        const hitIdx = decls.findIndex((a) => String(a.id) === id);
        if (hitIdx < 0) {
          decls.push(want);
          changed = true;
        } else if (!decls[hitIdx].path && !decls[hitIdx].file && !decls[hitIdx].url) {
          decls[hitIdx] = {...decls[hitIdx], ...want, ...(decls[hitIdx].license ? {license: decls[hitIdx].license} : {})};
          changed = true;
        } else if (!decls[hitIdx].kind) {
          decls[hitIdx] = {...decls[hitIdx], kind: want.kind};
          changed = true;
        }
      }
      if (changed) {
        const at = scenesIn.indexOf(sc);
        if (at >= 0) scenesIn[at] = {...sc, assets: decls};
      }
    }
  }
  const reqs = normalizeGeneratedRequests(r.generated_components);
  const reqMap = generatedMap(reqs);
  const actualMap = generated ? generatedMap(generated) : {};
  const genMap = {...reqMap, ...actualMap};
  // 动态组件必须真的被分镜使用，避免“登记但不用”
  if (reqs.length) {
    const used = new Set(scenesIn.map((s) => str(s?.visual?.component)).filter((c) => c.startsWith('gen.')));
    for (const req of reqs) {
      if (!used.has(req.id)) continue;
    }
  }
  const built = buildV3Spec({...r, beats: scenesIn}, analysis, {...opts, generated: genMap});
  if (!built.spec) return {spec: null, errs: built.errs, generatedRequests: reqs};
  const v3 = built.spec;
  let profileId;
  try {
    profileId = v3.quality_control?.profile || resolveQualityProfile(defaults).id;
  } catch {
    profileId = v3.quality_control?.profile || 'seo';
  }
  const cdIn = asObj(r.creative_direction);
  const cd = {
    ...cdIn,
    title: str(cdIn.title || v3.meta.title),
    logline: str(cdIn.logline || analysis.summary),
    audience: str(cdIn.audience || analysis.audience),
    goal: str(cdIn.goal || analysis.goal),
    theme: str(cdIn.theme || v3.meta.theme),
    tone: str(cdIn.tone || analysis.angle || ''),
    angle: str(cdIn.angle || analysis.angle),
    structure: str(cdIn.structure || v3.meta.structure),
    searchKeyword: str(cdIn.searchKeyword || v3.meta.search?.keyword || ''),
    saveReason: str(cdIn.saveReason || v3.meta.save?.reason || ''),
  };
  const nIn = asObj(r.narrative);
  const rawById = new Map(scenesIn.filter((s) => s && typeof s === 'object').map((s) => [str(s.id), s]));
  const v4Scenes = v3.beats.map((b) => {
    const src = rawById.get(b.id) || {};
    return {
      ...b,
      ...(src.intent ? {intent: str(src.intent)} : {}),
      ...(src.notes ? {notes: str(src.notes)} : {}),
    };
  });
  const actsIn = arr(nIn.acts).filter((a) => a && typeof a === 'object');
  const acts = (actsIn.length ? actsIn : [{id: 'act-1', title: '主体', purpose: cd.logline, sceneIds: v4Scenes.map((s) => s.id)}])
    .map((a, i) => ({
      ...a,
      id: str(a.id || `act-${i + 1}`),
      ...(a.title !== undefined ? {title: str(a.title)} : {}),
      ...(a.purpose !== undefined ? {purpose: str(a.purpose)} : {}),
      ...(Array.isArray(a.sceneIds) ? {sceneIds: a.sceneIds.map(String)} : {}),
    }));
  const narrative = {
    ...nIn,
    structure: str(nIn.structure || cd.structure || v3.meta.structure),
    hook: str(nIn.hook || ''),
    thesis: str(nIn.thesis || analysis.thesis || ''),
    acts,
  };
  const qcIn = asObj(r.quality_control);
  const qc = {
    ...qcIn,
    profile: str(qcIn.profile || profileId),
    ...(Array.isArray(qcIn.checks) ? {checks: qcIn.checks.map((x) => (typeof x === 'string' ? x : JSON.stringify(x)))} : {}),
    ...(Array.isArray(qcIn.blocking) ? {blocking: qcIn.blocking.map((x) => (typeof x === 'string' ? x : JSON.stringify(x)))} : {}),
  };
  const motionIn = asObj(r.motion);
  const motion = Object.keys(motionIn).length ? {...motionIn, style: str(motionIn.style || ''), defaultIn: str(motionIn.defaultIn || 'fade-up'), notes: str(motionIn.notes || '')} : undefined;
  const spec = {
    specVersion: 4,
    meta: v3.meta,
    timing: v3.timing,
    captions: v3.captions,
    creative_direction: cd,
    narrative,
    visual_language: {...normalizeVisualLanguage(r.visual_language, v3.meta.theme), theme: V4_THEME, palette: {...V4_PALETTE}},
    ...(motion ? {motion} : {}),
    quality_control: qc,
    pipeline: {engine: 'director-v4', generatedComponents: reqs.map((q) => q.id)},
    scenes: v4Scenes,
  };
  let specErrs = [];
  try {
    specErrs = validateSpec(spec, {generated: genMap});
  } catch (e) {
    specErrs = [`v4 spec 校验异常: ${e.message}`];
  }
  let errs = [...new Set([...built.errs, ...specErrs])];
  // 强制动态组件：新流程至少设计并使用 minGen 个 gen.*（行业模式可要求 ≥2）
  if (!reqs.length) {
    errs.push('generated_components 为空：必须设计至少 1 个 gen.* 动态组件并在 scenes 中使用');
  } else {
    if (minGen > 1 && reqs.length < minGen) {
      errs.push(`generated_components 数量不足：行业模式要求设计并登记至少 ${minGen} 个 gen.* 动态组件（当前 ${reqs.length} 个）`);
    }
    const usedGen = scenesIn.map((s) => str(s?.visual?.component)).filter((c) => c === 'gen.' || c.startsWith('gen.'));
    if (!usedGen.length) {
      errs.push('scenes 中没有任何 scene 使用 gen.* 动态组件（至少 1 幕使用 generated_components 登记的组件）');
    } else if (minGen > 1) {
      const uniq = new Set(usedGen);
      if (uniq.size < minGen) errs.push(`scenes 中使用到的不同 gen.* 动态组件不足：行业模式要求至少 ${minGen} 幕使用不同的 gen.* 组件（当前 ${uniq.size} 个）`);
    }
  }
  // 行业真实截图硬要求：至少 minScreenshots 幕使用 media.screenshot 且声明截图 assets
  const minShots = Math.max(0, Number(minScreenshots) || 0);
  const shotScenes = v4Scenes.filter((s) => s?.visual?.component === 'media.screenshot');
  const validShotScenes = shotScenes.filter((s) => Array.isArray(s.assets) && s.assets.some((a) => a && a.kind === 'screenshot' && (a.url || a.file)));
  if (minShots > 0 && validShotScenes.length < minShots) {
    errs.push(`真实截图不足：全片至少 ${minShots} 幕使用 media.screenshot 并声明截图 assets（当前 ${validShotScenes.length} 幕）；请从行业包真实截图素材（${shots.map((x) => x.id).join(', ') || '无'}）里选并补上 scene.assets`);
  }
  if (shots.length && shotScenes.length) {
    for (const s of shotScenes) {
      for (const a of Array.isArray(s.assets) ? s.assets : []) {
        if (!a || a.kind !== 'screenshot') continue;
        if (!(shotById.has(String(a.id)) || shotByUrl.has(String(a.url)))) {
          errs.push(`scene ${s.id} 的截图素材 ${a.id || a.url || '?'} 不在行业真实截图清单中（可选：${shots.map((x) => x.id).join(', ')}）`);
        }
      }
    }
  }
  // 信息密度硬要求：至少 minInfoScenes 幕使用结构化信息组件
  const INFO_COMPS = new Set(['data.kpi', 'card.case', 'diagram.balance', 'diagram.hub', 'grid.matrix', 'chart.bar', 'chart.line', 'chart.pie', 'card.compare']);
  const minInfo = Math.max(0, Number(minInfoScenes) || 0);
  const infoCount = v4Scenes.filter((s) => INFO_COMPS.has(String(s?.visual?.component || ''))).length;
  if (minInfo > 0 && infoCount < minInfo) {
    errs.push(`信息密度不足：至少 ${minInfo} 幕使用结构化信息组件（data.kpi / card.case / diagram.balance / diagram.hub / grid.matrix / chart.bar / chart.line / chart.pie / card.compare），当前 ${infoCount} 幕`);
  }
  errs = [...new Set(errs)];
  return {spec: errs.length ? null : spec, errs, candidate: spec, generatedRequests: reqs, v3: built.spec};
}

/** 工程师生成单个 gen.* 组件 TSX（带扫描校验与重试）；返回 {ok, code, file, attempts, error} */
async function generateComponentSource(dir, req, ctx, opts = {}) {
  const {model, timeoutMs = 180000, fetchImpl = fetch, log = () => {}, maxEngineerAttempts = 2} = opts;
  const name = req.id.slice(4);
  const fileRel = path.join('src', 'generated', `${name}.tsx`);
  const abs = path.join(dir, fileRel);
  const basePrompt = renderPromptTemplate('engineer-component.md', {
    COMPONENT_ID: req.id,
    NAME: name,
    DESCRIPTION: req.description || '为当前分镜定制动态视觉组件',
    ORI: ctx.orientation,
    BOX_W: ctx.box.w,
    BOX_H: ctx.box.h,
    THEME: ctx.theme,
    PALETTE: JSON.stringify(ctx.palette || {}),
    BEAT_TEXT: ctx.beatText || '',
    EXAMPLE_PROPS: JSON.stringify(ctx.exampleProps || req.defaults || {}, null, 1),
    PROPS_SCHEMA: JSON.stringify(req.propsSchema, null, 2),
  });
  let prompt = basePrompt;
  const attempts = [];
  let lastErr = null;
  for (let attempt = 1; attempt <= maxEngineerAttempts; attempt++) {
    log(`生成动态组件 ${req.id}（第 ${attempt}/${maxEngineerAttempts} 次）…`);
    let res;
    try {
      res = await callArticleLLM(prompt, {model, maxTokens: opts.maxTokens || 8192, timeoutMs, fetchImpl, system: ENGINEER_SYSTEM});
    } catch (e) {
      lastErr = e.message;
      attempts.push(makeAttempt({kind: 'engineer', attempt, model: model || null, prompt, validationErrors: [e.message], error: e.message, ok: false, extra: {componentId: req.id, file: fileRel}}));
      log(`动态组件 ${req.id} 第 ${attempt} 次调用失败: ${e.message}`);
      continue;
    }
    const code = stripFences(res.text);
    let scan;
    try {
      scan = scanGeneratedSource(code);
    } catch (e) {
      scan = {ok: false, errors: [e.message]};
    }
    const errs = [];
    if (!scan.ok) errs.push(...(scan.errors || ['静态扫描失败']));
    if (!errs.length) {
      writeIfChanged(abs, code + (code.endsWith('\n') ? '' : '\n'));
      attempts.push(makeAttempt({kind: 'engineer', attempt, model: res.model, prompt, response: res.text, parsed: {id: req.id, file: fileRel, bytes: code.length}, validationErrors: [], usage: res.usage, stopReason: res.stopReason, ok: true, extra: {componentId: req.id, file: fileRel}}));
      return {ok: true, code, file: fileRel, abs, attempts};
    }
    lastErr = errs.join('; ');
    attempts.push(makeAttempt({kind: 'engineer', attempt, model: res.model, prompt, response: res.text, parsed: null, validationErrors: errs, error: lastErr, usage: res.usage, stopReason: res.stopReason, ok: false, extra: {componentId: req.id, file: fileRel}}));
    log(`动态组件 ${req.id} 第 ${attempt} 次未通过: ${errs.join(' | ')}`);
    prompt = `${basePrompt}\n\n上一次输出未通过静态扫描，错误：\n- ${errs.join('\n- ')}\n请仅输出修正后的完整 TSX 源码，确保 export default、export const propsSchema 以及无禁用 API。`;
  }
  return {ok: false, attempts, error: lastErr || '工程师生成失败'};
}

function stripFences(s) {
  let t = String(s || '').trim();
  const fence = t.match(/```(?:tsx|ts|jsx|javascript)?\s*([\s\S]*?)```/i);
  if (fence) t = fence[1].trim();
  return t;
}

function writeIfChanged(file, content) {
  let prev = null;
  try {
    prev = fs.readFileSync(file, 'utf8');
  } catch {}
  if (prev === content) return false;
  ensureDir(path.dirname(file));
  fs.writeFileSync(file, content);
  return true;
}

/** 文章 → v4 spec + 动态组件源码（不落盘到工程，返回结构化结果；dry 时可用） */
export async function articleToDirectorV4(article, opts = {}) {
  const text = String(article || '').trim();
  if (!text) throw new Error('文章内容为空');
  const {
    orientation,
    source = '',
    title = '',
    industry = '',
    defaults = {},
    minGenerated = 1,
    minScreenshots = 0,
    minInfoScenes = 0,
    shotCatalog = null,
    mediaLibrary = null,
    mediaIndex = null,
    model,
    maxTokens = 16384,
    timeoutMs = 180000,
    maxAttempts = 5,
    log: logFn = () => {},
    fetchImpl = fetch,
  } = opts;
  const d = {...ARTICLE_DEFAULTS, ...defaults};
  const mediaLib = resolveMediaLibrary(mediaLibrary ?? mediaIndex ?? process.env.FC_MEDIA_INDEX ?? null);
  if (mediaLib) logFn(`素材库: ${mediaLib.entries.length} 条（${mediaLib.source}）`);
  const ori = orientation || d.orientation || 'vertical';
  if (!['vertical', 'horizontal'].includes(ori)) throw new Error(`未知 orientation "${ori}"，可选: vertical, horizontal`);
  const qualityProfile = resolveQualityProfile(d);
  const attemptsLog = [];

  /* ---- 第 1 步：analyst ---- */
  const baseA = analystPrompt({article: text, orientation: ori, source, title, industry});
  let aPrompt = baseA;
  let analysis = null;
  let analystUsage = null;
  let aModel = model || null;
  let aErr = null;
  let analystAttempts = 0;
  for (let attempt = 1; attempt <= 2; attempt++) {
    analystAttempts = attempt;
    logFn(`调用 LLM 做内容分析（第 ${attempt}/2 次）…`);
    let res;
    try {
      res = await callArticleLLM(aPrompt, {model, maxTokens, timeoutMs, fetchImpl});
    } catch (e) {
      attemptsLog.push(makeAttempt({kind: 'analyst', attempt, model: aModel, prompt: aPrompt, validationErrors: [e.message], error: e.message, ok: false}));
      e.attemptsLog = attemptsLog;
      throw e;
    }
    analystUsage = res.usage;
    aModel = res.model;
    let parsed = null;
    try {
      const raw = extractJson(res.text);
      parsed = raw;
      const norm = normalizeAnalysis(raw, {article: text, orientation: ori, source, title, quality: qualityProfile.id});
      if (!norm.errs.length) {
        attemptsLog.push(makeAttempt({kind: 'analyst', attempt, model: res.model, prompt: aPrompt, response: res.text, parsed: raw, validationErrors: [], usage: res.usage, stopReason: res.stopReason, ok: true}));
        analysis = norm.analysis;
        break;
      }
      aErr = new Error(`LLM 内容分析未通过校验:\n  - ${norm.errs.join('\n  - ')}`);
      attemptsLog.push(makeAttempt({kind: 'analyst', attempt, model: res.model, prompt: aPrompt, response: res.text, parsed: raw, validationErrors: norm.errs, error: aErr.message, usage: res.usage, stopReason: res.stopReason, ok: false}));
      logFn(`内容分析第 ${attempt} 次未通过: ${norm.errs.join(' | ')}`);
      aPrompt = `${baseA}${renderPromptTemplate('repair-analyst.txt', {ERRORS: norm.errs.join('\n- ')})}`;
    } catch (e) {
      aErr = e;
      attemptsLog.push(makeAttempt({kind: 'analyst', attempt, model: res.model, prompt: aPrompt, response: res.text, parsed, validationErrors: [e.message], error: e.message, usage: res.usage, stopReason: res.stopReason, ok: false}));
      logFn(`内容分析第 ${attempt} 次失败: ${e.message}`);
      aPrompt = `${baseA}${renderPromptTemplate('repair-analyst-json.txt', {MESSAGE: e.message})}`;
    }
  }
  if (!analysis) {
    const err = aErr || new Error('内容分析失败');
    err.attemptsLog = attemptsLog;
    throw err;
  }

  /* ---- 第 2 步：导演 v4 ---- */
  const baseD = directorV4Prompt({article: text, analysis, orientation: ori, source, title, profile: qualityProfile.id, industry, mediaLibrary: mediaLib ? mediaLibraryPromptBlock(mediaLib) : ''});
  let dPrompt = baseD;
  let lastErr = null;
  let usage = null;
  let usedModel = model || null;
  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
    logFn(`调用 LLM 执行导演 v4（第 ${attempt}/${maxAttempts} 次）…`);
    let res;
    try {
      res = await callArticleLLM(dPrompt, {model, maxTokens, timeoutMs, fetchImpl});
    } catch (e) {
      attemptsLog.push(makeAttempt({kind: 'director', attempt, model: usedModel, prompt: dPrompt, validationErrors: [e.message], error: e.message, ok: false}));
      e.attemptsLog = attemptsLog;
      throw e;
    }
    usage = res.usage;
    usedModel = res.model;
    let errs = [];
    let parsed = null;
    try {
      const raw = extractJson(res.text);
      parsed = raw;
      const r = buildV4Spec(raw, analysis, {orientation: ori, defaults: d, source, title, article: text, minGenerated, minScreenshots, minInfoScenes, shotCatalog, mediaLibrary: mediaLib?.entries || null});
      if (!r.errs.length && r.spec) {
        const kw = String(r.spec.meta?.search?.keyword || '').trim();
        const briefLike = {title: r.spec.meta.title, searchKeyword: kw, saveReason: analysis.saveReason, structure: r.spec.meta.structure};
        const publish = normalizePublish(raw.publish, briefLike);
        errs = checkPublish(publish);
        if (!errs.length) {
          attemptsLog.push(makeAttempt({kind: 'director', attempt, model: res.model, prompt: dPrompt, response: res.text, parsed: raw, validationErrors: [], usage: res.usage, stopReason: res.stopReason, ok: true}));
          return {
            spec: r.spec,
            publish,
            analysis,
            plan: raw,
            mediaLibrary: mediaLib ? {source: mediaLib.source, entries: mediaLib.entries} : null,
            generatedRequests: r.generatedRequests,
            attempts: attempt,
            analystAttempts,
            model: usedModel,
            usage,
            analystUsage,
            prompt: baseD,
            attemptsLog,
          };
        }
      } else {
        errs = r.errs.length ? r.errs : ['导演输出未通过校验'];
        if (errs.some((e) => e.includes('generated_components') || e.includes('gen.*'))) {
          const mg = Math.max(1, Number(minGenerated) || 1);
          errs.push(`请在 generated_components 中登记至少 ${mg} 个 gen.<kebab-name> 组件，并在至少 ${mg} 个不同 scene.visual.component 使用它们（props 必须符合其 propsSchema）`);
        }
      }
    } catch (e) {
      errs = [e.message];
    }
    lastErr = new Error(`LLM 生成的导演方案未通过校验（共试 ${attempt} 次）:\n  - ${errs.join('\n  - ')}`);
    attemptsLog.push(makeAttempt({kind: 'director', attempt, model: res.model, prompt: dPrompt, response: res.text, parsed, validationErrors: errs, error: lastErr.message, usage: res.usage, stopReason: res.stopReason, ok: false}));
    logFn(`导演第 ${attempt} 次未通过: ${errs.join(' | ')}`);
    dPrompt = v3RepairPrompt(baseD, errs);
  }
  if (lastErr) lastErr.attemptsLog = attemptsLog;
  throw lastErr || new Error('导演 v4 规划失败');
}

function manifestFromReqs(reqs, results) {
  const components = reqs.map((req) => {
    const name = req.id.slice(4);
    const file = path.join('src', 'generated', `${name}.tsx`);
    const r = results.get(req.id);
    if (!r || !r.ok) {
      return {
        id: req.id,
        file,
        status: 'degraded',
        degraded: true,
        reason: r?.error || '工程师未生成源码',
        degradedAt: new Date().toISOString(),
        propsSchema: req.propsSchema,
        defaults: req.defaults,
        checks: {scan: 'fail', compile: 'skip', probe: 'skip'},
      };
    }
    return {id: req.id, file, status: 'active', propsSchema: req.propsSchema, defaults: req.defaults, checks: {}};
  });
  return {version: 1, components, updatedAt: new Date().toISOString()};
}

/**
 * 文章 → v4 工程（含动态组件工程师生成、同步/降级、attempts 落盘）
 * opts 同 articleToDirectorV4，另有 dry / engineerModel / maxEngineerAttempts
 */
export async function articleToDirectorV4Project(projectDir, article, opts = {}) {
  const res = await articleToDirectorV4(article, opts);
  const logFn = opts.log || (() => {});
  if (!projectDir) throw new Error('缺少工程目录');
  const dir = path.resolve(projectDir);
  if (opts.dry) return {...res, project: {ok: true, dry: true, dir}};

  // 1) 建工程骨架
  let created = false;
  if (!exists(path.join(dir, 'fc.config.json'))) {
    if (!exists(dir) || fs.readdirSync(dir).length === 0) {
      await newProject([dir], {name: res.spec.meta?.deliverName || res.spec.meta?.title, slug: res.spec.meta?.slug});
      created = true;
    } else {
      throw new Error(`目录非空且不是 FC 工程: ${dir}`);
    }
  }
  const scripts = path.join(dir, 'scripts');
  ensureDir(scripts);

  // 2) 工程师生成 gen.* 组件 TSX
  const ori = res.spec.meta?.orientation === 'horizontal' ? 'horizontal' : 'vertical';
  const area = LAYOUT_AREAS[ori];
  const results = new Map();
  const usedBeats = res.spec.scenes || [];
  for (const req of res.generatedRequests) {
    const beat = usedBeats.find((b) => b.visual?.component === req.id);
    const ctx = {
      orientation: ori,
      box: area.main,
      theme: res.spec.meta?.theme || res.spec.visual_language?.theme || '',
      palette: res.spec.visual_language?.palette || {},
      beatText: beat?.text || '',
      exampleProps: beat?.visual?.props || req.defaults || {},
    };
    const gr = await generateComponentSource(dir, req, ctx, {
      model: opts.engineerModel || opts.model,
      timeoutMs: opts.timeoutMs,
      fetchImpl: opts.fetchImpl,
      maxTokens: opts.engineerMaxTokens,
      maxEngineerAttempts: opts.maxEngineerAttempts || 2,
      log: logFn,
    });
    results.set(req.id, gr);
    res.attemptsLog.push(...(gr.attempts || []));
  }

  // 3) 写清单并同步（静态扫描 + 编译），得到实际生成组件定义
  writeIfChanged(path.join(dir, 'scripts', 'generated-components.json'), JSON.stringify(manifestFromReqs(res.generatedRequests, results), null, 2) + '\n');
  let sync = syncGenerated(dir);
  logFn(`生成组件同步: active=${sync.active.join(',') || '-'} degraded=${sync.degraded.map((d) => `${d.id}(${d.reason})`).join(',') || '-'}`);
  let actualDefs = sync.manifest?.components || readGeneratedDefs(dir);
  let finalBuilt = buildV4Spec(res.plan, res.analysis, {orientation: ori, defaults: {...ARTICLE_DEFAULTS, ...(opts.defaults || {})}, source: opts.source || '', title: opts.title || '', article: String(article || '').trim(), generated: actualDefs, minGenerated: opts.minGenerated || 1, minScreenshots: opts.minScreenshots || 0, minInfoScenes: opts.minInfoScenes || 0, shotCatalog: opts.shotCatalog || null, mediaLibrary: res.mediaLibrary?.entries || null});

  // 4) 若工程师 schema 与分镜 props 不一致 → 自动降级涉事生成组件，保证新流程可出片
  if (finalBuilt.errs.length && res.generatedRequests.length) {
    for (const req of res.generatedRequests) {
      const hit = finalBuilt.errs.some((e) => String(e).includes(req.id));
      if (!hit) continue;
      const mf = readJson(path.join(dir, 'scripts', 'generated-components.json'), null);
      const entry = (mf?.components || []).find((c) => c && c.id === req.id);
      if (entry) {
        entry.status = 'degraded';
        entry.degraded = true;
        entry.reason = `生成组件与分镜 props 不一致: ${finalBuilt.errs.filter((e) => String(e).includes(req.id)).join('; ').slice(0, 240)}`;
        entry.degradedAt = new Date().toISOString();
        writeJson(path.join(dir, 'scripts', 'generated-components.json'), mf);
        logFn(`生成组件降级: ${req.id} —— ${entry.reason}`);
      }
    }
    sync = syncGenerated(dir);
    actualDefs = sync.manifest?.components || readGeneratedDefs(dir);
    finalBuilt = buildV4Spec(res.plan, res.analysis, {orientation: ori, defaults: {...ARTICLE_DEFAULTS, ...(opts.defaults || {})}, source: opts.source || '', title: opts.title || '', article: String(article || '').trim(), generated: actualDefs, minGenerated: opts.minGenerated || 1, minScreenshots: opts.minScreenshots || 0, minInfoScenes: opts.minInfoScenes || 0, shotCatalog: opts.shotCatalog || null, mediaLibrary: res.mediaLibrary?.entries || null});
  }
  if (finalBuilt.errs.length || !finalBuilt.spec) {
    throw new Error(`动态组件同步后 v4 校验失败:\n  - ${finalBuilt.errs.join('\n  - ')}`);
  }
  const spec = finalBuilt.spec;

  // 5) 写工程文件
  const specFile = path.join(scripts, 'spec.json');
  let backup = null;
  if (exists(specFile) && !created) {
    backup = path.join(scripts, 'spec.bak.json');
    fs.copyFileSync(specFile, backup);
  }
  writeJson(specFile, spec);
  writeJson(path.join(scripts, 'content-analysis.json'), res.analysis);
  writeJson(path.join(scripts, 'director-plan.json'), res.plan);
  writeJson(path.join(scripts, 'publish.json'), res.publish);
  const cfgFile = path.join(dir, 'fc.config.json');
  const cfg = readJson(cfgFile, {});
  if (!cfg.slug) cfg.slug = spec.meta?.slug;
  cfg.structure = spec.meta?.structure;
  cfg.engine = 'director-v4';
  writeJson(cfgFile, cfg);
  let attempts = null;
  if (res.attemptsLog.length) {
    attempts = writeAttempts(dir, {
      attemptsLog: res.attemptsLog,
      meta: {
        title: spec.meta?.title || null,
        slug: spec.meta?.slug || null,
        engine: 'director-v4',
        model: res.model || null,
        orientation: ori,
        profile: spec.quality_control?.profile || null,
        specVersion: 4,
        generated: actualDefs.map((c) => ({id: c.id, status: c.status || 'active', reason: c.reason || null})),
        attempts: res.attempts,
        analystAttempts: res.analystAttempts,
      },
    });
  }
  return {
    ...res,
    spec,
    dir,
    created,
    specFile,
    backup,
    sync: {active: sync.active || [], degraded: sync.degraded || [], manifest: sync.manifest || null},
    attempts: res.attempts,
    attemptsInfo: attempts ? {runId: attempts.runId, index: attempts.index, files: attempts.files.map((f) => path.relative(dir, f))} : null,
    project: {
      ok: true,
      created,
      dir,
      specFile,
      backup,
      title: spec.meta?.title,
      slug: spec.meta?.slug,
      structure: spec.meta?.structure,
      keyword: spec.meta?.search?.keyword || null,
      series: spec.meta?.series || null,
      specVersion: 4,
      scenes: (spec.scenes || []).map((b) => b.visual?.component || b.scene),
      generated: actualDefs.map((c) => ({id: c.id, status: c.status || 'active', reason: c.reason || null})),
    },
  };
}
