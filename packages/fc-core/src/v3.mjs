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
import {ARTICLE_DEFAULTS, callArticleLLM, extractJson, normalizePublish, checkPublish} from './article.mjs';
import {exists, ensureDir, readJson, writeJson} from '../pipeline/common.mjs';
import {newProject} from './ops.mjs';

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
  if (!['vertical', 'horizontal'].includes(ori)) throw new Error(`未知 orientation "${ori}"，可选: vertical, horizontal`);

  /* ---- 第 1 步：analyst 内容分析 ---- */
  const baseA = analystPrompt({article: text, orientation: ori, source, title});
  let aPrompt = baseA;
  let analysis = null;
  let analystUsage = null;
  let aModel = model || null;
  let aErr = null;
  for (let attempt = 1; attempt <= 2; attempt++) {
    logFn(`调用 LLM 做内容分析（第 ${attempt}/2 次）…`);
    const res = await callArticleLLM(aPrompt, {model, maxTokens, timeoutMs, fetchImpl});
    analystUsage = res.usage;
    aModel = res.model;
    try {
      const raw = extractJson(res.text);
      const norm = normalizeAnalysis(raw, {article: text, orientation: ori, source, title});
      if (!norm.errs.length) {
        analysis = norm.analysis;
        break;
      }
      aErr = new Error(`LLM 内容分析未通过校验:\n  - ${norm.errs.join('\n  - ')}`);
      logFn(`内容分析第 ${attempt} 次未通过: ${norm.errs.join(' | ')}`);
      aPrompt = `${baseA}\n\n---\n上一次输出没有通过校验，请只修正下面列出的问题（其余已给出的内容尽量保留），重新只输出完整 JSON（不要代码块、不要解释）：\n- ${norm.errs.join('\n- ')}`;
    } catch (e) {
      aErr = e;
      logFn(`内容分析第 ${attempt} 次失败: ${e.message}`);
      aPrompt = `${baseA}\n\n---\n上一次输出不是合法 JSON 对象（${e.message}），请重新只输出完整 JSON（不要代码块、不要解释）。`;
    }
  }
  if (!analysis) throw aErr || new Error('内容分析失败');

  /* ---- 第 2 步：director 组件化分镜 ---- */
  const baseD = directorPrompt({article: text, analysis, orientation: ori, source, title});
  let dPrompt = baseD;
  let lastErr = null;
  let usage = null;
  let usedModel = model || null;
  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
    logFn(`调用 LLM 规划分镜（第 ${attempt}/${maxAttempts} 次）…`);
    const res = await callArticleLLM(dPrompt, {model, maxTokens, timeoutMs, fetchImpl});
    usage = res.usage;
    usedModel = res.model;
    let errs = [];
    try {
      const raw = extractJson(res.text);
      const r = buildV3Spec(raw, analysis, {orientation: ori, defaults: d, source, title, article: text});
      errs = [...r.errs];
      if (!errs.length && r.spec) {
        const kw = String(r.spec.meta?.search?.keyword || '').trim();
        const briefLike = {title: r.spec.meta.title, searchKeyword: kw, saveReason: analysis.saveReason, structure: r.spec.meta.structure};
        const publish = normalizePublish(raw.publish, briefLike);
        errs = checkPublish(publish);
        if (!errs.length) {
          return {spec: r.spec, publish, analysis, plan: raw, attempts: attempt, analystAttempts: 1, model: usedModel, usage, analystUsage, prompt: baseD};
        }
      }
    } catch (e) {
      errs = [e.message];
    }
    lastErr = new Error(`LLM 生成的分镜方案未通过校验（共试 ${attempt} 次）:\n  - ${errs.join('\n  - ')}`);
    logFn(`分镜第 ${attempt} 次未通过: ${errs.join(' | ')}`);
    dPrompt = v3RepairPrompt(baseD, errs);
  }
  throw lastErr || new Error('分镜规划失败');
}

/** 把 v3 spec / analysis / plan / publish 写入工程（工程不存在/空目录时自动 fc new；已有 spec 备份为 spec.bak.json） */
export async function writeV3Project(projectDir, {spec, analysis, plan, publish} = {}) {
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
  };
}

/** 文章 → v3 spec → 写入工程 */
export async function articleToV3Project(projectDir, article, opts = {}) {
  const res = await articleToV3(article, opts);
  if (opts.dry) return {...res, project: {ok: true, dry: true, dir: projectDir ? path.resolve(projectDir) : null}};
  const project = await writeV3Project(projectDir, res);
  return {...res, project};
}

export {ORIENTATIONS};
