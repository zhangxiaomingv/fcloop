// 文案层：原文 / 语音转写稿 → 口播稿（scriptwriter LLM 改写 + 确定性校验）
// 口播稿是导演的唯一输入（导演规则：口播逐字摘自原文），所以改写必须发生在导演之前。
import fs from 'node:fs';
import path from 'node:path';
import {renderPromptTemplate} from '../../fc-brain/src/index.mjs';
import {callArticleLLM, extractJson} from './article.mjs';
import {makeAttempt, writeAttempts} from './attempts.mjs';
import {ensureDir, writeJson} from '../pipeline/common.mjs';

export const SCRIPT_DEFAULTS = {
  maxSentenceChars: 26, // 每个短句上限（按标点切分）
  maxSubtitleChars: 13, // 字幕每行上限（与 spec.captions.maxChars 一致）
  charsPerSecond: 4.3, // 口播时长估算：字数 / 4.3
  hookCount: 3,
};

/** 口播字数：去掉空白、标点、符号（中文按字、英文数字按字符） */
export function spokenChars(text) {
  return String(text || '').replace(/[\s\p{P}\p{S}]/gu, '').length;
}

const charLen = (s) => [...String(s || '')].length;

/** 按标点把一段文本切成短句（保留结尾标点） */
export function splitClauses(text) {
  const out = [];
  for (const para of String(text || '').split(/\n+/)) {
    const p = para.trim();
    if (!p) continue;
    const parts = p.match(/[^，。！？；：,.!?;:]+[，。！？；：,.!?;:]*/g) || [p];
    for (const t of parts) {
      const c = t.trim();
      if (c) out.push(c);
    }
  }
  return out;
}

const FILLER_CHARS = '嗯呃额唔诶哎唉哦噢';
const FILLER_PHRASES = ['怎么说呢', '就是说', '然后呢', '那个什么呢', '你知道吧', '你懂吧', '我跟你讲', '说白了就是', '反正吧', '其实吧', '那个那个', '这个这个', '对吧', '是吧'];

/**
 * 语音转写稿去口水：删口吃重复、独立口头禅、独立语气词，整理标点与空白。
 * 返回 {text, removed}（removed 列出删掉的类型，便于在报告/记录里回溯）
 */
export function deFillTranscript(input) {
  let s = String(input || '').replace(/\r\n?/g, '\n');
  const removed = [];
  const bump = (w) => {
    const k = String(w || '').trim();
    if (k && !removed.includes(k)) removed.push(k);
  };
  // 1) 口吃：3 次以上任意 1–3 字重复；2 次只针对高频口吃字/词
  s = s.replace(/([一-鿿]{1,3})\1{2,}/g, (m, w) => {
    bump(w);
    return w;
  });
  s = s.replace(/(我|你|他|她|它|就|是|那|这|然后|我们|你们|他们)\1+/g, (m, w) => {
    bump(w);
    return w;
  });
  // 2) 独立口头禅短语
  for (const ph of FILLER_PHRASES) {
    const re = new RegExp(`(^|[\\s，。！？、；：,.!?;:])${ph}[，、,\\s]*`, 'g');
    s = s.replace(re, (m, p) => {
      bump(ph);
      return p;
    });
  }
  // 2b) 后接逗号的独立插词（那个，/然后，/就是，…），只在标点前删，避免误删「那个 App」这类定语
  for (const ph of ['那个', '这个', '然后', '所以', '就是', '反正', '其实']) {
    const re = new RegExp(`(^|[\\s，。！？、；：,.!?;:])${ph}[，、,]\\s*`, 'g');
    s = s.replace(re, (m, p) => {
      bump(ph);
      return p;
    });
  }
  // 3) 独立语气词（句首/标点后，后接标点或空白；不误删句尾语气）
  const fc = `[${FILLER_CHARS}]`;
  s = s.replace(new RegExp(`(^|[\\s，。！？、；：,.!?;:])(${fc}+)[，、,\\s]*`, 'g'), (m, p, ph) => {
    bump(ph);
    return p;
  });
  // 4) 整理标点与空白
  s = s.replace(/[ \t]+/g, ' ');
  s = s.replace(/ *\n */g, '\n').replace(/\n{2,}/g, '\n');
  s = s.replace(/([，、；：])\1+/g, '$1');
  s = s.replace(/，\s*([。！？])/g, '$1').replace(/、\s*([。！？])/g, '$1');
  s = s.replace(/([。！？])\1+/g, '$1');
  s = s.replace(/^[，、；：\s]+/gm, '').replace(/[，、；：\s]+$/gm, '');
  s = s.replace(/\n{2,}/g, '\n').trim();
  return {text: s, removed};
}

/**
 * 校验并规范化 scriptwriter 输出。
 * 返回 {errs, warnings, script}；script 为规范化后的口播稿。
 */
export function validateScript(raw, opts = {}) {
  const max = Number(opts.maxSentenceChars) || SCRIPT_DEFAULTS.maxSentenceChars;
  const hookCount = Number(opts.hookCount) || SCRIPT_DEFAULTS.hookCount;
  const cps = Number(opts.charsPerSecond) || SCRIPT_DEFAULTS.charsPerSecond;
  const errs = [];
  const warnings = [];
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return {errs: ['输出必须是 JSON 对象'], warnings, script: null};
  const rawSent = Array.isArray(raw.sentences) ? raw.sentences : [];
  let sentences = [];
  for (const s of rawSent) {
    const o = typeof s === 'string' ? {text: s} : s && typeof s === 'object' ? s : null;
    if (!o) continue;
    const t = String(o.text ?? '').trim();
    if (!t) continue;
    const em = Array.isArray(o.emphasis)
      ? o.emphasis.map((x) => String(x).trim()).filter(Boolean)
      : typeof o.emphasis === 'string' && o.emphasis
        ? [o.emphasis.trim()]
        : [];
    const beat = String(o.beat || '').trim();
    sentences.push({text: t, emphasis: [...new Set(em)], ...(beat ? {beat} : {})});
  }
  let voiceover = String(raw.voiceover ?? '').trim();
  if (!sentences.length && voiceover) {
    for (const c of splitClauses(voiceover)) sentences.push({text: c, emphasis: []});
    warnings.push('sentences 缺失，已按标点从 voiceover 自动切句');
  }
  if (!sentences.length) errs.push('sentences 不能为空');
  // 超长句：先按逗号/顿号等自动拆；拆不出合法短句则报错交给重试
  const fixed = [];
  for (const s of sentences) {
    if (charLen(s.text) <= max) {
      fixed.push(s);
      continue;
    }
    const parts = splitClauses(s.text);
    if (parts.length <= 1) {
      errs.push(`句子超过 ${max} 字且无法按标点拆分：「${s.text}」`);
      fixed.push(s);
      continue;
    }
    const packed = [];
    let cur = '';
    let curLen = 0;
    let ok = true;
    for (const p of parts) {
      const pl = charLen(p);
      if (pl > max) {
        ok = false;
        break;
      }
      if (cur && curLen + pl > max) {
        packed.push(cur);
        cur = '';
        curLen = 0;
      }
      cur += p;
      curLen += pl;
    }
    if (!ok) {
      errs.push(`句子里有超过 ${max} 字且无标点可断的分句：「${s.text}」`);
      fixed.push(s);
      continue;
    }
    if (cur) packed.push(cur);
    warnings.push(`超长句已按标点拆成 ${packed.length} 句：「${s.text.slice(0, 18)}…」`);
    for (const p of packed) fixed.push({text: p, emphasis: s.emphasis.filter((e) => p.includes(e)), ...(s.beat ? {beat: s.beat} : {})});
  }
  sentences = fixed;
  if (!voiceover && sentences.length) {
    const groups = [];
    for (const s of sentences) {
      const g = groups[groups.length - 1];
      if (g && (g.beat || '') === (s.beat || '')) g.texts.push(s.text);
      else groups.push({beat: s.beat || '', texts: [s.text]});
    }
    voiceover = groups.map((g) => g.texts.join('')).join('\n');
    warnings.push('voiceover 缺失，已按 sentences 拼接');
  }
  const norm = (t) => String(t || '').replace(/\s+/g, '');
  const nv = norm(voiceover);
  let cursor = 0;
  for (let i = 0; i < sentences.length; i++) {
    const nt = norm(sentences[i].text);
    const at = nv.indexOf(nt, cursor);
    if (at < 0) {
      errs.push(`第 ${i + 1} 句必须原样出现在 voiceover 中且按顺序：「${sentences[i].text}」`);
      break;
    }
    cursor = at + nt.length;
  }
  for (const s of sentences) {
    const before = s.emphasis.length;
    s.emphasis = s.emphasis.filter((e) => s.text.includes(e));
    if (s.emphasis.length !== before) warnings.push(`已移除不在句中的高亮词：「${s.text.slice(0, 18)}」`);
  }
  const hooks = (Array.isArray(raw.hooks) ? raw.hooks : [])
    .map((h) => (typeof h === 'string' ? h.trim() : h && typeof h === 'object' ? String(h.text || h.hook || '').trim() : ''))
    .filter(Boolean);
  if (!hooks.length) errs.push(`hooks 至少给出 1 个钩子选项（建议 ${hookCount} 个）`);
  else if (hooks.length < hookCount) warnings.push(`hooks 只有 ${hooks.length} 个（要求 ${hookCount} 个）`);
  let hookChosen = Number(raw.hookChosen) || 1;
  hookChosen = Math.min(Math.max(1, hookChosen), Math.max(1, hooks.length));
  const chosen = hooks[hookChosen - 1];
  if (chosen && sentences.length) {
    const h = norm(chosen);
    const first = norm(sentences[0].text);
    const probe = h.slice(0, Math.min(4, h.length));
    if (probe && !first.includes(probe) && !h.includes(first.slice(0, Math.min(4, first.length)))) {
      warnings.push('口播第一句不是所选钩子（建议以钩子开头）');
    }
  }
  const spoken = spokenChars(voiceover);
  const durationEstimate = Math.round((spoken / cps) * 10) / 10;
  const llmDur = Number(raw.durationEstimate);
  if (Number.isFinite(llmDur) && llmDur > 0 && Math.abs(llmDur - durationEstimate) > Math.max(3, durationEstimate * 0.25)) {
    warnings.push(`durationEstimate ${llmDur}s 与字数估算 ${durationEstimate}s 偏差较大，已按字数重算`);
  }
  const script = {
    title: String(raw.title || '').trim(),
    voiceover,
    sentences,
    hooks,
    hookChosen,
    durationEstimate,
    spokenChars: spoken,
    removed: Array.isArray(raw.removed) ? raw.removed.map(String).filter(Boolean) : [],
    notes: String(raw.notes || '').trim(),
  };
  return {errs, warnings, script};
}

/** 口播稿里所有高亮词（去重，供 spec.captions.emphasis 合并） */
export function scriptEmphasis(res) {
  const s = res?.script || res;
  const list = [];
  for (const sent of Array.isArray(s?.sentences) ? s.sentences : []) {
    for (const e of Array.isArray(sent.emphasis) ? sent.emphasis : []) {
      const w = String(e).trim();
      if (w && !list.includes(w)) list.push(w);
    }
  }
  return list;
}

/**
 * 原文 / 转写稿 → 口播稿（scriptwriter LLM，带校验重试）。
 * opts: {model, maxTokens, timeoutMs, maxAttempts=2, title, sourceKind='article'|'transcript', orientation, log, fetchImpl, maxSentenceChars, hookCount, charsPerSecond}
 */
export async function articleToScript(source, opts = {}) {
  const rawText = String(source || '').trim();
  if (!rawText) throw new Error('口播稿输入为空');
  const {
    model,
    maxTokens = 8192,
    timeoutMs = 180000,
    maxAttempts = 2,
    title = '',
    sourceKind = 'article',
    orientation = 'vertical',
    log = () => {},
    fetchImpl = fetch,
    maxSentenceChars = SCRIPT_DEFAULTS.maxSentenceChars,
    hookCount = SCRIPT_DEFAULTS.hookCount,
    charsPerSecond = SCRIPT_DEFAULTS.charsPerSecond,
  } = opts;
  const vars = {
    TITLE: title || '（未指定，可自拟）',
    SOURCE_KIND: sourceKind,
    ORIENTATION: orientation,
    MAX_SENTENCE_CHARS: String(maxSentenceChars),
    HOOK_COUNT: String(hookCount),
    CHARS_PER_SECOND: String(charsPerSecond),
    RAW: rawText,
  };
  const basePrompt = renderPromptTemplate('scriptwriter.md', vars);
  let prompt = basePrompt;
  const attemptsLog = [];
  let lastErr = null;
  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
    log(`口播稿改写（scriptwriter 第 ${attempt}/${maxAttempts} 次）…`);
    let res = null;
    let parsed = null;
    let errs = [];
    try {
      res = await callArticleLLM(prompt, {model, maxTokens, timeoutMs, fetchImpl, system: '你是短视频口播稿编剧，只输出严格 JSON。'});
      parsed = extractJson(res.text);
      const v = validateScript(parsed, {maxSentenceChars, hookCount, charsPerSecond});
      errs = v.errs;
      attemptsLog.push(makeAttempt({kind: 'scriptwriter', attempt, model: res.model, prompt, response: res.text, parsed, validationErrors: errs, ok: !errs.length, usage: res.usage}));
      if (!errs.length) {
        const out = {script: v.script, warnings: v.warnings, model: res.model, usage: res.usage, attempts: attempt, attemptsLog};
        log(
          `口播稿: ${v.script.sentences.length} 个短句 · ${v.script.spokenChars} 字 · 预估 ${v.script.durationEstimate}s · 钩子 ${v.script.hooks.length} 个` +
            (v.warnings.length ? ` · 提醒 ${v.warnings.length}` : '')
        );
        return out;
      }
      lastErr = new Error(`口播稿未通过校验（第 ${attempt} 次）: ${errs.join(' | ')}`);
    } catch (e) {
      errs = [e.message];
      attemptsLog.push(makeAttempt({kind: 'scriptwriter', attempt, model: res?.model || model || null, prompt, response: res?.text || '', parsed, validationErrors: [], error: e.message, ok: false, usage: res?.usage || null}));
      lastErr = e;
    }
    log(`口播稿第 ${attempt} 次未通过: ${errs.join(' | ')}`);
    prompt = `${basePrompt}\n\n## 上一次输出的问题（必须全部修正后重新输出完整 JSON）\n${errs.map((e) => `- ${e}`).join('\n')}`;
  }
  lastErr = lastErr || new Error('口播稿改写失败');
  lastErr.attemptsLog = attemptsLog;
  throw lastErr;
}

/** 把口播稿写入工程 scripts/script.json + scripts/script.md（script.md 就是导演逐字使用的口播稿） */
export function writeScriptFiles(projectDir, res, extra = {}) {
  if (!projectDir || !res || !res.script) return null;
  const dir = path.join(path.resolve(projectDir), 'scripts');
  ensureDir(dir);
  const jsonFile = path.join(dir, 'script.json');
  const mdFile = path.join(dir, 'script.md');
  writeJson(jsonFile, {
    version: 1,
    at: new Date().toISOString(),
    ...extra,
    ...res.script,
    warnings: Array.isArray(res.warnings) ? res.warnings : [],
    model: res.model || null,
  });
  fs.writeFileSync(mdFile, `${res.script.voiceover}\n`);
  if (Array.isArray(res.attemptsLog) && res.attemptsLog.length) {
    try {
      writeAttempts(path.resolve(projectDir), {attemptsLog: res.attemptsLog, meta: {kind: 'scriptwriter'}});
    } catch {}
  }
  return {jsonFile, mdFile};
}
