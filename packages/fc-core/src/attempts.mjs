// 生产记录：每次 LLM 调用的完整 prompt / 原始响应 / 解析结果 / 模型 / usage / 校验错误 / 重试
import fs from 'node:fs';
import path from 'node:path';
import {ensureDir, writeJson, readJson, exists} from '../pipeline/common.mjs';

export const ATTEMPTS_DIR = 'scripts/director/attempts';
export const ATTEMPTS_INDEX = 'scripts/director/index.json';

/** 构造一条 attempt 记录（字段稳定，便于后续 out/production-record.json 汇总） */
export function makeAttempt({kind, attempt, model = null, prompt = '', response = '', parsed = null, validationErrors = [], error = null, usage = null, stopReason = null, ok = false, extra = {}}) {
  return {
    version: 1,
    at: new Date().toISOString(),
    kind,
    attempt,
    ok: !!ok,
    model,
    stopReason: stopReason || null,
    usage: usage || null,
    prompt: String(prompt || ''),
    response: String(response || ''),
    parsed: parsed === undefined ? null : parsed,
    validationErrors: Array.isArray(validationErrors) ? validationErrors : [],
    error: error ? String(error) : null,
    ...extra,
  };
}

function nextSeq(root) {
  const dir = path.join(root, ATTEMPTS_DIR);
  if (!exists(dir)) return 1;
  const nums = fs
    .readdirSync(dir)
    .map((f) => parseInt(f.slice(0, 4), 10))
    .filter(Number.isFinite);
  return nums.length ? Math.max(...nums) + 1 : 1;
}

/**
 * 把一次运行的 attempt 列表写入工程 scripts/director/attempts/ 并追加到 scripts/director/index.json
 * 返回 {ok, runId, files, index}
 */
export function writeAttempts(root, {attemptsLog = [], meta = {}, append = true} = {}) {
  if (!root || !attemptsLog.length) return {ok: false, runId: null, files: [], index: null};
  const dir = path.join(root, ATTEMPTS_DIR);
  ensureDir(dir);
  const seq0 = append ? nextSeq(root) : 1;
  const indexFile = path.join(root, ATTEMPTS_INDEX);
  let index = append && exists(indexFile) ? readJson(indexFile, null) : null;
  if (!index || index.version !== 1) index = {version: 1, createdAt: new Date().toISOString(), runs: []};
  if (!Array.isArray(index.runs)) index.runs = [];
  const runId = index.runs.length + 1;
  const files = [];
  const calls = [];
  attemptsLog.forEach((rec, i) => {
    const seq = seq0 + i;
    const kind = rec.kind || 'llm';
    const attempt = rec.attempt ?? 1;
    const file = path.join(dir, `${String(seq).padStart(4, '0')}-${kind}-a${attempt}.json`);
    writeJson(file, {...rec, seq});
    files.push(file);
    calls.push({
      seq,
      kind,
      attempt,
      ok: !!rec.ok,
      model: rec.model || null,
      usage: rec.usage || null,
      validationErrors: rec.validationErrors || [],
      error: rec.error || null,
      file: path.relative(root, file),
    });
  });
  const outTokens = attemptsLog.reduce((n, r) => n + Number(r.usage?.output_tokens || 0), 0);
  const inTokens = attemptsLog.reduce((n, r) => n + Number(r.usage?.input_tokens || 0), 0);
  const run = {
    runId,
    at: new Date().toISOString(),
    ...meta,
    totalCalls: calls.length,
    retries: {analyst: Math.max(0, calls.filter((c) => c.kind === 'analyst').length - 1), director: Math.max(0, calls.filter((c) => c.kind === 'director' || c.kind === 'brief').length - 1)},
    usage: {input_tokens: inTokens, output_tokens: outTokens},
    calls,
  };
  index.runs.push(run);
  index.updatedAt = new Date().toISOString();
  writeJson(indexFile, index);
  return {ok: true, runId, files, index: path.relative(root, indexFile)};
}
