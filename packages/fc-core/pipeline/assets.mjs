// FC Pipeline v2 — 素材层：本地 / URL / Wikimedia Commons → 裁 9:16 → public/img/<key>.jpg + manifest
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import {pathToFileURL} from 'node:url';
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

/* ============================ Phase 3 素材执行器 ============================ */
// screenshot（Chrome headless）/ icon（Lucide SVG 栅格化）/ ai_image（可配置 provider，默认 Pollinations）
const TONE_HEX = {cyan: '#00C3FF', blue: '#95AAFE', pink: '#FEA5FE', green: '#35C838', yellow: '#FFE600', red: '#FF3B30', white: '#F2F6FA'};

function runChromeShot(target, {width, height, outPng, wait = 4000, proxy = ''}) {
  const bin = process.env.FC_CHROME_BIN || 'google-chrome';
  const ud = fs.mkdtempSync(path.join(os.tmpdir(), 'fc-chrome-'));
  try {
    fs.rmSync(outPng, {force: true});
    const args = [
      '--headless=new', '--no-sandbox', '--disable-gpu', '--disable-dev-shm-usage', '--hide-scrollbars',
      '--no-first-run', '--disable-extensions', '--disable-background-networking',
      '--default-background-color=00000000',
      `--user-data-dir=${ud}`, `--window-size=${width},${height}`, `--virtual-time-budget=${wait}`,
      `--screenshot=${outPng}`,
      ...(proxy ? [`--proxy-server=${proxy}`] : []),
      target,
    ];
    const r = spawnSync(bin, args, {encoding: 'utf8', timeout: Math.max(60000, wait + 45000)});
    if (r.error) throw new Error(`Chrome 启动失败: ${r.error.message}`);
    if (!exists(outPng) || fs.statSync(outPng).size < 500) {
      throw new Error(`Chrome 截图失败 (exit ${r.status}): ${String(r.stderr || '').trim().slice(-200)}`);
    }
  } finally {
    fs.rmSync(ud, {recursive: true, force: true});
  }
}

function chromeExecutable() {
  const bin = process.env.FC_CHROME_BIN || 'google-chrome';
  if (bin === 'google-chrome' && exists('/usr/bin/google-chrome')) return '/usr/bin/google-chrome';
  return bin;
}

let _pwMod = null;
let _pwChecked = false;
async function loadPW() {
  if (_pwChecked) return _pwMod;
  _pwChecked = true;
  try {
    const m = await import('playwright-core');
    _pwMod = m?.chromium ? m : m?.default?.chromium ? m.default : null;
  } catch {
    _pwMod = null;
  }
  return _pwMod;
}

/**
 * 真实网页镜头拍摄（Playwright + 系统 Chrome）：
 * 支持滚动定位（selector/scrollY）、真实元素坐标采集（camera/annotate → elements/autoAnnotations）、隐藏干扰元素。
 * 返回 {engine, elements, autoAnnotations, scrollY, missingSelectors}；截图写到 outPng。
 */
async function runPageShot(target, opts = {}) {
  const {width = 1600, height = 900, outPng, wait = 5000, proxy = ''} = opts;
  const selector = opts.selector ? String(opts.selector) : '';
  const scrollYNum = opts.scrollY != null && Number.isFinite(Number(opts.scrollY)) ? Number(opts.scrollY) : null;
  const scrollOffset = Number(opts.scrollOffset) || 0;
  const hide = Array.isArray(opts.hide) ? opts.hide.filter((s) => typeof s === 'string' && s.trim()) : [];
  const settle = Math.max(0, Number(opts.settle) || 650);
  const annotateIn = Array.isArray(opts.annotate) ? opts.annotate.filter((a) => a && (a.sel || a.selector)) : [];
  const cameraIn = Array.isArray(opts.camera) ? opts.camera.filter((k) => k && (k.sel || k.selector)) : [];
  const pw = await loadPW();
  if (!pw) throw new Error('playwright-core 不可用');
  const browser = await pw.chromium.launch({
    executablePath: chromeExecutable(),
    headless: true,
    args: ['--no-sandbox', '--disable-gpu', '--disable-dev-shm-usage', '--hide-scrollbars', '--no-first-run', '--disable-extensions'],
    ...(proxy ? {proxy: {server: proxy}} : {}),
  });
  try {
    const page = await browser.newPage({viewport: {width, height}, deviceScaleFactor: 1});
    const budget = Math.max(2500, Math.min(Number(wait) || 5000, 15000));
    await page.goto(target, {waitUntil: 'domcontentloaded', timeout: budget});
    await page.waitForLoadState('load', {timeout: budget}).catch(() => {});
    await page.waitForLoadState('networkidle', {timeout: Math.min(budget, 8000)}).catch(() => {});
    if (hide.length) {
      await page.addStyleTag({content: hide.map((s) => `${s}{visibility:hidden!important;opacity:0!important}`).join('\n')}).catch(() => {});
    }
    const scrollInfo = await page.evaluate(
      ({selector, scrollY, scrollOffset}) => {
        if (selector) {
          let el = null;
          try {
            el = document.querySelector(selector);
          } catch {}
          if (!el) return {ok: false, y: Math.round(window.scrollY)};
          const y = el.getBoundingClientRect().top + window.scrollY + scrollOffset;
          window.scrollTo(0, Math.max(0, Math.round(y)));
          return {ok: true, y: Math.round(window.scrollY)};
        }
        if (typeof scrollY === 'number' && Number.isFinite(scrollY)) {
          window.scrollTo(0, Math.max(0, Math.round(scrollY)));
          return {ok: true, y: Math.round(window.scrollY)};
        }
        return {ok: true, y: Math.round(window.scrollY)};
      },
      {selector, scrollY: scrollYNum, scrollOffset},
    );
    await page.waitForTimeout(settle);
    const sels = [...new Set([...annotateIn.map((a) => a.sel || a.selector), ...cameraIn.map((k) => k.sel || k.selector)])];
    const raw = sels.length
      ? await page.evaluate(
          ({sels, W, H}) => {
            const out = {};
            for (const sel of sels) {
              let el = null;
              try {
                el = document.querySelector(sel);
              } catch {}
              if (!el) {
                out[sel] = null;
                continue;
              }
              const r = el.getBoundingClientRect();
              out[sel] = {
                x: +(r.left / W).toFixed(4),
                y: +(r.top / H).toFixed(4),
                w: +(r.width / W).toFixed(4),
                h: +(r.height / H).toFixed(4),
                text: String(el.innerText || el.getAttribute('aria-label') || '').trim().replace(/\s+/g, ' ').slice(0, 80),
              };
            }
            return out;
          },
          {sels, W: width, H: height},
        )
      : {};
    const elements = {};
    for (const sel of sels) if (raw[sel]) elements[sel] = raw[sel];
    const tones = ['cyan', 'green', 'blue', 'pink'];
    const autoAnnotations = [];
    for (let i = 0; i < annotateIn.length && autoAnnotations.length < 4; i++) {
      const a = annotateIn[i];
      const sel = a.sel || a.selector;
      const r = raw[sel];
      if (!r || r.w <= 0 || r.h <= 0) continue;
      // 只取视口内可见部分，露出不足 30% 的元素不标注
      const x0 = Math.max(0, r.x);
      const y0 = Math.max(0, r.y);
      const x1 = Math.min(1, r.x + r.w);
      const y1 = Math.min(1, r.y + r.h);
      const iw = Math.max(0, x1 - x0);
      const ih = Math.max(0, y1 - y0);
      const visibleRatio = (iw * ih) / (r.w * r.h);
      if (visibleRatio < 0.3 || iw <= 0 || ih <= 0) continue;
      const padX = 0.008;
      const padY = 0.01;
      const bx0 = Math.max(0, x0 - padX);
      const by0 = Math.max(0, y0 - padY);
      const bx1 = Math.min(1, x1 + padX);
      const by1 = Math.min(1, y1 + padY);
      const label = String(a.label || r.text || '').trim().slice(0, 20);
      const an = {
        x: +bx0.toFixed(4),
        y: +by0.toFixed(4),
        w: +Math.min(1 - bx0, Math.max(0.02, bx1 - bx0)).toFixed(4),
        h: +Math.min(1 - by0, Math.max(0.02, by1 - by0)).toFixed(4),
        ...(label ? {label} : {}),
        tone: ['cyan', 'blue', 'pink', 'green', 'yellow', 'red'].includes(a.tone) ? a.tone : tones[i % tones.length],
      };
      if (a.at != null && Number.isFinite(Number(a.at))) an.at = Math.max(0, Number(a.at));
      autoAnnotations.push(an);
    }
    await page.screenshot({path: outPng, type: 'png', fullPage: false});
    return {engine: 'playwright', elements, autoAnnotations, scrollY: scrollInfo.y, missingSelectors: sels.filter((s) => !raw[s])};
  } finally {
    await browser.close().catch(() => {});
  }
}

async function pollinationsImage(prompt, {width, height, seed, model}, file, logLines) {
  const mdl = model || process.env.FC_AI_IMAGE_MODEL || 'flux';
  const sd = seed ?? 42;
  const url = `https://image.pollinations.ai/prompt/${encodeURIComponent(prompt)}?width=${width}&height=${height}&model=${encodeURIComponent(mdl)}&nologo=true&seed=${sd}`;
  const tmp = `${file}.part-${process.pid}`;
  const maxAttempts = Math.max(1, Number(process.env.FC_AI_IMAGE_RETRIES || 4));
  let lastErr = '';
  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
    fs.rmSync(tmp, {force: true});
    const r = spawnSync('curl', ['-sS', '--connect-timeout', '20', '--max-time', '150', '-A', UA, '-o', tmp, '-w', '%{http_code}', url], {encoding: 'utf8'});
    const code = parseInt(String(r.stdout || '').trim(), 10) || 0;
    if (r.status === 0 && code === 200 && exists(tmp) && fs.statSync(tmp).size > 2000) {
      fs.renameSync(tmp, file);
      return;
    }
    let body = '';
    if (exists(tmp)) {
      try {
        body = fs.readFileSync(tmp, 'utf8').slice(0, 500);
      } catch {}
      fs.rmSync(tmp, {force: true});
    }
    const m = /Retry after (\d+)s/i.exec(body);
    const waitS = m ? Math.min(90, Math.max(2, Number(m[1]))) : code === 402 || code === 429 ? 30 : 5;
    lastErr = `HTTP ${code || r.status || '?'} ${body.replace(/\s+/g, ' ').slice(0, 160)}`;
    logLines.push(`  … ai_image 第 ${attempt}/${maxAttempts} 次失败（${lastErr.slice(0, 80)}），${waitS}s 后重试`);
    if (attempt < maxAttempts) await sleep(waitS * 1000);
  }
  throw new Error(`ai_image 生成失败: ${lastErr}`);
}

function minimaxKey() {
  if (process.env.MINIMAX_API_KEY) return process.env.MINIMAX_API_KEY;
  const envFile = path.join(process.env.HOME || '', '.config', 'paishazi', 'minimax.env');
  if (!exists(envFile)) return '';
  for (const line of fs.readFileSync(envFile, 'utf8').split('\n')) {
    const m = /^\s*(?:export\s+)?MINIMAX_API_KEY\s*=\s*["']?([^"'\s]+)/.exec(line);
    if (m) return m[1];
  }
  return '';
}

async function minimaxVideo(prompt, {model, duration, resolution}, outAbs, logLines) {
  const key = minimaxKey();
  if (!key) throw new Error('ai_video minimax: 未找到 MINIMAX_API_KEY');
  const base = (process.env.MINIMAX_API_BASE || 'https://api.minimaxi.com').replace(/\/$/, '');
  const hdr = {Authorization: `Bearer ${key}`, 'Content-Type': 'application/json'};
  const post = async (p, body) => {
    const res = await fetch(base + p, {method: 'POST', headers: hdr, body: JSON.stringify(body)});
    return res.json();
  };
  const get = async (p) => (await fetch(base + p, {headers: {Authorization: `Bearer ${key}`}})).json();
  const created = await post('/v1/video_generation', {model: model || 'MiniMax-Hailuo-02', prompt, duration: duration || 6, resolution: resolution || '768P'});
  const taskId = created?.task_id;
  if (!taskId) throw new Error(`minimax 创建任务失败: ${JSON.stringify(created).slice(0, 200)}`);
  logLines.push(`  … ai_video minimax 任务 ${String(taskId).slice(0, 12)}… 生成中`);
  let fileId = '';
  for (let i = 0; i < 60; i++) {
    await sleep(10000);
    const q = await get(`/v1/query/video_generation?task_id=${encodeURIComponent(taskId)}`);
    const st = q?.status;
    if (st === 'Success') {
      fileId = q.file_id;
      break;
    }
    if (st === 'Fail') throw new Error(`minimax 生成失败: ${JSON.stringify(q).slice(0, 200)}`);
  }
  if (!fileId) throw new Error('minimax 生成超时');
  const fr = await get(`/v1/files/retrieve?file_id=${encodeURIComponent(fileId)}`);
  const dl = fr?.file?.download_url;
  if (!dl) throw new Error(`minimax 取下载地址失败: ${JSON.stringify(fr).slice(0, 200)}`);
  curlToFile(dl, outAbs, {timeout: 300});
}

/* ---- HeyGen（ai_video provider: heygen）：数字人口播片段，管线里当无声 B-roll 用 ---- */
// key：HEYGEN_API_KEY 或 ~/.heygen_key（HEYGEN_KEY_FILE 可覆盖）；relay 走 RELAY_KEY / ~/.config/ai-relay/relay-key。
// 默认经 relay.geoloopos.com/heygen 中转（国内直连 api.heygen.com 不通），可用 HEYGEN_API_BASE 覆盖。
const HEYGEN_DEFAULT_VOICE = 'd0eeb7e24a7a4eafb3eca93d815764bc'; // 与 tts.py 一致：账号里的克隆音
const HEYGEN_USD_PER_SEC = {avatar_iii: 0.017, avatar_iv: 0.0373}; // 实测反推的单价上界，仅作估算

function readSecretFile(file) {
  try {
    return fs.readFileSync(String(file).replace(/^~(?=\/)/, process.env.HOME || ''), 'utf8').trim();
  } catch {
    return '';
  }
}
function heygenKey() {
  return (process.env.HEYGEN_API_KEY || '').trim() || readSecretFile(process.env.HEYGEN_KEY_FILE || '~/.heygen_key');
}
function heygenRelayKey() {
  return (process.env.RELAY_KEY || '').trim() || readSecretFile(process.env.HEYGEN_RELAY_KEY_FILE || '~/.config/ai-relay/relay-key');
}

/** 归一化 HeyGen 建片参数（decl > env > 默认）；导出供测试 */
export function heygenVideoConfig(a, W, H, env = process.env) {
  return {
    avatarId: String(a.avatarId || a.avatar || env.FC_HEYGEN_AVATAR_ID || '').trim(),
    voiceId: String(a.voiceId || a.voice || env.FC_HEYGEN_VOICE_ID || HEYGEN_DEFAULT_VOICE).trim(),
    engine: String(a.engine || env.FC_HEYGEN_ENGINE || 'avatar_iii').trim(),
    resolution: String(a.resolution || env.FC_HEYGEN_RESOLUTION || '720p').trim(),
    aspectRatio: String(a.aspectRatio || (W > H ? '16:9' : W < H ? '9:16' : '1:1')),
  };
}

async function heygenApi(base, pathname, {key, relayKey, method = 'GET', body, idempotencyKey} = {}) {
  const headers = {'X-Api-Key': key, 'User-Agent': 'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 Chrome/120 Safari/537.36'};
  if (relayKey) headers['x-relay-key'] = relayKey;
  if (body) headers['Content-Type'] = 'application/json';
  if (idempotencyKey) headers['Idempotency-Key'] = idempotencyKey;
  const res = await fetch(base + pathname, {method, headers, body: body ? JSON.stringify(body) : undefined, signal: AbortSignal.timeout(60000)});
  const txt = await res.text();
  let json = null;
  try {
    json = JSON.parse(txt);
  } catch {}
  if (!res.ok) {
    const msg = json?.error?.message || json?.error || json?.message || txt;
    throw new Error(`HeyGen ${method} ${pathname} HTTP ${res.status}: ${String(msg).replace(/\s+/g, ' ').slice(0, 200)}`);
  }
  return json || {};
}

/** 建片 → 轮询 → 下载 → 静音并裁到目标时长。返回 {videoId, runtime, rawDur, cost}；绝不保留 video_page_url */
export async function heygenVideo(prompt, cfg, {duration, caption, idempotencyKey}, outAbs, logLines) {
  const key = heygenKey();
  if (!key) throw new Error('ai_video heygen: 未找到 HEYGEN_API_KEY（或 ~/.heygen_key）');
  if (!cfg.avatarId) throw new Error('ai_video heygen: 缺少 avatarId（HeyGen look id，不是 group id；可在素材声明写 avatarId 或设 FC_HEYGEN_AVATAR_ID）');
  const base = String(process.env.HEYGEN_API_BASE || 'https://relay.geoloopos.com/heygen').replace(/\/$/, '');
  const relayKey = heygenRelayKey();
  const body = {type: 'avatar', avatar_id: cfg.avatarId, voice_id: cfg.voiceId, script: prompt, aspect_ratio: cfg.aspectRatio, resolution: cfg.resolution, engine: {type: cfg.engine}};
  if (caption) body.caption = typeof caption === 'object' ? caption : {file_format: 'srt', style: 'default'};
  const created = await heygenApi(base, '/v3/videos', {key, relayKey, method: 'POST', body, idempotencyKey});
  const cd = created?.data && !Array.isArray(created.data) ? created.data : created;
  const videoId = cd?.id || cd?.video_id;
  if (!videoId) throw new Error(`HeyGen 建片失败: ${JSON.stringify(created).slice(0, 200)}`);
  logLines.push(`  … ai_video heygen 任务 ${String(videoId).slice(0, 12)}… 渲染中`);
  const pollMs = Math.max(10, Number(process.env.FC_HEYGEN_POLL_MS) || 10000);
  const timeoutMs = Math.max(1000, Number(process.env.FC_HEYGEN_TIMEOUT_MS) || 20 * 60 * 1000);
  const t0 = Date.now();
  let done = null;
  while (Date.now() - t0 < timeoutMs) {
    await sleep(pollMs);
    const q = await heygenApi(base, `/v3/videos/${encodeURIComponent(videoId)}`, {key, relayKey});
    const d = q?.data && !Array.isArray(q.data) ? q.data : q;
    const st = String(d?.status || '').toLowerCase();
    if (st === 'completed' || st === 'complete' || st === 'success') {
      done = d;
      break;
    }
    if (st === 'failed' || st === 'error') {
      const msg = d?.error?.message || d?.error_message || d?.error || st;
      throw new Error(`HeyGen 渲染失败: ${String(msg).slice(0, 200)}`);
    }
  }
  if (!done) throw new Error(`HeyGen 渲染超时（${Math.round(timeoutMs / 1000)}s）video=${videoId}`);
  if (!done.video_url) throw new Error(`HeyGen 已完成但没有 video_url（video=${videoId}）`);
  ensureDir(path.dirname(outAbs));
  const raw = `${outAbs}.heygen.raw-${process.pid}.mp4`;
  try {
    curlToFile(done.video_url, raw, {timeout: 300});
    const rawDur = ffprobeDur(raw) || Number(done.duration) || duration;
    const runtime = Math.min(duration, rawDur);
    const args = ['-y', '-loglevel', 'error', '-i', raw, '-t', String(runtime), '-an'];
    if (rawDur > duration + 0.05) args.push('-c:v', 'libx264', '-preset', 'veryfast', '-crf', '20', '-pix_fmt', 'yuv420p');
    else args.push('-c:v', 'copy');
    args.push('-movflags', '+faststart', outAbs);
    const rr = spawnSync('ffmpeg', args, {encoding: 'utf8', timeout: 300000});
    if (rr.status !== 0) throw new Error(`heygen ffmpeg 处理失败: ${String(rr.stderr || rr.stdout || '').slice(-300)}`);
    const rateEnv = process.env.FC_HEYGEN_COST_USD_PER_SEC;
    const rate = rateEnv !== undefined && rateEnv !== '' ? Number(rateEnv) : (HEYGEN_USD_PER_SEC[cfg.engine] ?? null);
    const cost = rate !== null && Number.isFinite(rate) ? +(rate * rawDur).toFixed(4) : null;
    return {videoId, runtime: +runtime.toFixed(2), rawDur: +rawDur.toFixed(2), cost};
  } finally {
    fs.rmSync(raw, {force: true});
  }
}

/** 执行器统一入口：返回 {src, info}；带 meta 缓存（fp 不变且文件在则跳过） */
async function execOne(ref, cacheBase, spec, force, logLines, root) {
  const exec = ref._exec;
  const specW = spec.timing?.width || 1080;
  const specH = spec.timing?.height || 1920;
  const metaFile = cacheBase + '.source.json';
  if (exec === 'screenshot') {
    const width = Number(ref.width || ref.w) || 1600;
    const height = Number(ref.height || ref.h) || 900;
    const wait = Number(ref.wait) || 5000;
    const selector = ref.selector || '';
    const scrollY = ref.scrollY ?? '';
    const scrollOffset = ref.scrollOffset ?? '';
    const annotate = Array.isArray(ref.annotate) ? ref.annotate : [];
    const camera = Array.isArray(ref.camera) ? ref.camera : [];
    const hide = Array.isArray(ref.hide) ? ref.hide : [];
    const settle = ref.settle ?? '';
    const fp = hashInputs({exec, url: ref.url || '', file: ref.file || '', w: ref.w || 0, h: ref.h || 0, wait, selector, scrollY, scrollOffset, annotate, camera, hide, settle, v: 2});
    const meta = force ? null : readJson(metaFile, null);
    const file = cacheBase + '.png';
    if (meta && meta._fp === fp && exists(file)) return {src: file, info: meta.info};
    let target;
    let host = '';
    if (ref.url) {
      target = ref.url;
      try {
        host = new URL(ref.url).host;
      } catch {}
    } else {
      let f = String(ref.file).replace(/^~(?=\/)/, process.env.HOME || '');
      if (!path.isAbsolute(f)) {
        const cand = [path.join(root, f), path.join(root, 'public', f)].find(exists);
        if (cand) f = cand;
      }
      if (!exists(f)) throw new Error(`screenshot 页面文件不存在: ${f}`);
      target = pathToFileURL(f).href;
    }
    ensureDir(path.dirname(file));
    const tmp = `${cacheBase}.part-${process.pid}.png`;
    const proxy = ref.url ? pickProxy(spec) : '';
    let shot;
    try {
      shot = await runPageShot(target, {width, height, outPng: tmp, wait, proxy, selector, scrollY, scrollOffset, annotate, camera, hide, settle});
    } catch (e) {
      // Playwright 不可用/失败 → 回退旧 Chrome CLI 静态截图（无元素坐标）
      logLines.push(`  ! Playwright 拍摄失败，回退 chrome CLI: ${String(e.message || e).replace(/\s+/g, ' ').slice(0, 120)}`);
      fs.rmSync(tmp, {force: true});
      runChromeShot(target, {width, height, outPng: tmp, wait, proxy});
      shot = {engine: 'chrome-cli', elements: {}, autoAnnotations: []};
    }
    fs.renameSync(tmp, file);
    const info = {
      source: 'screenshot',
      provider: shot.engine === 'playwright' ? 'playwright-chrome' : 'chrome-headless',
      url: ref.url || undefined,
      file: ref.file || undefined,
      page: target,
      credit: ref.credit || host,
      license: ref.license || 'own',
      capturedAt: new Date().toISOString(),
      shotW: width,
      shotH: height,
    };
    if (shot.elements && Object.keys(shot.elements).length) info.elements = shot.elements;
    if (shot.autoAnnotations && shot.autoAnnotations.length) info.autoAnnotations = shot.autoAnnotations;
    if (Array.isArray(shot.missingSelectors) && shot.missingSelectors.length) info.missingSelectors = shot.missingSelectors;
    if (typeof shot.scrollY === 'number') info.scrollY = shot.scrollY;
    atomicWriteJson(metaFile, {_fp: fp, info});
    logLines.push(`  ↓ screenshot ${target.slice(0, 70)} (${width}×${height}${shot.engine === 'playwright' ? ' · playwright' : ''})`);
    return {src: file, info};
  }
  if (exec === 'icon') {
    const name = String(ref.name || '');
    const toneName = ref.tone || 'cyan';
    const color = ref.color || TONE_HEX[toneName] || TONE_HEX.cyan;
    const bg = ref.bg === 'none' ? 'transparent' : ref.bg || '#161B24';
    const fp = hashInputs({exec, name, color, bg, v: 2});
    const meta = force ? null : readJson(metaFile, null);
    const file = cacheBase + '.png';
    if (meta && meta._fp === fp && exists(file)) return {src: file, info: meta.info};
    const lib = readJson(path.join(KIT_ASSETS, 'icons', 'lucide.json'), {icons: {}});
    let body = lib.icons?.[name]?.body;
    let source = 'bundled';
    if (!body) {
      try {
        const res = await fetch(`https://api.iconify.design/lucide.json?icons=${encodeURIComponent(name)}`);
        if (res.ok) {
          const j = await res.json();
          body = j.icons?.[name]?.body;
          source = 'iconify';
        }
      } catch {}
    }
    if (!body) throw new Error(`icon 不存在: ${name}（内置 ${Object.keys(lib.icons || {}).length} 个 lucide 图标）`);
    const size = 640;
    const htmlFile = `${cacheBase}.part-${process.pid}.html`;
    ensureDir(path.dirname(htmlFile));
    fs.writeFileSync(
      htmlFile,
      `<!doctype html><html><body style="margin:0;width:${size}px;height:${size}px;display:flex;align-items:center;justify-content:center;background:${bg};color:${color}"><svg xmlns="http://www.w3.org/2000/svg" style="color:${color}" width="384" height="384" viewBox="0 0 24 24" fill="none" stroke="${color}" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">${body.replaceAll('currentColor', color)}</svg></body></html>`,
    );
    const tmp = `${cacheBase}.part-${process.pid}.png`;
    try {
      runChromeShot(pathToFileURL(htmlFile).href, {width: size, height: size, outPng: tmp, wait: 800});
      fs.renameSync(tmp, file);
    } finally {
      fs.rmSync(htmlFile, {force: true});
    }
    const info = {source: 'icon', provider: 'lucide', icon: name, license: 'ISC', credit: 'Lucide Icons', url: `https://lucide.dev/icons/${name}`, tone: toneName};
    atomicWriteJson(metaFile, {_fp: fp, info});
    logLines.push(`  ↓ icon ${name} (${toneName}${source === 'iconify' ? ', iconify' : ''})`);
    return {src: file, info};
  }
  if (exec === 'ai_image') {
    const provider = ref.provider || process.env.FC_AI_IMAGE_PROVIDER || 'pollinations';
    if (provider !== 'pollinations') throw new Error(`未知 ai_image provider: ${provider}`);
    const model = ref.model || process.env.FC_AI_IMAGE_MODEL || 'flux';
    const seed = ref.seed ?? 42;
    const width = Number(ref.width || ref.w) || (specW > specH ? 1280 : 768);
    const height = Number(ref.height || ref.h) || (specW > specH ? 720 : 1344);
    const fp = hashInputs({exec, provider, model, prompt: ref.prompt, seed, width, height});
    const meta = force ? null : readJson(metaFile, null);
    const file = cacheBase + '.jpg';
    if (meta && meta._fp === fp && exists(file)) return {src: file, info: meta.info};
    ensureDir(path.dirname(file));
    await pollinationsImage(String(ref.prompt), {width, height, seed, model}, file, logLines);
    const info = {source: 'ai_image', provider: 'pollinations', model, prompt: String(ref.prompt), seed, width, height, license: 'ai-generated', credit: 'Pollinations.ai', cost: 0, costUnit: 'USD', generatedAt: new Date().toISOString()};
    atomicWriteJson(metaFile, {_fp: fp, info});
    logLines.push(`  ↓ ai_image [${provider}/${model}] "${String(ref.prompt).slice(0, 50)}"`);
    return {src: file, info};
  }
  throw new Error(`未知素材执行器: ${exec}`);
}

/** ai_video 执行器：输出 mp4 到 outAbs */
async function aiVideoExec(a, key, srcDir, outAbs, root, spec, force, logLines) {
  const provider = a.provider || process.env.FC_AI_VIDEO_PROVIDER || 'kenburns';
  const prompt = String(a.prompt || '');
  const duration = Math.max(2, Math.min(15, Number(a.duration) || 4));
  const W = spec.timing?.width || 1080;
  const H = spec.timing?.height || 1920;
  const metaFile = path.join(srcDir, `${key}.source.json`);
  const hgCfg = provider === 'heygen' ? heygenVideoConfig(a, W, H) : null;
  const fp = hashInputs({exec: 'ai_video', provider, prompt, duration, W, H, model: a.model || '', seed: a.seed ?? 42, ...(hgCfg ? {avatarId: hgCfg.avatarId, voiceId: hgCfg.voiceId, engine: hgCfg.engine, resolution: hgCfg.resolution, aspectRatio: hgCfg.aspectRatio, caption: a.caption || null} : {})});
  const meta = force ? null : readJson(metaFile, null);
  if (meta && meta._fp === fp && exists(outAbs)) return meta.info;
  ensureDir(path.dirname(outAbs));
  let info;
  if (provider === 'kenburns') {
    const sw = Number(a.width) || (W > H ? 1280 : 768);
    const sh = Number(a.height) || (W > H ? 720 : 1344);
    const still = await execOne({_exec: 'ai_image', prompt, provider: a.imageProvider, model: a.imageModel, seed: a.seed ?? 42, width: sw, height: sh}, path.join(srcDir, `${key}_still`), spec, force, logLines, root);
    const tmp = `${outAbs}.part-${process.pid}.mp4`;
    const vf = `scale=${W * 2}:${H * 2}:force_original_aspect_ratio=increase,crop=${W * 2}:${H * 2},zoompan=z='min(zoom+0.0012,1.30)':x='iw/2-(iw/zoom/2)':y='ih/2-(ih/zoom/2)':d=1:fps=30:s=${W}x${H},format=yuv420p`;
    const r = spawnSync('ffmpeg', ['-y', '-loglevel', 'error', '-loop', '1', '-framerate', '30', '-t', String(duration), '-i', still.src, '-vf', vf, '-t', String(duration), '-an', '-c:v', 'libx264', '-preset', 'veryfast', '-crf', '23', '-movflags', '+faststart', tmp], {encoding: 'utf8', timeout: 180000});
    if (r.status !== 0) {
      fs.rmSync(tmp, {force: true});
      throw new Error(`kenburns ffmpeg 失败: ${String(r.stderr || r.stdout || '').slice(-300)}`);
    }
    fs.renameSync(tmp, outAbs);
    info = {source: 'ai_video', provider: 'kenburns', motion: 'kenburns', prompt, duration, license: 'ai-generated', credit: 'Ken Burns + ' + (still.info?.credit || 'Pollinations.ai'), stillPrompt: prompt, stillLicense: still.info?.license, cost: 0, costUnit: 'USD', generatedAt: new Date().toISOString()};
  } else if (provider === 'minimax') {
    await minimaxVideo(prompt, {model: a.model, duration, resolution: a.resolution}, outAbs, logLines);
    const costEnv = process.env.FC_AI_VIDEO_COST_USD;
    info = {source: 'ai_video', provider: 'minimax', model: a.model || 'MiniMax-Hailuo-02', prompt, duration, license: 'ai-generated', credit: 'MiniMax Hailuo', cost: costEnv ? Number(costEnv) : null, costUnit: 'USD', generatedAt: new Date().toISOString()};
  } else if (provider === 'heygen') {
    // 确定性 Idempotency-Key：同一组输入 24h 内重试不会重复扣费（HeyGen 24h 重放返回同一 video）
    const r = await heygenVideo(prompt, hgCfg, {duration, caption: a.caption, idempotencyKey: `fc-${fp.slice(0, 32)}`}, outAbs, logLines);
    info = {source: 'ai_video', provider: 'heygen', engine: hgCfg.engine, model: hgCfg.engine, prompt, duration: r.runtime, requestedDuration: duration, sourceDuration: r.rawDur, resolution: hgCfg.resolution, aspectRatio: hgCfg.aspectRatio, videoId: r.videoId, avatarId: hgCfg.avatarId, voiceId: hgCfg.voiceId, muted: true, license: 'ai-generated', credit: `HeyGen ${hgCfg.engine}`, cost: r.cost, costUnit: 'USD', costEstimated: r.cost !== null, generatedAt: new Date().toISOString()};
  } else {
    throw new Error(`未知 ai_video provider: ${provider}`);
  }
  atomicWriteJson(metaFile, {_fp: fp, info});
  logLines.push(`  ↓ ai_video [${provider}] "${prompt.slice(0, 50)}" ${duration}s ${W}×${H}`);
  return info;
}

async function fetchOne(ref, cacheBase, spec, force, logLines, root) {
  if (ref && ref._exec) return execOne(ref, cacheBase, spec, force, logLines, root);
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
  // bgm：默认曲 + 曲库（audio/bgm.m4a、audio/bgm/<name>.m4a 等）从 KIT_ASSETS 补齐
  const bgm = spec.audio?.bgm?.file;
  if (typeof bgm === 'string' && bgm && !bgm.includes('..') && path.isAbsolute(bgm) === false) {
    const dst = path.join(pub, bgm);
    const src = path.join(KIT_ASSETS, bgm);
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
export const isVideoAsset = (a) => a.kind === 'video' || a.kind === 'ai_video' || String(a.role || '').startsWith('video') || /\.(mp4|webm|mov|m4v)(\?|$)/i.test(String(a.path || a.file || a.url || ''));

/** v3：把 beat.assets 展开成合成 spec.assets.images 条目（key = v3_<id>，产物 public/img/v3_<id>.jpg），视频单独返回 */
export function expandV3Assets(spec, imgs) {
  const videoDecls = [];
  if (!(spec.specVersion === V3_VERSION || (spec.beats || []).some((b) => b && b.visual))) return {videoDecls};
  for (const a of v3AssetDecls(spec)) {
    const key = `v3_${a.id}`;
    if (imgs[key]) continue;
    const kind = a.kind || '';
    if (kind === 'ai_video') {
      if (a.prompt) videoDecls.push([key, {...a, _exec: 'ai_video'}]);
      continue; // 缺 prompt → 不进入，timeline 降级
    }
    if (isVideoAsset(a)) {
      videoDecls.push([key, a]);
      continue;
    }
    const base = {out: key, focus: a.focus, ...(a.w ? {w: Number(a.w)} : {}), ...(a.h ? {h: Number(a.h)} : {})};
    if (kind === 'screenshot') {
      if (a.url || a.file) imgs[key] = {...base, w: Number(a.w) || 1620, h: Number(a.h) || 1200, _exec: 'screenshot', url: a.url, file: a.file, wait: a.wait, license: a.license || 'own', credit: a.credit, selector: a.selector, scrollY: a.scrollY, scrollOffset: a.scrollOffset, annotate: a.annotate, camera: a.camera, hide: a.hide, settle: a.settle};
      continue;
    }
    if (kind === 'icon') {
      if (a.name) imgs[key] = {...base, w: Number(a.w) || 1024, h: Number(a.h) || 1024, _exec: 'icon', name: a.name, tone: a.tone, color: a.color, bg: a.bg};
      continue;
    }
    if (kind === 'ai_image') {
      if (a.prompt) imgs[key] = {...base, _exec: 'ai_image', prompt: a.prompt, provider: a.provider, model: a.model, seed: a.seed, role: a.role};
      continue;
    }
    if (a.path || a.file) imgs[key] = {...base, file: a.path || a.file, license: a.license || 'own', credit: a.credit || ''};
    else if (a.url) imgs[key] = {...base, url: a.url, headers: a.headers, license: a.license, credit: a.credit};
    else if (a.commons) imgs[key] = {...base, commons: a.commons, pick: a.pick || 0};
    else if (a.query || a.prompt) imgs[key] = {...base, intent: String(a.query || a.prompt), keywords: a.keywords, fallback: 'none'};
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
  const declSig = (a) => [a.kind || '', a.role || '', a.path || a.file || a.url || '', a.query || '', a.prompt || '', a.provider || '', a.name || '', a.seed ?? '', a.wait ?? '', a.duration ?? '', a.tone || '', a.avatarId || a.avatar || '', a.voiceId || a.voice || '', a.engine || '', a.resolution || '', a.aspectRatio || '', a.caption || '', a.selector || '', a.scrollY ?? '', JSON.stringify(a.annotate || ''), JSON.stringify(a.camera || '')];
  const stageFp = hashInputs({imgs, v3: videoDecls.map(([k, a]) => [k, ...declSig(a)]), W, H, force: false});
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
      if (a._exec === 'ai_video') {
        const info = await aiVideoExec(a, key, srcDir, outAbs, root, spec, force, logLines);
        manifest[key] = {...info, out: outRel, type: 'video'};
      } else if (a.path || a.file) {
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
