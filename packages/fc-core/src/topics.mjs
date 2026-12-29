// 选题库（P1-4 热点/选题输入层）：本地 JSON 存储，供 fc topic / fc brief 使用
// 存储位置默认 KIT/.state/topics.json，可用 FC_TOPICS 覆盖（测试隔离用）
import fs from 'node:fs';
import path from 'node:path';
import {KIT, readJson, writeJson, ensureDir} from '../pipeline/common.mjs';
import {STRUCTURE_NAMES} from '../../fc-brain/src/index.mjs';
import {industryBonus, topicComplianceHints} from './industry.mjs';

export const TOPIC_STATUSES = ['new', 'used', 'archived'];

const STRUCT_ALIASES = {
  观点: 'opinion',
  反常识: 'debunk',
  案例拆解: 'case',
  案例: 'case',
  避坑清单: 'pitfall',
  避坑: 'pitfall',
  SOP: 'sop',
  sop: 'sop',
  数据解读: 'data',
  数据: 'data',
  怼观点: 'counter',
  反驳: 'counter',
};

const FIELD_ALIASES = {
  标题: 'title',
  title: 'title',
  钩子: 'hook',
  hook: 'hook',
  结构: 'structure',
  structure: 'structure',
  受众: 'audience',
  audience: 'audience',
  目标: 'goal',
  goal: 'goal',
  痛点: 'painPoint',
  painPoint: 'painPoint',
  搜索词: 'searchKeyword',
  searchKeyword: 'searchKeyword',
  收藏理由: 'saveReason',
  saveReason: 'saveReason',
  证据: 'evidence',
  evidence: 'evidence',
  热点词: 'hotWord',
  hotWord: 'hotWord',
  热度: 'heat',
  heat: 'heat',
  来源: 'source',
  source: 'source',
  标签: 'tags',
  tags: 'tags',
  备注: 'note',
  note: 'note',
  方向: 'orientation',
  orientation: 'orientation',
};

export function topicsFile() {
  return process.env.FC_TOPICS || path.join(KIT, '.state', 'topics.json');
}

function nowIso() {
  return new Date().toISOString();
}

export function loadTopics() {
  const data = readJson(topicsFile(), {version: 1, topics: []});
  if (!data || typeof data !== 'object' || !Array.isArray(data.topics)) return {version: 1, topics: [], updatedAt: null};
  return {version: 1, ...data};
}

export function saveTopics(store) {
  const file = topicsFile();
  ensureDir(path.dirname(file));
  writeJson(file, {version: 1, ...store, updatedAt: nowIso()});
  return file;
}

export function hashId(s) {
  let h = 5381;
  for (const ch of String(s)) h = ((h << 5) + h + ch.codePointAt(0)) >>> 0;
  return h.toString(36).slice(0, 6);
}

export function slugId(title) {
  const ascii = String(title || '')
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 32);
  return `t-${ascii || hashId(title)}`;
}

function normEvidenceLoose(v) {
  if (v === undefined || v === null || v === '') return [];
  const arr = Array.isArray(v) ? v : String(v).split(/\s*[;；\n]\s*/).filter(Boolean);
  return arr
    .map((e) => {
      if (typeof e === 'string') {
        const p = e.split(/\s*[｜|]\s*/);
        return p.length >= 2 ? {text: p[0].trim(), source: p.slice(1).join('｜').trim()} : {text: e.trim(), source: ''};
      }
      if (e && typeof e === 'object') return {text: String(e.text || e.t || '').trim(), source: String(e.source || e.src || '').trim()};
      return null;
    })
    .filter((x) => x && x.text);
}

function normTags(v) {
  if (v === undefined || v === null || v === '') return [];
  const arr = Array.isArray(v) ? v : String(v).split(/[,，;；、|]/);
  return arr.map((x) => String(x).trim()).filter(Boolean);
}

/** 把任意输入（对象 / 标题字符串 / CSV 行对象）整理成 topic 字段 */
export function normalizeTopic(raw, {existingIds = new Set(), now = nowIso()} = {}) {
  let r = raw;
  if (typeof r === 'string') r = {title: r};
  if (!r || typeof r !== 'object' || Array.isArray(r)) throw new Error('topic 必须是对象或标题字符串');
  const mapped = {};
  for (const [k, v] of Object.entries(r)) mapped[FIELD_ALIASES[k] || k] = v;
  const title = String(mapped.title || mapped.name || '').trim();
  if (!title) throw new Error('topic 缺少 title');
  let structure = String(mapped.structure || 'opinion').trim();
  structure = STRUCT_ALIASES[structure] || structure;
  if (!STRUCTURE_NAMES.includes(structure)) throw new Error(`topic structure 未知 "${mapped.structure}"，可选: ${STRUCTURE_NAMES.join(', ')}`);
  const status = mapped.status ? String(mapped.status) : 'new';
  if (!TOPIC_STATUSES.includes(status)) throw new Error(`topic status 未知 "${status}"，可选: ${TOPIC_STATUSES.join(', ')}`);
  const heatRaw = mapped.heat === undefined || mapped.heat === '' ? 0 : Number(mapped.heat);
  if (!Number.isFinite(heatRaw)) throw new Error(`topic heat 必须是数字（实际 "${mapped.heat}"）`);
  let id = mapped.id ? String(mapped.id).trim() : slugId(title);
  if (!mapped.id) {
    let base = id;
    let n = 2;
    while (existingIds.has(id)) id = `${base}-${n++}`;
  }
  const topic = {
    id,
    title,
    structure,
    status,
    heat: Math.max(0, Math.min(100, heatRaw)),
    useCount: Number.isFinite(Number(mapped.useCount)) ? Number(mapped.useCount) : 0,
    createdAt: mapped.createdAt || now,
    updatedAt: now,
  };
  for (const k of ['hook', 'audience', 'goal', 'painPoint', 'searchKeyword', 'saveReason', 'hotWord', 'source', 'note', 'orientation', 'brief', 'points', 'quote', 'stat', 'chart', 'compare', 'myth', 'truth', 'theirs', 'rebuttal', 'cta', 'series']) {
    if (mapped[k] !== undefined && mapped[k] !== '' && mapped[k] !== null) topic[k] = mapped[k];
  }
  const evidence = normEvidenceLoose(mapped.evidence);
  if (evidence.length) topic.evidence = evidence;
  const tags = normTags(mapped.tags);
  if (tags.length) topic.tags = tags;
  if (mapped.usedAt) topic.usedAt = mapped.usedAt;
  if (mapped.usedBy) topic.usedBy = mapped.usedBy;
  return topic;
}

/** 新增或按 id 更新一条选题 */
export function addTopic(input, {update = false} = {}) {
  const store = loadTopics();
  const ids = new Set(store.topics.map((t) => t.id));
  const incomingId = input && typeof input === 'object' ? input.id : undefined;
  const existingIdx = update && incomingId ? store.topics.findIndex((t) => t.id === incomingId) : -1;
  if (existingIdx >= 0) {
    const prev = store.topics[existingIdx];
    const otherIds = new Set(store.topics.filter((_, i) => i !== existingIdx).map((t) => t.id));
    const next = normalizeTopic({...prev, ...input, id: prev.id}, {existingIds: otherIds, now: nowIso()});
    next.createdAt = prev.createdAt || next.createdAt;
    store.topics[existingIdx] = next;
    saveTopics(store);
    return {topic: next, updated: true};
  }
  if (incomingId && ids.has(incomingId)) throw new Error(`topic id 已存在: ${incomingId}`);
  const topic = normalizeTopic(input, {existingIds: ids, now: nowIso()});
  store.topics.push(topic);
  saveTopics(store);
  return {topic, updated: false};
}

export function getTopic(id) {
  const t = loadTopics().topics.find((x) => x.id === id);
  if (!t) throw new Error(`找不到 topic: ${id}（用 fc topic list 查看）`);
  return t;
}

export function listTopics({status, structure, tag, all = false, industry = null} = {}) {
  const store = loadTopics();
  return store.topics
    .filter((t) => all || status || t.status !== 'archived')
    .filter((t) => !status || t.status === status)
    .filter((t) => !structure || t.structure === structure)
    .filter((t) => !tag || (t.tags || []).includes(tag))
    .map((t) => {
      const bonus = industry ? industryBonus(t, industry) : 0;
      const b = scoreTopic(t) + bonus;
      return {...t, score: +b.toFixed(2), ...(industry ? {industryBonus: bonus} : {})};
    })
    .sort((a, b) => b.score - a.score || String(b.createdAt).localeCompare(String(a.createdAt)));
}

/** 简单 CSV 解析：支持引号、逗号/Tab 分隔、BOM */
export function parseCsv(text) {
  const clean = String(text || '').replace(/^﻿/, '');
  const rows = [];
  let row = [];
  let cell = '';
  let quoted = false;
  for (let i = 0; i < clean.length; i++) {
    const ch = clean[i];
    if (quoted) {
      if (ch === '"') {
        if (clean[i + 1] === '"') {
          cell += '"';
          i++;
        } else quoted = false;
      } else cell += ch;
    } else if (ch === '"') quoted = true;
    else if (ch === ',') {
      row.push(cell);
      cell = '';
    } else if (ch === '\n' || ch === '\r') {
      if (ch === '\r' && clean[i + 1] === '\n') i++;
      row.push(cell);
      cell = '';
      if (row.some((c) => c.trim() !== '')) rows.push(row);
      row = [];
    } else cell += ch;
  }
  row.push(cell);
  if (row.some((c) => c.trim() !== '')) rows.push(row);
  if (rows.length < 2) return [];
  const headers = rows[0].map((h) => h.trim());
  return rows.slice(1).map((cells) => {
    const o = {};
    headers.forEach((h, i) => {
      const key = FIELD_ALIASES[h] || h;
      o[key] = (cells[i] ?? '').trim();
    });
    return o;
  });
}

/** 批量导入：items 为数组（对象/字符串）或 CSV 文本；返回统计，非法行记录 errors 不中断 */
export function importTopics(items, {format, upsert = false} = {}) {
  const list = typeof items === 'string' ? (format === 'json' ? JSON.parse(items) : parseCsv(items)) : items;
  if (!Array.isArray(list)) throw new Error('import 需要数组或 CSV 文本');
  const result = {total: list.length, added: 0, updated: 0, errors: [], topics: []};
  for (let i = 0; i < list.length; i++) {
    try {
      const res = addTopic(list[i], {update: upsert || Boolean(list[i] && typeof list[i] === 'object' && list[i].id && loadTopics().topics.some((t) => t.id === list[i].id))});
      if (res.updated) result.updated++;
      else result.added++;
      result.topics.push(res.topic);
    } catch (e) {
      result.errors.push({index: i, error: e.message});
    }
  }
  return result;
}

/** 选题打分：热度 + 新鲜度 + 新选题加分 - 已用次数惩罚 (+ 可选行业相关度加成) */
export function scoreTopic(t, now = Date.now(), industry = null) {
  const heat = Number(t.heat) || 0;
  const created = Date.parse(t.createdAt || '') || now;
  const ageDays = Math.max(0, (now - created) / 86400000);
  const recency = Math.max(0, 10 - ageDays);
  const usedPenalty = (Number(t.useCount) || 0) * 15;
  const statusBonus = t.status === 'new' ? 10 : t.status === 'used' ? -5 : -100;
  const bonus = industry ? industryBonus(t, industry) : 0;
  return +(heat + recency + statusBonus - usedPenalty + bonus).toFixed(2);
}

/** 选题推荐：按结构/标签/最低热度过滤，热度+新鲜度-已用惩罚 + 结构轮换 */
export function pickTopic({structure, tag, minHeat = 0, includeUsed = false, excludeIds = [], industry = null} = {}) {
  const used = new Set(excludeIds);
  const store = loadTopics();
  const pool = store.topics
    .filter((t) => t.status !== 'archived')
    .filter((t) => includeUsed || (t.status !== 'used' && (Number(t.useCount) || 0) === 0))
    .filter((t) => !structure || t.structure === structure)
    .filter((t) => !tag || (t.tags || []).includes(tag))
    .filter((t) => (Number(t.heat) || 0) >= Number(minHeat || 0))
    .filter((t) => !used.has(t.id))
    .map((t) => ({...t, score: scoreTopic(t, Date.now(), industry), ...(industry ? {industryBonus: industryBonus(t, industry)} : {})}))
    .sort((a, b) => b.score - a.score || String(b.createdAt).localeCompare(String(a.createdAt)));
  if (!pool.length) return null;
  // 结构轮换：优先最近没用过的结构（按已用次数的结构分布），同分时冷却更久的结构优先
  const structureLastUsed = {};
  for (const t of store.topics) {
    if (t.usedAt && t.usedBy) {
      const cur = structureLastUsed[t.structure] || '';
      if (t.usedAt > cur) structureLastUsed[t.structure] = t.usedAt;
    }
  }
  const top = pool[0].score;
  const close = pool.filter((t) => top - t.score <= 5);
  close.sort((a, b) => String(structureLastUsed[a.structure] || '').localeCompare(String(structureLastUsed[b.structure] || '')) || b.score - a.score);
  const picked = close[0];
  const reason = {heat: picked.heat, score: picked.score, structureLastUsed: structureLastUsed[picked.structure] || null};
  if (industry) {
    reason.industry = industry.id;
    reason.industryBonus = picked.industryBonus || 0;
    const hints = topicComplianceHints(picked, industry);
    if (hints.length) reason.complianceHints = [...(hints || []), '（仅提示，不阻断生产）'];
  }
  return {...picked, reason};
}

/** 标记选题已使用（fc brief 成功后调用） */
export function useTopic(id, {project, slug} = {}) {
  const store = loadTopics();
  const idx = store.topics.findIndex((t) => t.id === id);
  if (idx < 0) throw new Error(`找不到 topic: ${id}`);
  const t = store.topics[idx];
  const at = nowIso();
  store.topics[idx] = {
    ...t,
    status: 'used',
    useCount: (Number(t.useCount) || 0) + 1,
    usedAt: at,
    usedBy: project || t.usedBy || null,
    ...(slug ? {usedSlug: slug} : {}),
    updatedAt: at,
  };
  saveTopics(store);
  return store.topics[idx];
}

/** topic → brief（topic.brief 里的结构化正文优先，其次平铺字段） */
export function topicToBrief(topic, overrides = {}) {
  if (!topic || typeof topic !== 'object') throw new Error('topicToBrief 需要 topic 对象');
  const base = topic.brief && typeof topic.brief === 'object' ? topic.brief : {};
  const mapped = {
    title: topic.title,
    ...(topic.orientation ? {orientation: topic.orientation} : {}),
    structure: topic.structure || 'opinion',
    ...(topic.audience ? {audience: topic.audience} : {}),
    ...(topic.goal ? {goal: topic.goal} : {}),
    ...(topic.hook ? {hook: topic.hook} : topic.painPoint ? {hook: `还在为「${topic.painPoint}」发愁？`} : {}),
    ...(topic.searchKeyword ? {searchKeyword: topic.searchKeyword} : {}),
    ...(topic.saveReason ? {saveReason: topic.saveReason} : {}),
    ...(topic.evidence?.length ? {evidence: topic.evidence} : {}),
    ...(topic.series ? {series: topic.series} : {}),
    ...(topic.points ? {points: topic.points} : {}),
    ...(topic.quote ? {quote: topic.quote} : {}),
    ...(topic.stat !== undefined ? {stat: topic.stat} : {}),
    ...(topic.chart ? {chart: topic.chart} : {}),
    ...(topic.compare ? {compare: topic.compare} : {}),
    ...(topic.myth ? {myth: topic.myth} : {}),
    ...(topic.truth ? {truth: topic.truth} : {}),
    ...(topic.theirs ? {theirs: topic.theirs} : {}),
    ...(topic.rebuttal ? {rebuttal: topic.rebuttal} : {}),
    ...(topic.cta ? {cta: topic.cta} : {}),
  };
  return {...base, ...mapped, ...overrides};
}
