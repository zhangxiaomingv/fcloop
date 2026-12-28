// Pipeline v3：文章 → analyst（内容分析）→ director（组件化分镜）→ 确定性组装/校验/修复 → v3 工程
import fs from 'node:fs';
import path from 'node:path';
import {
  analystPrompt,
  normalizeAnalysis,
  directorPrompt,
  buildV3Spec,
  v3RepairPrompt,
  ORIENTATIONS,
} from '../../fc-brain/src/index.mjs';
import {resolveQualityProfile} from '../../fc-spec/src/index.mjs';
import {renderPromptTemplate} from '../../fc-brain/src/index.mjs';
import {ARTICLE_DEFAULTS, callArticleLLM, extractJson, normalizePublish, checkPublish} from './article.mjs';
import {exists, ensureDir, readJson, writeJson} from '../pipeline/common.mjs';
import {newProject} from './ops.mjs';
import {makeAttempt, writeAttempts} from './attempts.mjs';

/**
 * 文章 → v3 spec + publish + analysis + plan（带确定性校验与修复重试，不落盘）
 * opts: {orientation, source, title, defaults, model, maxTokens, timeoutMs, maxAttempts, log, fetchImpl, dry}
 */
export async function articleToV3(article, opts = {}) {
  const text = String(article || '').trim();
  if (!text) throw new Error('文章内容为空');
  const {
    orientation,
    source = '',
    title = '',
    defaults = {},
    model,
    maxTokens = 16384,
    timeoutMs = 180000,
    maxAttempts = 3,
    log: logFn = () => {},
    fetchImpl = fetch,
  } = opts;
  const d = {...ARTICLE_DEFAULTS, ...defaults};
  const ori = orientation || d.orientation || 'vertical';
  const qualityProfile = resolveQualityProfile(d);
  if (!['vertical', 'horizontal'].includes(ori)) throw new Error(`未知 orientation "${ori}"，可选: vertical, horizontal`);
  const attemptsLog = [];

  /* ---- 第 1 步：analyst 内容分析 ---- */
  const baseA = analystPrompt({article: text, orientation: ori, source, title});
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

  /* ---- 第 2 步：director 组件化分镜 ---- */
  const baseD = directorPrompt({article: text, analysis, orientation: ori, source, title});
  let dPrompt = baseD;
  let lastErr = null;
  let usage = null;
  let usedModel = model || null;
  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
    logFn(`调用 LLM 规划分镜（第 ${attempt}/${maxAttempts} 次）…`);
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
      const r = buildV3Spec(raw, analysis, {orientation: ori, defaults: d, source, title, article: text});
      errs = [...r.errs];
      if (!errs.length && r.spec) {
        const kw = String(r.spec.meta?.search?.keyword || '').trim();
        const briefLike = {title: r.spec.meta.title, searchKeyword: kw, saveReason: analysis.saveReason, structure: r.spec.meta.structure};
        const publish = normalizePublish(raw.publish, briefLike);
        errs = checkPublish(publish);
        if (!errs.length) {
          attemptsLog.push(makeAttempt({kind: 'director', attempt, model: res.model, prompt: dPrompt, response: res.text, parsed: raw, validationErrors: [], usage: res.usage, stopReason: res.stopReason, ok: true}));
          return {spec: r.spec, publish, analysis, plan: raw, attempts: attempt, analystAttempts, model: usedModel, usage, analystUsage, prompt: baseD, attemptsLog};
        }
      }
    } catch (e) {
      errs = [e.message];
    }
    lastErr = new Error(`LLM 生成的分镜方案未通过校验（共试 ${attempt} 次）:\n  - ${errs.join('\n  - ')}`);
    attemptsLog.push(makeAttempt({kind: 'director', attempt, model: res.model, prompt: dPrompt, response: res.text, parsed, validationErrors: errs, error: lastErr.message, usage: res.usage, stopReason: res.stopReason, ok: false}));
    logFn(`分镜第 ${attempt} 次未通过: ${errs.join(' | ')}`);
    dPrompt = v3RepairPrompt(baseD, errs);
  }
  if (lastErr) lastErr.attemptsLog = attemptsLog;
  throw lastErr || new Error('分镜规划失败');
}

/** 把 v3 spec / analysis / plan / publish 写入工程（工程不存在/空目录时自动 fc new；已有 spec 备份为 spec.bak.json） */
export async function writeV3Project(projectDir, {spec, analysis, plan, publish, attemptsLog = null, productionMeta = null} = {}) {
  if (!projectDir) throw new Error('缺少工程目录');
  if (!spec) throw new Error('缺少 v3 spec');
  const dir = path.resolve(projectDir);
  let created = false;
  if (!exists(path.join(dir, 'fc.config.json'))) {
    if (!exists(dir) || fs.readdirSync(dir).length === 0) {
      await newProject([dir], {name: spec.meta?.deliverName || spec.meta?.title, slug: spec.meta?.slug});
      created = true;
    } else {
      throw new Error(`目录非空且不是 FC 工程: ${dir}`);
    }
  }
  const scripts = path.join(dir, 'scripts');
  ensureDir(scripts);
  const specFile = path.join(scripts, 'spec.json');
  let backup = null;
  if (exists(specFile) && !created) {
    backup = path.join(scripts, 'spec.bak.json');
    fs.copyFileSync(specFile, backup);
  }
  writeJson(specFile, spec);
  if (analysis) writeJson(path.join(scripts, 'content-analysis.json'), analysis);
  if (plan) writeJson(path.join(scripts, 'director-plan.json'), plan);
  if (publish) writeJson(path.join(scripts, 'publish.json'), publish);
  let attempts = null;
  if (Array.isArray(attemptsLog) && attemptsLog.length) {
    attempts = writeAttempts(dir, {attemptsLog, meta: {title: spec.meta?.title || null, slug: spec.meta?.slug || null, engine: 'v3', model: productionMeta?.model || null, ...(productionMeta || {})}});
  }
  const cfgFile = path.join(dir, 'fc.config.json');
  const cfg = readJson(cfgFile, {});
  if (!cfg.slug) cfg.slug = spec.meta?.slug;
  cfg.structure = spec.meta?.structure;
  cfg.engine = 'v3';
  writeJson(cfgFile, cfg);
  return {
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
    beats: (spec.beats || []).map((b) => b.visual?.component || b.scene),
    attempts: attempts ? {runId: attempts.runId, index: attempts.index, files: attempts.files.map((f) => path.relative(dir, f))} : null,
  };
}

/** 文章 → v3 spec → 写入工程 */
export async function articleToV3Project(projectDir, article, opts = {}) {
  const res = await articleToV3(article, opts);
  if (opts.dry) return {...res, project: {ok: true, dry: true, dir: projectDir ? path.resolve(projectDir) : null}};
  const project = await writeV3Project(projectDir, {...res, productionMeta: {model: res.model || null, orientation: res.spec?.meta?.orientation || null, attempts: res.attempts, analystAttempts: res.analystAttempts}});
  return {...res, project};
}

export {ORIENTATIONS};
