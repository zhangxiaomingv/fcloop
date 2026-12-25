// FC Pipeline v2 — 阶段状态 / 原子写 / 工程锁 / 台账锁
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import os from 'node:os';
import {ensureDir, exists, readJson} from './common.mjs';

export const STAGE_ORDER = ['assets', 'voice', 'build', 'preview', 'render', 'post', 'qc'];
const STATE_DIR = '.fc';
const STATE_FILE = 'state.json';
const LOCK_FILE = 'lock';

export function sha256(data) {
  return crypto.createHash('sha256').update(data).digest('hex');
}
export function sha256File(file) {
  return sha256(fs.readFileSync(file));
}
export function stableStringify(v) {
  if (Array.isArray(v)) return '[' + v.map(stableStringify).join(',') + ']';
  if (v && typeof v === 'object') return '{' + Object.keys(v).sort().map((k) => JSON.stringify(k) + ':' + stableStringify(v[k])).join(',') + '}';
  return JSON.stringify(v);
}
export function hashInputs(parts) {
  return sha256(stableStringify(parts));
}
export function atomicWriteFile(file, data, mode) {
  ensureDir(path.dirname(file));
  const tmp = `${file}.tmp-${process.pid}-${crypto.randomBytes(4).toString('hex')}`;
  fs.writeFileSync(tmp, data, mode ? {mode} : undefined);
  fs.renameSync(tmp, file);
}
export function atomicWriteJson(file, data, pretty = true) {
  atomicWriteFile(file, JSON.stringify(data, null, pretty ? 1 : 0) + '\n');
}
export function atomicCopy(from, to) {
  ensureDir(path.dirname(to));
  const tmp = `${to}.tmp-${process.pid}-${crypto.randomBytes(4).toString('hex')}`;
  fs.copyFileSync(from, tmp);
  fs.renameSync(tmp, to);
}

// ---------- project state ----------
function stateFile(root) {
  return path.join(root, STATE_DIR, STATE_FILE);
}
export function readState(root) {
  return readJson(stateFile(root), {version: 1, stages: {}});
}
export function writeState(root, state) {
  state.version = 1;
  state.updatedAt = new Date().toISOString();
  atomicWriteJson(stateFile(root), state, true);
}
function outputInfo(root, f) {
  const abs = path.isAbsolute(f) ? f : path.join(root, f);
  return {path: path.relative(root, abs), exists: exists(abs), size: exists(abs) ? fs.statSync(abs).size : 0};
}
export function isStageFresh(root, stage, fp, outputs = []) {
  const st = readState(root).stages?.[stage];
  if (!st || st.status !== 'done' || st.fingerprint !== fp) return false;
  if (!outputs.length) return true;
  return outputs.every((f) => {
    const abs = path.isAbsolute(f) ? f : path.join(root, f);
    return exists(abs) && fs.statSync(abs).size > 0;
  });
}
export function stageInfo(root, stage) {
  return readState(root).stages?.[stage] || null;
}
export function beginStage(root, stage, fp, meta = {}) {
  const state = readState(root);
  state.stages = state.stages || {};
  state.stages[stage] = {status: 'running', fingerprint: fp, startedAt: new Date().toISOString(), pid: process.pid, ...meta};
  writeState(root, state);
}
export function completeStage(root, stage, fp, outputs = [], extra = {}) {
  const state = readState(root);
  state.stages = state.stages || {};
  state.stages[stage] = {
    status: 'done',
    fingerprint: fp,
    startedAt: state.stages[stage]?.startedAt || new Date().toISOString(),
    finishedAt: new Date().toISOString(),
    outputs: outputs.map((f) => outputInfo(root, f)),
    ...extra,
  };
  writeState(root, state);
}
export function failStage(root, stage, err) {
  const state = readState(root);
  state.stages = state.stages || {};
  state.stages[stage] = {...(state.stages[stage] || {}), status: 'failed', failedAt: new Date().toISOString(), error: String(err?.message || err).slice(0, 500)};
  writeState(root, state);
}
export function invalidateFrom(root, fromStage) {
  const idx = STAGE_ORDER.indexOf(fromStage);
  if (idx < 0) throw new Error(`未知阶段 "${fromStage}"，可选: ${STAGE_ORDER.join(', ')}`);
  const state = readState(root);
  const dropped = [];
  for (const s of STAGE_ORDER.slice(idx)) {
    if (state.stages?.[s]) {
      delete state.stages[s];
      dropped.push(s);
    }
  }
  writeState(root, state);
  return STAGE_ORDER.slice(idx);
}

// ---------- locks ----------
function sleepSync(ms) {
  Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms);
}
function pidAlive(pid) {
  if (!pid || pid === process.pid) return false;
  try {
    process.kill(pid, 0);
    return true;
  } catch (e) {
    return e.code === 'EPERM';
  }
}
export function withLock(lockFile, fn, {timeoutMs = 0, staleMs = 6 * 3600 * 1000, label = 'lock'} = {}) {
  ensureDir(path.dirname(lockFile));
  const token = `${process.pid}-${crypto.randomBytes(6).toString('hex')}`;
  const deadline = Date.now() + timeoutMs;
  for (;;) {
    try {
      const fd = fs.openSync(lockFile, 'wx');
      fs.writeFileSync(fd, JSON.stringify({pid: process.pid, host: os.hostname(), token, at: Date.now(), label}));
      fs.closeSync(fd);
      break;
    } catch (e) {
      if (e.code !== 'EEXIST') throw e;
      let holder = null;
      try {
        holder = JSON.parse(fs.readFileSync(lockFile, 'utf8'));
      } catch {}
      const stale = !holder || !pidAlive(holder.pid) || (holder.host === os.hostname() && Date.now() - (holder.at || 0) > staleMs);
      if (stale) {
        try {
          fs.unlinkSync(lockFile);
        } catch {}
        continue;
      }
      if (Date.now() >= deadline) {
        throw new Error(`${label} 被进程 ${holder?.pid ?? '?'} 占用（${lockFile}）；同一工程禁止并发运行，可用 --wait 等待或稍后重试`);
      }
      sleepSync(250);
    }
  }
  try {
    return fn();
  } finally {
    try {
      const cur = JSON.parse(fs.readFileSync(lockFile, 'utf8'));
      if (cur.token === token) fs.unlinkSync(lockFile);
    } catch {}
  }
}
export function withProjectLock(root, fn, opts = {}) {
  return withLock(path.join(root, STATE_DIR, LOCK_FILE), fn, {label: '工程锁', ...opts});
}
export async function withLockAsync(lockFile, fn, {timeoutMs = 0, staleMs = 6 * 3600 * 1000, label = 'lock'} = {}) {
  ensureDir(path.dirname(lockFile));
  const token = `${process.pid}-${crypto.randomBytes(6).toString('hex')}`;
  const deadline = Date.now() + timeoutMs;
  for (;;) {
    try {
      const fd = fs.openSync(lockFile, 'wx');
      fs.writeFileSync(fd, JSON.stringify({pid: process.pid, host: os.hostname(), token, at: Date.now(), label}));
      fs.closeSync(fd);
      break;
    } catch (e) {
      if (e.code !== 'EEXIST') throw e;
      let holder = null;
      try {
        holder = JSON.parse(fs.readFileSync(lockFile, 'utf8'));
      } catch {}
      const stale = !holder || !pidAlive(holder.pid) || (holder.host === os.hostname() && Date.now() - (holder.at || 0) > staleMs);
      if (stale) {
        try {
          fs.unlinkSync(lockFile);
        } catch {}
        continue;
      }
      if (Date.now() >= deadline) {
        throw new Error(`${label} 被进程 ${holder?.pid ?? '?'} 占用（${lockFile}）；同一工程禁止并发运行，可用 --wait=<ms> 等待或稍后重试`);
      }
      await new Promise((r) => setTimeout(r, 250));
    }
  }
  try {
    return await fn();
  } finally {
    try {
      const cur = JSON.parse(fs.readFileSync(lockFile, 'utf8'));
      if (cur.token === token) fs.unlinkSync(lockFile);
    } catch {}
  }
}
export function withProjectLockAsync(root, fn, opts = {}) {
  return withLockAsync(path.join(root, STATE_DIR, LOCK_FILE), fn, {label: '工程锁', ...opts});
}
