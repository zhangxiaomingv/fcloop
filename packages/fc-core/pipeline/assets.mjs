// FC Pipeline v2 — 素材层：本地 / URL / Wikimedia Commons → 裁 9:16 → public/img/<key>.jpg + manifest
import fs from 'node:fs';
import path from 'node:path';
import {execFileSync, spawnSync} from 'node:child_process';
import {KIT_ASSETS, KIT_PIPELINE, ensureDir, exists, ffprobeDur, log, readJson, run, sleep, warn, writeJson} from './common.mjs';
import {hashInputs, atomicWriteJson, atomicCopy, isStageFresh, beginStage, completeStage} from './state.mjs';
import {isIntentRef, parseIntent, rankCandidates, normalizeCandidate} from './semantic.mjs';
import {V3_VERSION} from '../../fc-spec/src/index.mjs';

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

async function commonsCandidates(query, spec) {
  const api = 'https://commons.wikimedia.org/w/api.php';
  const params = new URLSearchParams({
    action: 'query',
    format: 'json',
    generator: 'search',
    gsrsearch: `${query} filetype:bitmap`,
    gsrnamespace: '6',
    gsrlimit: '15',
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
        cands.push(
          normalizeCandidate(
            {
              title,
              description: [title, stripHtml(em.ImageDescription?.value || '').slice(0, 160)].join(' '),
              tags: [stripHtml(em.Categories?.value || '').slice(0, 200), stripHtml(em.ObjectName?.value || '').slice(0, 80)],
              license: lic,
              artist: stripHtml(em.Artist?.value || '').slice(0, 120),
              credit: stripHtml(em.Credit?.value || '').slice(0, 160),
              page: ii.descriptionurl,
              url: ii.thumburl || ii.url,
              width: ii.width,
              height: ii.height,
            },
            {source: 'commons', media: 'image'}
          )
        );
      }
      if (cands.length) return cands;
      lastErr = new Error(`Commons 无可用 CC0/PD 结果: "${query}"`);
      break;
    } catch (e) {
      lastErr = e;
      await sleep(2500 * (attempt + 1));
    }
  }
  throw lastErr;
}

async function commonsSearch(query, spec, pickIdx) {
  const cands = await commonsCandidates(query, spec);
  return cands[Math.min(pickIdx || 0, cands.length - 1)];
}

/* ---------- 语义素材 provider：Pexels / Coverr / Mixkit / 本地 & AI 清单 ---------- */

function orientationParam(spec) {
  const W = spec.timing?.width || 1080;
  const H = spec.timing?.height || 1920;
  return W >= H ? 'landscape' : 'portrait';
}

async function pexelsSearch(query, spec, {media = 'image'} = {}) {
  const key = process.env.PEXELS_API_KEY || spec.assets?.keys?.pexels;
  if (!key) throw new Error('PEXELS_API_KEY 未配置（跳过 pexels）');
  const ori = orientationParam(spec);
  const params = new URLSearchParams({query, per_page: '15', orientation: ori});
  if (media === 'video') params.set('size', 'large');
  const url = media === 'video' ? `https://api.pexels.com/videos/search?${params}` : `https://api.pexels.com/v1/search?${params}`;
  const txt = curl(url, {proxy: pickProxy(spec), headers: {Authorization: key}, timeout: 45});
  const data = JSON.parse(txt);
  if (media === 'video') {
    return (data.videos || [])
      .map((v) => {
        const files = (v.video_files || []).filter((f) => /mp4/i.test(f.file_type || '')).sort((a, b) => Math.abs((a.width || 0) - 1280) - Math.abs((b.width || 0) - 1280));
        const f = files[0];
        if (!f) return null;
        return normalizeCandidate(
          {
            id: v.id,
            title: [v.user?.name || '', query].filter(Boolean).join(' '),
            description: [v.url || '', (v.tags || []).join(' ')].join(' '),
            tags: v.tags || [],
            url: f.link,
            page: v.url,
            license: 'Pexels License',
            credit: v.user?.name || '',
            width: f.width,
            height: f.height,
            duration: v.duration,
            media: 'video',
          },
          {source: 'pexels', media: 'video'}
        );
      })
      .filter(Boolean);
  }
  return (data.photos || []).map((p) =>
    normalizeCandidate(
      {
        id: p.id,
        title: p.alt || p.photographer || query,
        description: p.alt || '',
        tags: p.alt || '',
        url: p.src?.large2x || p.src?.original || p.src?.large,
        page: p.url,
        license: 'Pexels License',
        credit: p.photographer || '',
        width: p.width,
        height: p.height,
        media: 'image',
        raw: {alt: p.alt, photographer: p.photographer},
      },
      {source: 'pexels', media: 'image'}
    )
  );
}

async function coverrSearch(query, spec, {media = 'video'} = {}) {
  const key = process.env.COVERR_API_KEY || spec.assets?.keys?.coverr;
  if (!key) throw new Error('COVERR_API_KEY 未配置（跳过 coverr）');
  const url = `https://api.coverr.co/videos?${new URLSearchParams({query, urls: 'true', page_size: '15'})}`;
  const txt = curl(url, {proxy: pickProxy(spec), headers: {Authorization: `Bearer ${key}`}, timeout: 45});
  const data = JSON.parse(txt);
  const hits = data.hits || data.videos || data.results || [];
  return hits
    .map((v) => {
      const urls = v.urls || {};
      const u = urls.mp4_download || urls.mp4 || urls.mp4_preview || (typeof urls === 'string' ? urls : '');
      const file = typeof u === 'object' ? u.url || u.link : u;
      if (!file) return null;
      return normalizeCandidate(
        {
          id: v.id,
          title: v.title || '',
          description: [v.description || '', Array.isArray(v.tags) ? v.tags.join(' ') : v.tags || ''].join(' '),
          tags: v.tags || [],
          url: file,
          page: v.page_url || (v.id ? `https://coverr.co/videos/${v.id}` : ''),
          license: 'Coverr License',
          credit: v.author || v.creator || '',
          width: v.max_width || v.width,
          height: v.max_height || v.height,
          duration: v.duration,
          media: 'video',
        },
        {source: 'coverr', media: 'video'}
      );
    })
    .filter(Boolean);
}

async function mixkitSearch(query, spec, {media = 'video'} = {}) {
  const clean = String(query || '').trim();
  if (!clean) return [];
  const slug = clean.toLowerCase().replace(/\s+/g, '-');
  let html;
  try {
    html = curl(`https://mixkit.co/free-stock-video/${encodeURIComponent(slug)}/`, {proxy: pickProxy(spec), timeout: 45});
  } catch {
    html = curl(`https://mixkit.co/free-stock-video/?q=${encodeURIComponent(clean)}`, {proxy: pickProxy(spec), timeout: 45});
  }
  const seen = new Set();
  const out = [];
  const re = /https:\/\/assets\.mixkit\.co\/videos\/[a-z0-9\-/.]+\.mp4/gi;
  let m;
  while ((m = re.exec(html)) && out.length < 12) {
    const u = m[0];
    if (seen.has(u)) continue;
    seen.add(u);
    const base = u.split('/').pop().replace(/\.mp4$/i, '').replace(/^(mixkit-)?/, '').replace(/-(small|medium|large|hd|4k|preview)$/i, '').replace(/-\d+$/, '');
    const title = base.replace(/-/g, ' ');
    const idm = /-(\d+)/.exec(u.split('/').pop());
    const slugBase = base.replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
    const page = slugBase ? `https://mixkit.co/free-stock-video/${slugBase}-${idm ? idm[1] : ''}/` : 'https://mixkit.co/free-stock-video/';
    out.push(
      normalizeCandidate(
        {
          title,
          description: clean,
          tags: [title, clean],
          url: u,
          page,
          license: 'Mixkit License (free commercial)',
          credit: 'Mixkit',
          media,
        },
        {source: 'mixkit', media}
      )
    );
  }
  return out;
}

function localEntries(root, kind) {
  if (kind === 'video') {
    const files = [path.join(root, 'public', 'video_manifest.json'), path.join(root, 'public', 'video', 'manifest.json')];
    for (const f of files) {
      if (!exists(f)) continue;
      const data = readJson(f, []);
      const list = Array.isArray(data) ? data : Array.isArray(data?.videos) ? data.videos : Object.entries(data || {}).map(([file, v]) => ({file, ...(typeof v === 'object' ? v : {title: String(v)})}));
      return list
        .filter((v) => v && v.file)
        .map((v) => {
          const rel = String(v.file).replace(/^\/+/, '');
          const url = rel.startsWith('video/') ? rel : `video/${rel.replace(/^video\//, '')}`;
          const c = normalizeCandidate({...v, title: v.title || path.basename(rel), url, license: v.license || 'own'}, {source: v.source || 'local', media: 'video'});
          c.localPath = path.join(root, 'public', url);
          return c;
        })
        .filter((c) => exists(c.localPath));
    }
    return [];
  }
  const files = [path.join(root, 'public', 'img', 'ai_manifest.json'), path.join(root, 'public', 'stock_manifest.json')];
  for (const f of files) {
    if (!exists(f)) continue;
    const data = readJson(f, []);
    const list = Array.isArray(data) ? data : data?.images || data?.items || [];
    return list
      .filter((v) => v && v.file)
      .map((v) => {
        const rel = String(v.file).replace(/^\/+/, '').replace(/^img\//, '');
        const url = `img/${rel}`;
        const c = normalizeCandidate({...v, title: v.title || v.prompt || v.file, description: [v.prompt || '', Array.isArray(v.tags) ? v.tags.join(' ') : v.tags || ''].join(' '), url, license: v.license || 'own'}, {source: v.source || 'local', media: 'image'});
        c.localPath = path.join(root, 'public', url);
        return c;
      })
      .filter((c) => exists(c.localPath));
  }
  return [];
}

async function gatherCandidates(intent, spec, root, media, logLines) {
  if (intent.candidates) return intent.candidates.map((c) => normalizeCandidate(c, {source: c.source || 'custom', media}));
  const def = media === 'video' ? ['local', 'pexels', 'coverr', 'mixkit'] : ['local', 'ai', 'pexels', 'commons'];
  const providers = intent.provider && intent.provider.length ? intent.provider : def;
  const all = [];
  const seen = new Set();
  for (const p of providers) {
    try {
      let cands = [];
      if (p === 'commons' && media === 'image') cands = await commonsCandidates(intent.query, spec);
      else if (p === 'pexels') cands = await pexelsSearch(intent.query, spec, {media});
      else if (p === 'coverr' && media === 'video') cands = await coverrSearch(intent.query, spec, {media});
      else if (p === 'mixkit' && media === 'video') cands = await mixkitSearch(intent.query, spec, {media});
      else if (p === 'local') cands = localEntries(root, media);
      else if (p === 'ai' && media === 'image') cands = localEntries(root, 'image').filter((c) => c.source === 'ai' || /ai/i.test(c.url));
      if (cands.length) {
        logLines.push(`  · intent "${intent.intent}" @${p}: ${cands.length} 候选`);
        for (const c of cands) {
          const k = c.url || c.title;
          if (seen.has(k)) continue;
          seen.add(k);
          all.push(c);
        }
      }
    } catch (e) {
      warn(`素材 provider ${p} 失败: ${String(e.message || e).slice(0, 120)}`);
    }
  }
  return all;
}

async function resolveIntentPick(intent, spec, root, media, logLines) {
  const all = await gatherCandidates(intent, spec, root, media, logLines);
  const ranked = rankCandidates(intent, all);
  if (ranked.best) return {candidate: ranked.best.candidate, score: ranked.best.score, bestScore: ranked.bestScore};
  if (intent.fallback === 'keyword' && intent.query) {
    try {
      const cands = media === 'image' ? await commonsCandidates(intent.query, spec) : await pexelsSearch(intent.query, spec, {media});
      if (cands.length) return {candidate: cands[intent.pick || 0] || cands[0], score: 0, bestScore: ranked.bestScore, keywordFallback: true};
    } catch (e) {
      warn(`关键词兜底失败: ${String(e.message || e).slice(0, 120)}`);
    }
  }
  return {candidate: null, score: 0, bestScore: ranked.bestScore};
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
  // 语义意图引用：intent → 候选素材打分 → 达标才下载；不达标 fallback:'none'（不配图，后续降级）
  if (isIntentRef(ref)) {
    const intent = parseIntent(ref);
    const media = intent.media || 'image';
    const metaFile = cacheBase + '.source.json';
    const intentKey = JSON.stringify({intent: intent.text, provider: intent.provider, threshold: intent.threshold, fallback: intent.fallback});
    const meta = force ? null : readJson(metaFile, null);
    if (meta && meta.intentKey === intentKey) {
      if (meta.fallback === 'none') return {skip: true, info: meta};
      for (const ext of ['jpg', 'png', 'webp', 'mp4']) {
        const f = `${cacheBase}.${ext}`;
        if (exists(f)) return {src: f, info: meta};
      }
    }
    const res = await resolveIntentPick(intent, spec, root, media, logLines);
    if (!res.candidate) {
      const info = {source: 'semantic', fallback: 'none', reason: 'semantic-mismatch', intent: intent.intent, query: intent.query, intentKey, threshold: intent.threshold, bestScore: res.bestScore};
      atomicWriteJson(metaFile, info);
      logLines.push(`  ✗ intent "${intent.intent}" 无语义匹配（最高 ${res.bestScore} < ${intent.threshold}）→ 不配图，降级代码图形`);
      return {skip: true, info};
    }
    const c = res.candidate;
    let file;
    if (c.localPath) {
      const ext = path.extname(c.localPath).slice(1) || (media === 'video' ? 'mp4' : 'jpg');
      file = `${cacheBase}.${ext}`;
      ensureDir(path.dirname(file));
      atomicCopy(c.localPath, file);
    } else if (/^https?:/i.test(c.url)) {
      const ext = media === 'video' ? 'mp4' : extOf(c.url);
      file = `${cacheBase}.${ext}`;
      ensureDir(path.dirname(file));
      const headers = c.source === 'coverr' ? {Referer: 'https://coverr.co/'} : {};
      try {
        curlToFile(c.url, file, {proxy: pickProxy(spec), timeout: 180, headers});
      } catch (e) {
        if (pickProxy(spec)) curlToFile(c.url, file, {timeout: 180, headers});
        else throw e;
      }
    } else {
      const rel = String(c.url).replace(/^\/+/, '');
      const abs = [path.join(root, 'public', rel), path.join(root, rel)].find(exists);
      if (!abs) throw new Error(`本地素材不存在: ${rel}`);
      file = `${cacheBase}.${path.extname(abs).slice(1) || (media === 'video' ? 'mp4' : 'jpg')}`;
      ensureDir(path.dirname(file));
      atomicCopy(abs, file);
    }
    const info = {
      source: c.source,
      intent: intent.intent,
      intentKey,
      intentScore: res.score,
      ...(res.keywordFallback ? {keywordFallback: true} : {}),
      query: intent.query,
      title: c.title,
      license: c.license,
      artist: c.credit,
      credit: c.credit,
      page: c.page,
      url: c.url,
      tags: c.tags,
    };
    atomicWriteJson(metaFile, info);
    logLines.push(`  ↓ intent "${intent.intent}" → [${c.source}] ${String(c.title).slice(0, 50)} score=${res.score} [${c.license || '无许可'}]`);
    return {src: file, info};
  }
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

export function imgRef(spec, key, manifest = null) {
  // 场景里写 img: "p1a" → public 相对路径；写 "img/xx.jpg" 原样；语义未匹配（fallback none）→ null
  if (!key) return null;
  if (typeof key !== 'string') return null;
  if (key.includes('/') || /\.(jpe?g|png|webp|mp4)$/i.test(key)) return key;
  const a = spec.assets?.images?.[key];
  // 注意：spec 里 intent 的 fallback:'none' 是「未命中时不配图」的策略，不代表本次未命中；
  // 只有 manifest 记录的 fallback:'none' 才是实际降级结果
  if (manifest && manifest[key]?.fallback === 'none') return null;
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

/** v3：收集所有 beat.assets 声明（按 id 去重，首次声明优先） */
export function v3AssetDecls(spec) {
  const m = new Map();
  for (const b of spec.beats || []) {
    for (const a of b.assets || []) {
      if (a && typeof a === 'object' && a.id && !m.has(a.id)) m.set(a.id, a);
      else if (typeof a === 'string' && a && !m.has(a)) m.set(a, {id: a});
    }
  }
  return [...m.values()];
}

export const videoExt = (a) => {
  const s = String(a.path || a.file || a.url || '').split('?')[0];
  const e = path.extname(s).slice(1).toLowerCase();
  return ['mp4', 'webm', 'mov', 'm4v'].includes(e) ? e : 'mp4';
};
export const isVideoAsset = (a) => a.kind === 'video' || String(a.role || '').startsWith('video') || /\.(mp4|webm|mov|m4v)(\?|$)/i.test(String(a.path || a.file || a.url || ''));

/** v3：把 beat.assets 展开成合成 spec.assets.images 条目（key = v3_<id>，产物 public/img/v3_<id>.jpg），视频单独返回 */
export function expandV3Assets(spec, imgs) {
  const videoDecls = [];
  if (!(spec.specVersion === V3_VERSION || (spec.beats || []).some((b) => b && b.visual))) return {videoDecls};
  for (const a of v3AssetDecls(spec)) {
    const key = `v3_${a.id}`;
    if (imgs[key]) continue;
    if (isVideoAsset(a)) {
      videoDecls.push([key, a]);
      continue;
    }
    const base = {out: key, focus: a.focus, ...(a.w ? {w: Number(a.w)} : {}), ...(a.h ? {h: Number(a.h)} : {})};
    if (a.path || a.file) imgs[key] = {...base, file: a.path || a.file, license: a.license || 'own', credit: a.credit || ''};
    else if (a.url) imgs[key] = {...base, url: a.url, headers: a.headers, license: a.license, credit: a.credit};
    else if (a.commons) imgs[key] = {...base, commons: a.commons, pick: a.pick || 0};
    else if (a.query || a.prompt) imgs[key] = {...base, intent: String(a.query || a.prompt), keywords: a.keywords, fallback: 'none'};
    // ai_image / ai_video / screenshot 等执行器 Phase 1 未接入：不进入下载，timeline 会降级
  }
  return {videoDecls};
}

export async function runAssets(root, spec, flags = {}) {
  ensurePublicPools(root, spec);
  const force = !!flags.force;
  const imgs = {...(spec.assets?.images || {})};
  const {videoDecls} = expandV3Assets(spec, imgs);
  const pub = path.join(root, 'public', 'img');
  const srcDir = path.join(pub, 'src');
  ensureDir(srcDir);
  const W = spec.timing?.width || 1080;
  const H = spec.timing?.height || 1920;
  const manifestFile = path.join(pub, 'manifest.json');
  const manifest = readJson(manifestFile, {});
  const keys = Object.keys(imgs);
  const vOuts = videoDecls.filter(([k]) => manifest[k]?.out).map(([k, a]) => path.join(root, 'public', 'video', `${k}.${videoExt(a)}`));
  const stageFp = hashInputs({imgs, v3: videoDecls.map(([k, a]) => [k, a.path || a.file || a.url || '', a.kind || '', a.role || '']), W, H, force: false});
  const outs = keys.filter((k) => manifest[k]?.fallback !== 'none').map((k) => path.join(pub, `${imgs[k]?.out || k}.jpg`));
  if (!force && isStageFresh(root, 'assets', stageFp, [...outs, ...vOuts, manifestFile])) {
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
    const aw = Number(a.w) || W;
    const ah = Number(a.h) || H;
    if (a.collage) {
      const cells = [];
      let skipped = null;
      for (let i = 0; i < a.collage.length; i++) {
        const r = await fetchOne(a.collage[i], path.join(srcDir, `${key}_${i + 1}`), spec, force, logLines, root);
        if (r.skip) {
          skipped = r.info;
          break;
        }
        const {src, info} = r;
        const st = fs.statSync(src);
        cells.push({src, focus: a.collage[i].focus || [0.5, 0.5], info, mtimeMs: st.mtimeMs, size: st.size});
      }
      if (skipped) {
        // 拼图任一格语义未匹配 → 整张不配图，由 timeline 降级为代码图形
        manifest[key] = {...skipped, fallback: 'none', out: null};
        continue;
      }
      const fp = hashInputs({type: 'collage', width: aw, height: ah, cols: a.cols || 2, rows: a.rows || 2, quality: a.quality || 86, cells: cells.map((c) => [c.src, c.mtimeMs, c.size, c.focus])});
      if (force || manifest[key]?.fp !== fp || !exists(outFile)) {
        ensureDir(path.dirname(outFile));
        jobs.push({type: 'collage', out: outFile, width: aw, height: ah, cols: a.cols || 2, rows: a.rows || 2, quality: a.quality || 86, cells: cells.map((c) => ({src: c.src, focus: c.focus}))});
      }
      manifest[key] = {out: `img/${outName}.jpg`, type: 'collage', fp, cells: cells.map((c) => ({...c.info, focus: c.focus}))};
    } else {
      let fetched;
      try {
        fetched = await fetchOne(a, path.join(srcDir, key), spec, force, logLines, root);
      } catch (e) {
        if (key.startsWith('v3_')) {
          // v3：单个素材失败不阻断整条流水线，记录降级原因，由 timeline 降级组件
          manifest[key] = {out: null, fallback: 'none', reason: 'fetch-failed', error: String(e.message).slice(0, 200)};
          logLines.push(`  ✗ ${key} 素材获取失败，将降级: ${String(e.message).slice(0, 120)}`);
          continue;
        }
        throw e;
      }
      if (fetched.skip) {
        manifest[key] = {...fetched.info, fallback: 'none', out: null};
        continue;
      }
      const {src, info} = fetched;
      const st = fs.statSync(src);
      const focus = a.focus || [0.5, 0.5];
      const quality = a.quality || 86;
      const fp = hashInputs({type: 'image', width: aw, height: ah, focus, quality, src, mtimeMs: st.mtimeMs, size: st.size});
      if (force || manifest[key]?.fp !== fp || !exists(outFile)) {
        ensureDir(path.dirname(outFile));
        jobs.push({type: 'image', src, out: outFile, width: aw, height: ah, focus, quality});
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
  // ---- v3 视频素材：本地文件/URL 复制到 public/video/，无法获取记 fallback none ----
  for (const [key, a] of videoDecls) {
    const ext = videoExt(a);
    const outRel = `video/${key}.${ext}`;
    const outAbs = path.join(root, 'public', outRel);
    try {
      if (a.path || a.file) {
        let f = String(a.path || a.file).replace(/^~(?=\/)/, process.env.HOME || '');
        if (!path.isAbsolute(f)) {
          const cand = [path.join(root, f), path.join(root, 'public', f)].find(exists);
          if (cand) f = cand;
        }
        if (!exists(f)) throw new Error(`视频素材文件不存在: ${f}`);
        ensureDir(path.dirname(outAbs));
        copyIfChanged(f, outAbs);
        manifest[key] = {out: outRel, type: 'video', source: 'file', file: a.path || a.file, license: a.license || 'own', credit: a.credit || ''};
      } else if (a.url) {
        const cache = path.join(srcDir, `${key}.${ext}`);
        const got = await fetchOne({url: a.url, headers: a.headers, license: a.license, credit: a.credit}, path.join(srcDir, key), spec, force, logLines, root);
        ensureDir(path.dirname(outAbs));
        copyIfChanged(got.src, outAbs);
        manifest[key] = {...got.info, out: outRel, type: 'video'};
      } else if (a.commons) {
        const got = await fetchOne({commons: a.commons, pick: a.pick || 0}, path.join(srcDir, key), spec, force, logLines, root);
        ensureDir(path.dirname(outAbs));
        copyIfChanged(got.src, outAbs);
        manifest[key] = {...got.info, out: outRel, type: 'video'};
      } else {
        manifest[key] = {out: null, fallback: 'none', reason: String(a.kind || '').startsWith('ai_') ? 'executor-unsupported' : 'no-source'};
        continue;
      }
    } catch (e) {
      manifest[key] = {out: null, fallback: 'none', reason: 'fetch-failed', error: String(e.message).slice(0, 200)};
      logLines.push(`  ✗ ${key} 视频素材获取失败，将降级: ${String(e.message).slice(0, 120)}`);
    }
  }
  const prev = readJson(manifestFile, null);
  if (JSON.stringify(prev) !== JSON.stringify(manifest)) atomicWriteJson(manifestFile, manifest);
  // BGM / 视频素材存在性
  const bgm = spec.audio?.bgm?.file;
  if (bgm && !exists(path.join(root, 'public', bgm))) warn(`BGM 缺失: public/${bgm}`);
  logLines.forEach((l) => console.log(l));
  const vDone = videoDecls.map(([k, a]) => path.join(root, 'public', 'video', `${k}.${videoExt(a)}`)).filter(exists);
  completeStage(root, 'assets', stageFp, [...outs, ...vDone, manifestFile], {processed: jobs.length, total: keys.length, videos: videoDecls.length});
  log(`assets 完成: ${keys.length} 张（新处理 ${jobs.length}）${videoDecls.length ? ` + 视频 ${videoDecls.length} 条` : ''}，清单 public/img/manifest.json`);
  return {manifest, processed: jobs.length};
}
