// brief（LLM/人手写的创作意图）→ spec v2 并写入工程（P1-4/P1-5）
import fs from 'node:fs';
import path from 'node:path';
import {briefToSpec, promptTemplate, STRUCTURES, STRUCTURE_NAMES} from '../../fc-brain/src/index.mjs';
import {exists, ensureDir, readJson, writeJson} from '../pipeline/common.mjs';
import {newProject} from './ops.mjs';
import {getTopic, topicToBrief, useTopic} from './topics.mjs';

/**
 * brief → spec.json 写入工程（工程不存在/空目录时自动 fc new；已有 spec 备份为 spec.bak.json）
 * 先在内存里完整校验 brief 并生成 spec，失败不落盘
 */
export async function briefProject(projectDir, brief, {orientation, template, dry = false} = {}) {
  const spec = briefToSpec(brief, {orientation, template});
  if (dry) {
    return {ok: true, dry: true, spec, dir: projectDir ? path.resolve(projectDir) : null, beats: spec.beats.map((b) => b.scene)};
  }
  if (!projectDir) throw new Error('用法: fc brief <project> (--from <brief.json|-> | --topic <id>)');
  const dir = path.resolve(projectDir);
  let created = false;
  if (!exists(path.join(dir, 'fc.config.json'))) {
    if (!exists(dir) || fs.readdirSync(dir).length === 0) {
      await newProject([dir], {name: brief.title, slug: brief.slug, ...(template ? {template} : {})});
      created = true;
    } else {
      throw new Error(`目录非空且不是 FC 工程: ${dir}`);
    }
  }
  const specFile = path.join(dir, 'scripts', 'spec.json');
  let backup = null;
  if (exists(specFile) && !created) {
    backup = path.join(dir, 'scripts', 'spec.bak.json');
    ensureDir(path.dirname(backup));
    fs.copyFileSync(specFile, backup);
  }
  ensureDir(path.dirname(specFile));
  writeJson(specFile, spec);
  const cfgFile = path.join(dir, 'fc.config.json');
  const cfg = readJson(cfgFile, {});
  if (!cfg.slug) cfg.slug = spec.meta.slug;
  cfg.structure = spec.meta.structure;
  writeJson(cfgFile, cfg);
  return {
    ok: true,
    created,
    dir,
    specFile,
    backup,
    title: spec.meta.title,
    slug: spec.meta.slug,
    structure: spec.meta.structure,
    keyword: spec.meta.search?.keyword || null,
    series: spec.meta.series || null,
    beats: spec.beats.map((b) => b.scene),
  };
}

/** 从选题库取 topic → brief → 写工程，并标记 topic 已使用 */
export async function briefFromTopic(projectDir, topicId, {orientation, template, dry = false, overrides = {}} = {}) {
  const topic = getTopic(topicId);
  const brief = topicToBrief(topic, overrides);
  const res = await briefProject(projectDir, brief, {orientation, template, dry});
  if (!dry) {
    const used = useTopic(topicId, {project: res.dir, slug: res.slug});
    res.topic = {id: used.id, status: used.status, useCount: used.useCount};
  }
  return res;
}

export function parseBriefJson(text) {
  try {
    return JSON.parse(text);
  } catch (e) {
    throw new Error(`brief 不是合法 JSON: ${e.message}`);
  }
}

export function briefHelp() {
  return {structures: STRUCTURE_NAMES, structureLabels: Object.fromEntries(Object.entries(STRUCTURES).map(([k, v]) => [k, v.label])), prompt: promptTemplate()};
}

export {promptTemplate, STRUCTURE_NAMES};
