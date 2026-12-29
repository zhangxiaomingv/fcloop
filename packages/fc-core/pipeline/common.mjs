// FC Pipeline v2 — 共享工具（路径 / 命令 / JSON / 参数）
import fs from 'node:fs';
import path from 'node:path';
import {execFileSync, spawnSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';
import os from 'node:os';

const KIT_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..', '..');
export const KIT = KIT_ROOT;
export const KIT_PACKAGES = path.join(KIT, 'packages');
export const KIT_CORE = path.join(KIT_PACKAGES, 'fc-core');
export const KIT_PIPELINE = path.join(KIT_CORE, 'pipeline');
export const KIT_SCRIPTS = path.join(KIT_CORE, 'scripts');
export const KIT_SPEC = path.join(KIT_PACKAGES, 'fc-spec');
export const KIT_SCENES = path.join(KIT_PACKAGES, 'fc-scenes');
export const KIT_ASSETS = path.join(KIT_PACKAGES, 'fc-assets', 'assets');
export const KIT_TEMPLATES = path.join(KIT_PACKAGES, 'fc-templates');
export const KIT_BIN = path.join(KIT, 'bin', 'fc.mjs');

export const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const BOOL_FLAGS = new Set(['force', 'frames', 'strict', 'review', 'reviewStrict', 'noDeliver', 'noTransitions', 'help', 'allowKitMismatch', 'resume', 'repeat', 'list', 'noCache', 'json', 'write', 'allowSimilar', 'quiet', 'all', 'dryRun', 'dry', 'prompt', 'includeUsed', 'asBrief', 'upsert', 'allowMedia']);
export function parseArgs(argv) {
  const _ = [];
  const flags = {};
  for (let k = 0; k < argv.length; k++) {
    const a = argv[k];
    if (a.startsWith('--')) {
      const i = a.indexOf('=');
      if (i >= 0) flags[a.slice(2, i)] = a.slice(i + 1);
      else {
        const key = a.slice(2);
        const next = argv[k + 1];
        if (!BOOL_FLAGS.has(key) && next !== undefined && (!next.startsWith('-') || next === '-')) {
          flags[key] = next;
          k++;
        } else flags[key] = true;
      }
    } else _.push(a);
  }
  return {_: _, flags};
}

export function log(...a) {
  console.log('•', ...a);
}
export function warn(...a) {
  console.warn('!', ...a);
}

export function ensureDir(dir) {
  fs.mkdirSync(dir, {recursive: true});
}

export function readJson(file, fallback) {
  try {
    return JSON.parse(fs.readFileSync(file, 'utf8'));
  } catch (e) {
    if (fallback !== undefined) return fallback;
    throw new Error(`读取 JSON 失败: ${file} (${e.message})`);
  }
}

export function writeJson(file, data, pretty = true) {
  ensureDir(path.dirname(file));
  fs.writeFileSync(file, JSON.stringify(data, null, pretty ? 1 : 0) + '\n');
}

export function exists(p) {
  try {
    fs.accessSync(p);
    return true;
  } catch {
    return false;
  }
}

export function resolveProject(arg) {
  const p = path.resolve(arg || process.cwd());
  if (!fs.existsSync(p) || !fs.statSync(p).isDirectory()) {
    throw new Error(`工程目录不存在: ${p}`);
  }
  return p;
}

export function run(cmd, args, opts = {}) {
  const r = spawnSync(cmd, args, {stdio: opts.capture ? ['ignore', 'pipe', 'pipe'] : 'inherit', encoding: 'utf8', cwd: opts.cwd, env: {...process.env, ...(opts.env || {})}});
  if (r.error) throw r.error;
  if (opts.allowFail) return r;
  if (r.status !== 0) {
    const detail = opts.capture ? `\n${(r.stderr || '').slice(-1200)}` : '';
    throw new Error(`命令失败 (${r.status}): ${cmd} ${args.join(' ')}${detail}`);
  }
  return r;
}

export function ffprobeDur(file) {
  const out = execFileSync('ffprobe', ['-v', 'error', '-show_entries', 'format=duration', '-of', 'default=nw=1:nk=1', file], {encoding: 'utf8'});
  const d = parseFloat(out.trim());
  if (!isFinite(d)) throw new Error(`ffprobe 取不到时长: ${file}`);
  return d;
}

export function slugify(s) {
  return String(s || '')
    .trim()
    .replace(/[\\/:*?"<>|\s]+/g, '-')
    .replace(/-+/g, '-')
    .replace(/^-|-$/g, '');
}

export function loadConfig(root) {
  const cfg = readJson(path.join(root, 'fc.config.json'), {});
  return {
    comp: cfg.comp || 'Main',
    coverComp: cfg.coverComp || 'Cover',
    concurrency: cfg.concurrency ?? 4,
    crf: cfg.crf ?? 20,
    slug: cfg.slug || path.basename(root),
    ...cfg,
  };
}

export function today() {
  const d = new Date();
  const z = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}${z(d.getMonth() + 1)}${z(d.getDate())}`;
}

export {os};
