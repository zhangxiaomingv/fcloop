// 本地素材库索引：扫描素材目录里的视频/图片，ffprobe 取时长/分辨率，按文件名生成 id/标题/标签。
// 导演在选镜头前能看到素材库清单（id/标题/标签/时长/横竖/文件路径），直接按语义挑镜头并声明 assets。
// 索引文件：<dir>/index.json，结构 {version:1, dir, generatedAt, entries:[{id,file,path,kind,title,tags,desc,duration,w,h,orientation,bytes}]}
import fs from 'node:fs';
import path from 'node:path';
import {execFileSync} from 'node:child_process';
import {exists, readJson, writeJson} from '../pipeline/common.mjs';

export const MEDIA_VIDEO_EXTS = ['.mp4', '.mov', '.webm', '.m4v', '.mkv'];
export const MEDIA_IMAGE_EXTS = ['.jpg', '.jpeg', '.png', '.webp'];
export const MEDIA_INDEX_FILE = 'index.json';

const VENDOR_TOKENS = new Set(['mixkit', 'coverr', 'pexels', 'pixabay', 'videvo', 'envato', 'elements', 'unsplash']);
const STOP_TOKENS = new Set(['video', 'videos', 'hd', 'uhd', '4k', '1080p', '720p', 'stock', 'footage', 'download', 'free', 'mp4', 'mov', 'watermarked', 'preview', 'full', 'vertical', 'horizontal']);
const VENDOR_LABEL = {mixkit: 'Mixkit', coverr: 'Coverr', pexels: 'Pexels', pixabay: 'Pixabay'};

export function expandHome(p) {
  const s = String(p ?? '');
  return s.replace(/^~(?=\/|$)/, process.env.HOME || '');
}

const kindOfExt = (ext) => (MEDIA_VIDEO_EXTS.includes(ext) ? 'video' : MEDIA_IMAGE_EXTS.includes(ext) ? 'image' : null);

/** ffprobe 取视频/图片的宽高与时长（失败静默返回 0） */
export function probeMedia(abs) {
  try {
    const out = execFileSync(
      'ffprobe',
      ['-v', 'error', '-select_streams', 'v:0', '-show_entries', 'stream=width,height:format=duration', '-of', 'json', abs],
      {encoding: 'utf8', timeout: 20000, stdio: ['ignore', 'pipe', 'ignore']}
    );
    const j = JSON.parse(out || '{}');
    const s = (j.streams || [])[0] || {};
    const w = Number(s.width) || 0;
    const h = Number(s.height) || 0;
    const rawDur = Number(j.format?.duration);
    const duration = Number.isFinite(rawDur) && rawDur > 0 ? +rawDur.toFixed(2) : 0;
    return {w, h, duration};
  } catch {
    return {w: 0, h: 0, duration: 0};
  }
}

function parseFileName(file) {
  const base = path.basename(file).replace(/\.[^.]+$/, '');
  const raw = base.split(/[-_\s.]+/).filter(Boolean);
  let vendor = '';
  let rest = raw;
  if (raw.length > 1 && VENDOR_TOKENS.has(raw[0].toLowerCase())) {
    vendor = raw[0].toLowerCase();
    rest = raw.slice(1);
  }
  const noNum = rest.filter((t) => !/^\d+$/.test(t));
  const clean = noNum.filter((t) => !STOP_TOKENS.has(t.toLowerCase()));
  const words = clean.length ? clean : noNum.length ? noNum : rest;
  return {
    vendor,
    slug: words.map((t) => t.toLowerCase().replace(/[^a-z0-9]+/g, '')).filter(Boolean).join('-'),
    words,
  };
}

function walkMedia(dir, rel = '', depth = 0, out = []) {
  if (depth > 3) return out;
  let names = [];
  try {
    names = fs.readdirSync(path.join(dir, rel)).sort();
  } catch {
    return out;
  }
  for (const name of names) {
    if (name.startsWith('.')) continue;
    const r = rel ? `${rel}/${name}` : name;
    const abs = path.join(dir, r);
    let st;
    try {
      st = fs.statSync(abs);
    } catch {
      continue;
    }
    if (st.isDirectory()) {
      if (name === 'node_modules' || name === 'out' || name === 'public' || name === 'work') continue;
      walkMedia(dir, r, depth + 1, out);
      continue;
    }
    const kind = kindOfExt(path.extname(name).toLowerCase());
    if (!kind) continue;
    out.push({rel: r.split(path.sep).join('/'), abs, kind, bytes: st.size, mtimeMs: st.mtimeMs});
  }
  return out;
}

/**
 * 建立/刷新素材库索引。dirOrJson 可以是素材目录，也可以是已有的 index.json 路径。
 * 已有 index.json 里人工改过的 id/title/tags/desc 会按 file 保留；未变动的文件复用时长/宽高。
 */
export function buildMediaIndex(dirOrJson, opts = {}) {
  const {write = true, out = null} = opts;
  let target = path.resolve(expandHome(dirOrJson));
  if (!exists(target)) throw new Error(`素材库路径不存在: ${target}`);
  let dir = target;
  let existing = null;
  let existingFile = null;
  if (fs.statSync(target).isFile()) {
    if (path.extname(target).toLowerCase() === '.json') {
      existing = readJson(target, null);
      existingFile = target;
      dir = path.resolve(existing?.dir || path.dirname(target));
      if (!existing || !Array.isArray(existing.entries)) throw new Error(`不是有效的素材索引 JSON: ${target}`);
      if (dir !== path.dirname(target) && !exists(dir)) dir = path.dirname(target);
    } else {
      throw new Error(`不是素材目录或 index.json: ${target}`);
    }
  } else {
    existingFile = path.join(target, MEDIA_INDEX_FILE);
    existing = readJson(existingFile, null);
  }
  const prevByFile = new Map(
    (Array.isArray(existing?.entries) ? existing.entries : [])
      .filter((e) => e && typeof e === 'object')
      .map((e) => [String(e.file || path.relative(dir, expandHome(e.path || ''))).replace(/\\/g, '/'), e])
  );
  const usedIds = new Set();
  const files = walkMedia(dir);
  const entries = [];
  for (const f of files) {
    const prev = prevByFile.get(f.rel) || {};
    const parsed = parseFileName(f.rel);
    let id = String(prev.id || '').trim() || parsed.slug || 'clip';
    id = id.replace(/[^a-zA-Z0-9_-]+/g, '-').replace(/^-+|-+$/g, '') || 'clip';
    const baseId = id;
    let n = 2;
    while (usedIds.has(id)) id = `${baseId}-${n++}`;
    usedIds.add(id);
    const sameSize = prev.bytes === f.bytes && (prev.mtimeMs === undefined || Math.abs(Number(prev.mtimeMs) - f.mtimeMs) < 1);
    const hasMeta = sameSize && Number(prev.duration > 0) && Number(prev.w > 0);
    const meta = hasMeta ? {w: Number(prev.w), h: Number(prev.h), duration: Number(prev.duration)} : probeMedia(f.abs);
    const w = meta.w || Number(prev.w) || 0;
    const h = meta.h || Number(prev.h) || 0;
    const orientation = !w || !h ? 'unknown' : h > w * 1.05 ? 'portrait' : w > h * 1.05 ? 'landscape' : 'square';
    const tags = Array.isArray(prev.tags) && prev.tags.length
      ? prev.tags.map(String)
      : [...new Set([...parsed.words.map((t) => t.toLowerCase()), ...(parsed.vendor ? [parsed.vendor] : [])])];
    entries.push({
      id,
      file: f.rel,
      path: f.abs,
      kind: f.kind,
      title: String(prev.title || '').trim() || parsed.words.join(' ') || path.basename(f.rel),
      tags,
      desc: String(prev.desc || '').trim(),
      ...(parsed.vendor ? {credit: VENDOR_LABEL[parsed.vendor] || parsed.vendor} : {}),
      duration: Number(meta.duration || prev.duration) || 0,
      w,
      h,
      orientation,
      bytes: f.bytes,
      mtimeMs: Math.round(f.mtimeMs),
    });
  }
  const index = {version: 1, dir, generatedAt: new Date().toISOString(), entries};
  const indexFile = out ? path.resolve(expandHome(out)) : existingFile || path.join(dir, MEDIA_INDEX_FILE);
  const finalIndex = {...index, indexFile};
  if (write) writeJson(indexFile, finalIndex);
  return finalIndex;
}

function normalizeEntry(e, i = 0) {
  if (!e || typeof e !== 'object') return null;
  const p = String(e.path || e.file || '').trim();
  if (!p) return null;
  const id = String(e.id || `clip-${i + 1}`).trim();
  const kind = e.kind === 'image' ? 'image' : 'video';
  return {
    ...e,
    id,
    path: path.resolve(expandHome(p)),
    kind,
    title: String(e.title || id),
    tags: Array.isArray(e.tags) ? e.tags.map(String) : [],
    desc: String(e.desc || ''),
    duration: Number(e.duration) || 0,
    w: Number(e.w) || 0,
    h: Number(e.h) || 0,
    orientation: e.orientation || (!e.w || !e.h ? 'unknown' : e.h > e.w * 1.05 ? 'portrait' : e.w > e.h * 1.05 ? 'landscape' : 'square'),
  };
}

/**
 * 解析素材库输入（目录 / index.json / 索引对象 / 条目数组），返回 {entries, source, dir, indexFile}。
 * 目录没有 index.json 时现场扫描（不写盘）。
 */
export function resolveMediaLibrary(input) {
  if (!input) return null;
  if (Array.isArray(input)) {
    const entries = input.map(normalizeEntry).filter(Boolean);
    return {entries, source: 'inline', dir: null, indexFile: null};
  }
  if (typeof input === 'object') {
    if (Array.isArray(input.entries)) {
      const entries = input.entries.map(normalizeEntry).filter(Boolean);
      return {entries, source: input.indexFile || input.dir || 'inline', dir: input.dir || null, indexFile: input.indexFile || null};
    }
    throw new Error('素材库对象缺少 entries 数组');
  }
  const target = path.resolve(expandHome(String(input)));
  if (!exists(target)) throw new Error(`素材库不存在: ${target}`);
  if (fs.statSync(target).isDirectory()) {
    const idxFile = path.join(target, MEDIA_INDEX_FILE);
    let idx = readJson(idxFile, null);
    if (!idx || !Array.isArray(idx.entries)) idx = buildMediaIndex(target, {write: false});
    const entries = idx.entries.map(normalizeEntry).filter(Boolean);
    return {entries, source: target, dir: idx.dir || target, indexFile: exists(idxFile) ? idxFile : null};
  }
  const idx = readJson(target, null);
  if (!idx || !Array.isArray(idx.entries)) throw new Error(`不是有效的素材索引 JSON: ${target}`);
  const entries = idx.entries.map(normalizeEntry).filter(Boolean);
  return {entries, source: target, dir: idx.dir || path.dirname(target), indexFile: target};
}

/** 自动探测文章/工程附近的素材库：<dir>/footage/index.json 或 <dir>/media/index.json */
export function autoDetectMediaLibrary(dirs = []) {
  for (const raw of dirs) {
    if (!raw) continue;
    const d = path.resolve(expandHome(String(raw)));
    for (const sub of ['footage', 'media']) {
      const f = path.join(d, sub, MEDIA_INDEX_FILE);
      if (exists(f)) return f;
    }
    const own = path.join(d, MEDIA_INDEX_FILE);
    if (exists(own)) {
      const j = readJson(own, null);
      if (j && Array.isArray(j.entries)) return own;
    }
  }
  return null;
}

const fmtDur = (d) => (d > 0 ? `${d.toFixed(1)}s` : '?');
const oriLabel = (o) => (o === 'portrait' ? '竖屏' : o === 'landscape' ? '横屏' : o === 'square' ? '方形' : '未知画幅');

/** 给导演 prompt 用的素材库清单文本（空库时明确禁止用素材镜头） */
export function mediaLibraryPromptBlock(lib) {
  const entries = Array.isArray(lib) ? lib : lib?.entries;
  if (!entries || !entries.length) {
    return [
      '（未提供本地素材库）',
      '本次没有本地素材/真实截图可用：禁止使用 media.broll、media.split、media.video（任何 fit）。',
      '镜头改用信息镜头：结构化信息组件（data.kpi / card.case / card.compare / diagram.* / grid.matrix / chart.*）、text.* 或你设计的 gen.* 组件；不要用纯文字卡撑满全片。',
    ].join('\n');
  }
  const lines = entries.map((e) => {
    const tags = (e.tags || []).join(',');
    const desc = e.desc ? ` | 说明=${e.desc}` : '';
    const dims = e.w && e.h ? `${e.w}x${e.h}` : '尺寸?';
    return `- id=${e.id} | 标题=${e.title} | 标签=${tags} | 类型=${e.kind} | 时长=${fmtDur(e.duration)} | ${oriLabel(e.orientation)} ${dims}${desc} | 文件=${e.path}`;
  });
  return [
    `本地素材库（共 ${entries.length} 条；镜头素材按语义挑 id，写进 props.asset / props.shots[].asset，并在该 scene.assets 里声明）`,
    ...lines,
    '',
    '用法要点：',
    '- 选素材看语义匹配（标题/标签/时长/画幅），不要按 id 顺序轮流用；同一素材可复用，但相邻两镜不要用同一条。',
    '- 横屏素材放进竖屏全屏（media.broll / media.video fit=full）会被左右裁切：用 focus:{x,y,zoom} 把主体放到画面中上部（x=0.5 居中；y 越小主体越靠上，避开底部字幕带，建议 y≈0.38-0.5）。',
    '- 素材不足或语义不贴切时，宁可少用素材镜头，也不要把不相关的素材硬塞进去。',
  ].join('\n');
}

/** 在 scene.assets 里自动补全素材库条目的声明（导演漏写/只写 id 时兜底） */
export function libraryDeclFor(entry, scene = {}) {
  if (!entry) return null;
  const comp = String(scene?.visual?.component || '');
  const wantImage = comp === 'media.split' && String(scene?.visual?.props?.kind || '') === 'image';
  return {
    id: entry.id,
    kind: wantImage ? 'image' : entry.kind,
    role: 'broll',
    path: entry.path,
    license: 'own',
    credit: entry.credit || 'local',
  };
}
