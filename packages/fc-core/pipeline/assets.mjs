// FC Pipeline v2 — 素材层：本地 / URL / Wikimedia Commons → 裁 9:16 → public/img/<key>.jpg + manifest
import fs from 'node:fs';
import path from 'node:path';
import {execFileSync, spawnSync} from 'node:child_process';
import {KIT_ASSETS, KIT_PIPELINE, ensureDir, exists, ffprobeDur, log, readJson, run, sleep, warn, writeJson} from './common.mjs';
import {hashInputs, atomicWriteJson, atomicCopy, isStageFresh, beginStage, completeStage} from './state.mjs';

const UA = 'fc-kit-pipeline/2.0 (video asset fetcher)';
const ACCEPT_LICENSE = /^(cc0|public domain|pd|cc-zero|pd-self|pd-user)/i;
const UA_PROXY = process.env.FC_PROXY || 'http://127.0.0.1:7892';
let proxyTried = null;

function pickProxy(spec) {
  if (proxyTried !== null) return proxyTried;
  const p = spec.assets?.proxy ?? process.env.FC_PROXY ?? UA_PROXY;
  if (!p) return (proxyTried = '');
  // 端口探测：7892 没开就走直连
  try {
    execFileSync('bash', ['-c', `timeout 1 bash -c '</dev/tcp/127.0.0.1/${new URL(p).port}'`], {stdio: 'ignore'});
    proxyTried = p;
  } catch {
    proxyTried = '';
  }
  return proxyTried;
}

function curl(url, {out, headers = {}, proxy = '', timeout = 60} = {}) {
  const args = ['-fsSL', '--retry', '2', '--connect-timeout', '15', '--max-time', String(timeout), '-A', UA];
  if (proxy) args.push('-x', proxy);
  for (const [k, v] of Object.entries(headers)) args.push('-H', `${k}: ${v}`);
  if (out) args.push('-o', out);
  args.push(url);
  const r = spawnSync('curl', args, {encoding: 'utf8', maxBuffer: 64 * 1024 * 1024});
  if (r.status !== 0) throw new Error(`curl 失败 (${r.status}) ${url.slice(0, 120)}: ${(r.stderr || '').trim().slice(0, 200)}`);
  return r.stdout || '';
}

function stripHtml(s) {
  return String(s || '')
    .replace(/<[^>]+>/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

async function commonsSearch(query, spec, pickIdx) {
  const api = 'https://commons.wikimedia.org/w/api.php';
  const params = new URLSearchParams({
    action: 'query',
    format: 'json',
    generator: 'search',
    gsrsearch: `${query} filetype:bitmap`,
    gsrnamespace: '6',
    gsrlimit: '12',
    prop: 'imageinfo',
    iiprop: 'url|size|extmetadata',
    iiurlwidth: '1600',
  });
  const url = `${api}?${params}`;
  const proxy = pickProxy(spec);
  let lastErr;
  for (let attempt = 0; attempt < 4; attempt++) {
    try {
      const txt = curl(url, {proxy, timeout: 45});
      const data = JSON.parse(txt);
      const pages = Object.values(data?.query?.pages || {});
      const cands = [];
      for (const p of pages) {
        const ii = p.imageinfo?.[0];
        if (!ii) continue;
        const title = p.title || '';
        if (!/\.(jpe?g|png|webp)$/i.test(title)) continue;
        if ((ii.width || 0) < 1000) continue;
        const em = ii.extmetadata || {};
        const lic = stripHtml(em.LicenseShortName?.value || '');
        if (!ACCEPT_LICENSE.test(lic)) continue;
        cands.push({
          title,
          license: lic,
          artist: stripHtml(em.Artist?.value || '').slice(0, 120),
          credit: stripHtml(em.Credit?.value || '').slice(0, 160),
          page: ii.descriptionurl,
          url: ii.thumburl || ii.url,
          origW: ii.width,
          origH: ii.height,
        });
      }
      if (cands.length) {
        // 排序靠前的更相关；pick 指定取第几张
        const c = cands[Math.min(pickIdx || 0, cands.length - 1)];
        return c;
      }
      lastErr = new Error(`Commons 无可用 CC0/PD 结果: "${query}"`);
      break;
    } catch (e) {
      lastErr = e;
      await sleep(2500 * (attempt + 1));
    }
  }
  throw lastErr;
}

function extOf(url) {
  const m = /\.(jpe?g|png|webp)(?:$|\?)/i.exec(url || '');
  return m ? m[1].toLowerCase().replace('jpeg', 'jpg') : 'jpg';
}

function curlToFile(url, file, opts) {
  // 先写临时文件再原子改名，避免中断留下半张图被当成缓存
  ensureDir(path.dirname(file));
  const tmp = `${file}.part-${process.pid}`;
  try {
    curl(url, {...opts, out: tmp});
    fs.renameSync(tmp, file);
  } catch (e) {
    try {
      fs.unlinkSync(tmp);
    } catch {}
    throw e;
  }
}

async function fetchOne(ref, cacheBase, spec, force, logLines, root) {
  // 返回源图片本地路径 + 来源信息
  if (ref.commons) {
    const metaFile = cacheBase + '.source.json';
    let meta = force ? null : readJson(metaFile, null);
    if (meta && (meta.query !== ref.commons || (meta.pick || 0) !== (ref.pick || 0))) meta = null;
    for (let ext of ['jpg', 'png', 'webp']) {
      const f = `${cacheBase}.${ext}`;
      if (meta && exists(f) && !force) return {src: f, info: meta};
    }
    const c = await commonsSearch(ref.commons, spec, ref.pick || 0);
    const ext = extOf(c.url);
    const file = `${cacheBase}.${ext}`;
    ensureDir(path.dirname(file));
    const proxy = pickProxy(spec);
    try {
      curlToFile(c.url, file, {proxy, timeout: 120, headers: {Referer: 'https://commons.wikimedia.org/'}});
    } catch (e) {
      if (proxy) curlToFile(c.url, file, {timeout: 120});
      else throw e;
    }
    const info = {source: 'commons', query: ref.commons, pick: ref.pick || 0, title: c.title, license: c.license, artist: c.artist, credit: c.credit, page: c.page, url: c.url};
    atomicWriteJson(metaFile, info);
    logLines.push(`  ↓ commons "${ref.commons}" → ${c.title} [${c.license}]`);
    return {src: file, info};
  }
  if (ref.url) {
    const metaFile = cacheBase + '.source.json';
    let meta = force ? null : readJson(metaFile, null);
    if (meta && meta.url !== ref.url) meta = null;
    const ext = extOf(ref.url);
    const file = `${cacheBase}.${ext}`;
    if (meta && exists(file) && !force) return {src: file, info: meta};
    ensureDir(path.dirname(file));
    for (let attempt = 0; attempt < 3; attempt++) {
      try {
        curlToFile(ref.url, file, {proxy: pickProxy(spec), timeout: 120, headers: ref.headers || {}});
        break;
      } catch (e) {
        if (attempt === 2) throw e;
        await sleep(2000 * (attempt + 1));
      }
    }
    const info = {source: 'url', url: ref.url, license: ref.license || 'unspecified', credit: ref.credit || ''};
    atomicWriteJson(metaFile, info);
    logLines.push(`  ↓ url ${ref.url.slice(0, 70)}…`);
    return {src: file, info};
  }
  if (ref.file) {
    let f = ref.file.replace(/^~(?=\/)/, process.env.HOME || '');
    if (!path.isAbsolute(f) && root) {
      for (const cand of [path.join(root, f), path.join(root, 'public', f)]) {
        if (exists(cand)) {
          f = cand;
          break;
        }
      }
    }
    if (!exists(f)) throw new Error(`素材文件不存在: ${f}`);
    return {src: f, info: {source: 'file', file: ref.file, license: ref.license || 'own', credit: ref.credit || ''}};
  }
  throw new Error(`素材声明需含 commons / url / file 之一: ${JSON.stringify(ref).slice(0, 120)}`);
}

export function imgRef(spec, key) {
  // 场景里写 img: "p1a" → public 相对路径；写 "img/xx.jpg" 原样
  if (!key) return null;
  if (key.includes('/') || /\.(jpe?g|png|webp|mp4)$/i.test(key)) return key;
  const a = spec.assets?.images?.[key];
  if (!a) warn(`image key "${key}" 未在 spec.assets.images 声明，按 public/${key}.jpg 使用`);
  return `img/${a?.out || key}.jpg`;
}

function copyIfChanged(src, dst) {
  if (exists(dst) && fs.statSync(dst).size === fs.statSync(src).size && fs.readFileSync(dst).equals(fs.readFileSync(src))) return false;
  atomicCopy(src, dst);
  return true;
}

export function ensurePublicPools(root, spec) {
  const pub = path.join(root, 'public');
  ensureDir(pub);
  const markSrc = path.join(KIT_ASSETS, 'fc-mark.png');
  if (exists(markSrc)) copyIfChanged(markSrc, path.join(pub, 'fc-mark.png'));
  // sfx 池
  const sfxSrc = path.join(KIT_ASSETS, 'sfx');
  if (exists(sfxSrc)) {
    ensureDir(path.join(pub, 'sfx'));
    for (const f of fs.readdirSync(sfxSrc)) {
      const dst = path.join(pub, 'sfx', f);
      if (!exists(dst)) atomicCopy(path.join(sfxSrc, f), dst);
    }
  }
  // 默认 bgm
  const bgm = spec.audio?.bgm?.file;
  if (bgm === 'audio/bgm.m4a') {
    const dst = path.join(pub, bgm);
    const src = path.join(KIT_ASSETS, 'audio', 'bgm.m4a');
    if (!exists(dst) && exists(src)) {
      ensureDir(path.dirname(dst));
      atomicCopy(src, dst);
    }
  }
}

export async function runAssets(root, spec, flags = {}) {
  ensurePublicPools(root, spec);
  const force = !!flags.force;
  const imgs = spec.assets?.images || {};
  const pub = path.join(root, 'public', 'img');
  const srcDir = path.join(pub, 'src');
  ensureDir(srcDir);
  const W = spec.timing?.width || 1080;
  const H = spec.timing?.height || 1920;
  const manifestFile = path.join(pub, 'manifest.json');
  const manifest = readJson(manifestFile, {});
  const keys = Object.keys(imgs);
  const stageFp = hashInputs({imgs, W, H, force: false});
  const outs = keys.map((k) => path.join(pub, `${imgs[k]?.out || k}.jpg`));
  if (!force && isStageFresh(root, 'assets', stageFp, [...outs, manifestFile])) {
    log(`assets 已是最新（${keys.length} 张），跳过下载/裁图`);
    return {manifest, processed: 0, skipped: true};
  }
  beginStage(root, 'assets', stageFp);
  for (const f of fs.readdirSync(srcDir)) {
    if (/\.part-\d+$/.test(f)) {
      fs.rmSync(path.join(srcDir, f), {force: true});
      log(`已清理上次中断遗留的半成品: public/img/src/${f}`);
    }
  }
  const jobs = [];
  const logLines = [];
  for (const key of keys) {
    const a = imgs[key] || {};
    const outName = a.out || key;
    const outFile = path.join(pub, `${outName}.jpg`);
    if (a.collage) {
      const cells = [];
      for (let i = 0; i < a.collage.length; i++) {
        const {src, info} = await fetchOne(a.collage[i], path.join(srcDir, `${key}_${i + 1}`), spec, force, logLines, root);
        const st = fs.statSync(src);
        cells.push({src, focus: a.collage[i].focus || [0.5, 0.5], info, mtimeMs: st.mtimeMs, size: st.size});
      }
      const fp = hashInputs({type: 'collage', width: W, height: H, cols: a.cols || 2, rows: a.rows || 2, quality: a.quality || 86, cells: cells.map((c) => [c.src, c.mtimeMs, c.size, c.focus])});
      if (force || manifest[key]?.fp !== fp || !exists(outFile)) {
        ensureDir(path.dirname(outFile));
        jobs.push({type: 'collage', out: outFile, width: W, height: H, cols: a.cols || 2, rows: a.rows || 2, quality: a.quality || 86, cells: cells.map((c) => ({src: c.src, focus: c.focus}))});
      }
      manifest[key] = {out: `img/${outName}.jpg`, type: 'collage', fp, cells: cells.map((c) => ({...c.info, focus: c.focus}))};
    } else {
      const {src, info} = await fetchOne(a, path.join(srcDir, key), spec, force, logLines, root);
      const st = fs.statSync(src);
      const focus = a.focus || [0.5, 0.5];
      const quality = a.quality || 86;
      const fp = hashInputs({type: 'image', width: W, height: H, focus, quality, src, mtimeMs: st.mtimeMs, size: st.size});
      if (force || manifest[key]?.fp !== fp || !exists(outFile)) {
        ensureDir(path.dirname(outFile));
        jobs.push({type: 'image', src, out: outFile, width: W, height: H, focus, quality});
      }
      manifest[key] = {out: `img/${outName}.jpg`, type: 'image', focus, fp, ...info};
    }
  }
  if (jobs.length) {
    log(`处理图片 ${jobs.length} 张（裁 ${W}×${H}）…`);
    const r = spawnSync('python3', ['-I', path.join(KIT_PIPELINE, 'img_process.py')], {input: JSON.stringify(jobs), encoding: 'utf8'});
    if (r.status !== 0) {
      throw new Error(`图片处理失败:\n${(r.stderr || r.stdout || '').slice(-1200)}`);
    }
    logLines.push(...r.stdout.trim().split('\n').filter(Boolean));
  }
  const prev = readJson(manifestFile, null);
  if (JSON.stringify(prev) !== JSON.stringify(manifest)) atomicWriteJson(manifestFile, manifest);
  // BGM / 视频素材存在性
  const bgm = spec.audio?.bgm?.file;
  if (bgm && !exists(path.join(root, 'public', bgm))) warn(`BGM 缺失: public/${bgm}`);
  logLines.forEach((l) => console.log(l));
  completeStage(root, 'assets', stageFp, [...outs, manifestFile], {processed: jobs.length, total: keys.length});
  log(`assets 完成: ${keys.length} 张（新处理 ${jobs.length}），清单 public/img/manifest.json`);
  return {manifest, processed: jobs.length};
}
