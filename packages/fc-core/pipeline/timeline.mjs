// FC Pipeline v2 — 时间轴/字幕引擎：spec + 词级时间轴 → src/data.generated.json
import fs from 'node:fs';
import path from 'node:path';
import {execFileSync} from 'node:child_process';
import {exists, ffprobeDur, log, readJson, warn, writeJson} from './common.mjs';
import {hashInputs, atomicWriteJson, beginStage, completeStage, isStageFresh} from './state.mjs';
import {DEFAULT_TRANSITIONS, ARTIFACT_VERSION, assertArtifact} from '../../fc-spec/src/index.mjs';
import {imgRef} from './assets.mjs';
import {matchVideoManifest} from './semantic.mjs';
import {GEN_PREFIX, readGeneratedManifest, readGeneratedDefs, generatedMap, isGeneratedActive, syncGenerated, probeGenerated} from './generated.mjs';

const isPunct = (c, prev = '', next = '') => {
  if (c === '.' && /[A-Za-z0-9]/.test(prev) && /[A-Za-z0-9]/.test(next)) return false;
  return /[\s，。、；：！？,.;:!?—…（）()《》“”"']/.test(c);
};
const units = (s) => [...s].reduce((a, c) => a + (isPunct(c) ? 0 : /[一-鿿]/.test(c) ? 1 : 0.55), 0);
/** 视觉宽度（字幕中文/全角=1，半角≈0.6，标点≈0.5） */
const vis = (c) => (/\s/.test(c) ? 0 : isPunct(c) ? 0.45 : /[一-鿿　-〿＀-￯]/.test(c) ? 1 : 0.6);

export function align(text, words) {
  const flat = [];
  for (const w of words) {
    const cs = [...w.text];
    cs.forEach((ch, k) => flat.push({ch, start: w.start + (w.dur * k) / cs.length, end: w.start + (w.dur * (k + 1)) / cs.length}));
  }
  const cells = [];
  let j = 0;
  const chars = [...text];
  for (let i = 0; i < chars.length; i++) {
    const ch = chars[i];
    if (isPunct(ch, chars[i - 1] || '', chars[i + 1] || '')) continue;
    let k = j;
    while (k < flat.length && k < j + 6 && flat[k].ch !== ch) k++;
    if (k < flat.length && k < j + 6) {
      cells.push({ch, start: flat[k].start, end: flat[k].end});
      j = k + 1;
    } else {
      const nx = flat[j]?.start ?? (flat.length ? flat[flat.length - 1].end : 0);
      cells.push({ch, start: nx, end: nx, missing: true});
    }
  }
  return cells;
}

export function splitCues(text, cells, MAXU = 11, opts = {}) {
  const protect = (opts.protect || []).filter(Boolean);
  const chars = [...text];
  const clauses = [];
  let cur = '';
  let startIdx = 0,
    ci = 0;
  for (let i = 0; i < chars.length; i++) {
    const ch = chars[i];
    if (isPunct(ch, chars[i - 1] || '', chars[i + 1] || '')) {
      if (/\s/.test(ch)) continue;
      const hard = /[。！？!?]/.test(ch);
      const keep = /[！？!?]/.test(ch);
      if (cur.length) {
        clauses.push({text: cur + (keep ? ch : ''), from: startIdx, to: ci, hard});
        cur = '';
        startIdx = ci;
      }
      continue;
    }
    cur += ch;
    ci++;
  }
  if (cur.length) clauses.push({text: cur, from: startIdx, to: ci, hard: true});

  const out = [];
  let acc = null;
  const push = (t, a, b) => out.push({text: t, from: a, to: b, start: cells[a]?.start ?? 0, end: cells[b - 1]?.end ?? 0});
  for (const cl of clauses) {
    if (protect.some((kw) => cl.text.includes(kw))) cl.protect = true;
    if (units(cl.text) > MAXU) {
      if (acc) {
        push(acc.text, acc.from, acc.to);
        acc = null;
      }
      // 长句切分：尽量不把关键词切断（切点落在 kw 内部时回退到 kw 开头）
      const ccl = [...cl.text];
      const spans = [];
      for (const kw of protect) {
        const kcs = [...kw];
        for (let s = 0; s <= ccl.length - kcs.length; s++) {
          if (kcs.every((c, k) => ccl[s + k] === c)) spans.push([s, s + kcs.length]);
        }
      }
      const cellLen = cl.to - cl.from;
      // 均分切分：避免贪心留出单字尾巴（如「…要做的 / 事」）
      let o = 0;
      while (o < ccl.length) {
        // 剩余部分重新均分，而不是用全局目标套到底
        const remU = units(ccl.slice(o).join(''));
        const remK = Math.max(1, Math.ceil(remU / MAXU));
        const target = remU / remK;
        let n = 0,
          e = o;
        while (e < ccl.length) {
          const u = units(ccl[e]);
          if (e > o && (n + u > MAXU || n + u > target + 0.001)) break;
          n += u;
          e++;
        }
        if (e < ccl.length) {
          const sp = spans.find(([x, y]) => e > x && e < y);
          if (sp) {
            if (sp[0] > o) e = sp[0];
            else if (units(ccl.slice(o, sp[1]).join('')) <= MAXU) e = sp[1];
          }
        }
        push(ccl.slice(o, e).join(''), cl.from + Math.min(o, cellLen), cl.from + Math.min(e, cellLen));
        o = e;
      }
      continue;
    }
    if (cl.protect) {
      // 含要点关键词的短句单独成字幕：切镜按字幕起点触发，两个 kw 落在同一字幕会互相覆盖
      if (acc) {
        push(acc.text, acc.from, acc.to);
        acc = null;
      }
      acc = {...cl, hard: true};
      continue;
    }
    if (!acc) acc = {...cl};
    else if (!acc.hard && units(acc.text + cl.text) <= MAXU) {
      acc.text += cl.text;
      acc.to = cl.to;
      acc.hard = cl.hard;
    } else {
      push(acc.text, acc.from, acc.to);
      acc = {...cl};
    }
  }
  if (acc) push(acc.text, acc.from, acc.to);
  return out;
}

/** 宽度感知换行：返回断点（chars 数组下标，第二行起点）列表 */
export function wrapBreaks(chars, maxChars, maxLines = 2) {
  const w = chars.map((c) => vis(c.c));
  const total = w.reduce((a, b) => a + b, 0);
  if (total <= maxChars || chars.length < 4) return [];
  const breaks = [];
  let start = 0;
  while (start < chars.length) {
    let remain = 0;
    for (let i = start; i < chars.length; i++) remain += w[i];
    if (remain <= maxChars || breaks.length >= maxLines - 1) break;
    const target = remain / 2;
    let acc = 0,
      best = -1,
      bestScore = Infinity;
    for (let i = start + 1; i < chars.length - 1; i++) {
      acc += w[i - 1];
      if (acc < 2 || remain - acc < 2) continue;
      const bal = Math.abs(acc - target);
      const prevC = chars[i - 1].c;
      const bonus = /[，、；：,;:]/.test(prevC) ? -1.2 : 0;
      const score = bal + bonus;
      if (score < bestScore) {
        bestScore = score;
        best = i;
      }
    }
    if (best < 0) break;
    // 不在标点「！？」后单独断出半行：也允许
    breaks.push(best);
    start = best;
  }
  return breaks;
}

/** 给字幕 chars 打强调标记（hl: true） */
function markEmphasis(chars, emphasis) {
  if (!emphasis?.length) return chars;
  const text = chars.map((c) => c.c).join('');
  const flags = new Array(chars.length).fill(false);
  for (const word of emphasis) {
    if (!word) continue;
    let from = 0;
    for (;;) {
      const k = text.indexOf(word, from);
      if (k < 0) break;
      for (let i = k; i < k + word.length && i < chars.length; i++) flags[i] = true;
      from = k + word.length;
    }
  }
  return chars.map((c, i) => (flags[i] ? {...c, hl: true} : c));
}

function resolveSfxName(name) {
  if (!name) return null;
  if (name.includes('/')) return name;
  return /\.(mp3|wav|m4a)$/i.test(name) ? `sfx/${name}` : `sfx/${name}.mp3`;
}

function loadVideoManifest(root) {
  for (const f of [path.join(root, 'public', 'video_manifest.json'), path.join(root, 'public', 'video', 'manifest.json')]) {
    if (exists(f)) return readJson(f, null);
  }
  return null;
}

export function resolveBroll(root, spec, p, itemText) {
  const out = {...p};
  const rel = (v) => String(v || '').replace(/^\/+/, '');
  const hasVideo = (v) => typeof v === 'string' && !v.startsWith('intent:') && exists(path.join(root, 'public', rel(v.startsWith('video/') ? v : `video/${v}`)));
  if (!hasVideo(out.video)) {
    const manifest = loadVideoManifest(root);
    const text = [out.intent, out.title, out.sub, itemText, ...(Array.isArray(out.keywords) ? out.keywords : out.keywords ? [out.keywords] : [])].filter(Boolean).join(' ');
    const hit = manifest ? matchVideoManifest(manifest, text, {threshold: out.threshold ?? 0.15, existsFn: (f) => { const r = rel(String(f)); return exists(path.join(root, 'public', r)) || exists(path.join(root, 'public', 'video', r)); }}) : null;
    if (hit) {
      const r = rel(hit.file);
      out.video = exists(path.join(root, 'public', r)) ? r : `video/${r}`;
      out._matched = {score: hit.score, title: hit.title || '', license: hit.license || ''};
    } else {
      // 无语义匹配的视频素材：宁可不配图 → 降级为代码图形（Quote）
      const line = out.title || String(itemText || '').slice(0, 18) || '继续看';
      return {
        scene: 'Quote',
        props: {
          lines: [line],
          ...(out.sub ? {source: out.sub} : {}),
          size: [...line].length > 14 ? 64 : 92,
          _degradedFrom: 'Broll',
          _degradeReason: out.video ? '视频语义未匹配' : '无匹配视频素材',
        },
      };
    }
  }
  return {scene: 'Broll', props: out};
}

export function resolveProps(root, spec, scene, props, item = {}) {
  const p = structuredClone(props || {});
  const manifest = readJson(path.join(root, 'public', 'img', 'manifest.json'), {});
  if (scene === 'PointsImage') {
    p.items = (p.items || []).map((it) => ({...it, img: it.img ? imgRef(spec, it.img, manifest) : null}));
    if (p.items.some((it) => !it.img)) {
      // 有配图语义未匹配 → 整 beat 降级为代码图形 Checklist（不混用缺图卡片）
      return {
        scene: 'Checklist',
        props: {
          heading: p.heading,
          items: p.items.map((it) => ({t: it.t, d: it.d, kw: it.kw, hl: it.hl, ...(it.accent ? {accent: it.accent} : {})})),
          _degradedFrom: 'PointsImage',
          _degradeReason: '部分图片语义未匹配，降级 Checklist',
        },
      };
    }
  } else if (scene === 'HookText') {
    if (p.image) p.image = imgRef(spec, p.image, manifest);
  } else if (scene === 'Compare') {
    if (p.left?.img) p.left.img = imgRef(spec, p.left.img, manifest);
    if (p.right?.img) p.right.img = imgRef(spec, p.right.img, manifest);
  } else if (scene === 'Broll') {
    return resolveBroll(root, spec, p, item.text);
  }
  return {scene, props: p};
}

/** v3：解析 beat.visual 的素材引用；media.* 缺素材 / gen.* 缺失或降级时确定性降级为 text.quote */
export function resolveVisualProps(root, spec, item, manifest = null, opts = {}) {
  const man = manifest || readJson(path.join(root, 'public', 'img', 'manifest.json'), {});
  const v = item.visual || {};
  const comp = v.component;
  if (typeof comp === 'string' && comp.startsWith('legacy.')) {
    const name = comp.slice('legacy.'.length);
    const r = resolveProps(root, spec, name, v.props || {}, item);
    return {scene: r.scene, props: r.props, visual: {...v, component: `legacy.${r.scene}`, props: r.props}};
  }
  if (typeof comp === 'string' && comp.startsWith(GEN_PREFIX)) {
    const defs = opts.generated || readGeneratedDefs(root);
    const def = generatedMap(defs)[comp];
    const reason = !def ? `未登记生成组件 ${comp}` : !isGeneratedActive(def) ? (def.reason || `生成组件 ${comp} 已降级`) : null;
    if (reason) {
      const snippet = [...String(item.text || '').replace(/\s+/g, ' ')].slice(0, 40).join('').trim() || '…';
      return {
        scene: 'text.quote',
        props: {},
        visual: {
          ...v,
          component: 'text.quote',
          layout: v.layout || {preset: 'center'},
          motion: v.motion || {in: 'fade-up'},
          props: {text: snippet, _degradedFrom: comp, _degradeReason: reason},
        },
        degraded: {from: comp, reason},
      };
    }
    const merged = {...(def.defaults || {}), ...(v.props || {})};
    return {scene: comp, props: {}, visual: {...v, props: merged}};
  }
  const p = structuredClone(v.props || {});
  const decls = (item.assets || []).map((a) => (typeof a === 'string' ? {id: a} : a)).filter((a) => a && a.id);
  const assetSrc = (decl) => {
    if (!decl) return null;
    const m = man[`v3_${decl.id}`];
    if (m) {
      if (m.fallback === 'none' || !m.out) return null;
      if (exists(path.join(root, 'public', m.out))) return m.out;
      return null;
    }
    const direct = decl.path || decl.file;
    if (direct) {
      const rel = String(direct).replace(/^public\//, '');
      if (exists(path.join(root, 'public', rel))) return rel;
    }
    return null;
  };
  const MEDIA = ['media.image', 'media.screenshot', 'media.fullshot', 'media.video', 'media.broll', 'media.split'];
  if (MEDIA.includes(comp)) {
    const isBroll = comp === 'media.broll';
    const wantVideo = comp === 'media.video' || isBroll || (comp === 'media.split' && p.kind !== 'image');
    const isVideoDecl = (d) => d.kind === 'video' || d.kind === 'ai_video' || String(d.role || '').startsWith('video');
    const pickDecl = (want, id) => {
      let decl = id ? decls.find((d) => String(d.id) === String(id)) : null;
      if (!decl) decl = decls.find((d) => (want ? isVideoDecl(d) : d.kind !== 'video' && d.kind !== 'ai_video'));
      if (!decl) decl = decls[0];
      return decl;
    };
    const directOk = (s) => typeof s === 'string' && (/^(https?:|data:|\/)/.test(s) || exists(path.join(root, 'public', s)));
    const degrade = (reason) => {
      // 素材缺失/未解析 → 降级为原文引用卡（不阻塞渲染）
      const snippet = [...String(item.text || '').replace(/\s+/g, ' ')].slice(0, 40).join('').trim() || '…';
      const cite = p.caption ? [...String(p.caption)].slice(0, 40).join('') : undefined;
      return {
        scene: 'text.quote',
        props: {},
        visual: {
          ...v,
          component: 'text.quote',
          layout: v.layout || 'center',
          motion: v.motion || {in: 'fade-up'},
          props: {text: snippet, ...(cite ? {cite} : {}), _degradedFrom: comp, _degradeReason: reason},
        },
        degraded: {from: comp, reason},
      };
    };
    // media.broll 多镜头：每个 shot 按 asset 声明解析素材路径
    const hasShots = isBroll && Array.isArray(p.shots) && p.shots.length > 0;
    if (hasShots) {
      for (const s of p.shots) {
        if (!s || typeof s !== 'object' || directOk(s.src)) continue;
        const decl = pickDecl(true, s.asset);
        const src = assetSrc(decl);
        if (src) s.src = src;
        else return degrade(s.asset ? `镜头素材 ${s.asset} 不可用` : '镜头未声明素材');
      }
    }
    const given = p.src || p.img;
    if (!hasShots) {
      if (!directOk(given)) {
        const decl = pickDecl(wantVideo, p.asset);
        const src = assetSrc(decl);
        if (src) p.src = src;
        else return degrade(decl ? `素材 ${decl.id} 不可用` : '未声明素材');
      } else if (p.img && !p.src) {
        p.src = p.img;
      }
    }
  }
  // 真实网页镜头：用拍摄阶段采集到的真实元素坐标补全标注框与运镜关键帧
  if (comp === 'media.screenshot' || comp === 'media.fullshot') {
    const decl = (p.asset && decls.find((d) => String(d.id) === String(p.asset))) || decls.find((d) => d.kind === 'screenshot') || decls[0];
    const meta = decl ? man[`v3_${decl.id}`] : null;
    if (comp === 'media.fullshot' && decl) {
      if (!p.iw && decl.w) p.iw = Number(decl.w);
      if (!p.ih && decl.h) p.ih = Number(decl.h);
    }
    if (decl && meta) {
      if (Array.isArray(decl.annotate) && decl.annotate.length && Array.isArray(meta.autoAnnotations) && meta.autoAnnotations.length) {
        p.annotations = structuredClone(meta.autoAnnotations);
      }
      const els = meta.elements && typeof meta.elements === 'object' ? meta.elements : {};
      const camDecl = Array.isArray(decl.camera) ? decl.camera : null;
      if (camDecl && camDecl.length) {
        p.camera = camDecl
          .filter((k) => k && typeof k === 'object')
          .map((k) => {
            const sel = k.sel || k.selector;
            const r = sel && els[sel];
            const rawX = r && Number.isFinite(Number(r.x)) && Number.isFinite(Number(r.w)) ? Number(r.x) + Number(r.w) / 2 : Number(k.x);
            const rawY = r && Number.isFinite(Number(r.y)) && Number.isFinite(Number(r.h)) ? Number(r.y) + Number(r.h) / 2 : Number(k.y);
            return {
              at: Math.max(0, Number(k.at) || 0),
              x: Math.max(0, Math.min(1, Number.isFinite(rawX) ? rawX : 0.5)),
              y: Math.max(0, Math.min(1, Number.isFinite(rawY) ? rawY : 0.5)),
              zoom: Math.max(1, Math.min(4, Number(k.zoom) || 1.04)),
            };
          })
          .sort((a, b) => a.at - b.at);
      }
    }
  }
  return {scene: comp, props: {}, visual: {...v, props: p}};
}

export function runBuild(root, spec, flags = {}) {
  const T = spec.timing;
  const FPS = T.fps || 30;
  const LEAD = T.lead ?? 0.3;
  const GAP = T.gap ?? 0.12;
  const TAIL = T.tail ?? 1.2;
  const MAXU = T.maxUnits ?? 11;
  const MAXCHARS = spec.captions?.maxChars ?? 13;
  const MAXLINES = spec.captions?.maxLines ?? 3;
  const TRF = flags.noTransitions ? 0 : T.trFrames ?? 8;
  const searchKw = spec.meta?.search?.keyword;
  const searchHl = Array.isArray(spec.meta?.search?.highlights) ? spec.meta.search.highlights : spec.meta?.search?.highlights ? [spec.meta.search.highlights] : [];
  const emphasis = [...new Set([...(spec.captions?.emphasis || []), ...(searchKw ? [searchKw] : []), ...searchHl].filter(Boolean))];
  const voStats = spec.beats.map((_, i) => {
    const n = i + 1;
    return ['mp3', 'words.json', 'spoken.txt'].map((ext) => {
      const f = path.join(root, `audio/vo/vo${n}.${ext}`);
      if (!exists(f)) return [ext, null];
      const st = fs.statSync(f);
      return [ext, st.size, Math.round(st.mtimeMs)];
    });
  });
  // 生成组件：先同步清单/注册表（无清单的老工程零影响）
  let genMan = null;
  try {
    const gs = syncGenerated(root);
    genMan = gs.manifest || readGeneratedManifest(root);
  } catch (e) {
    warn(`生成组件同步异常: ${e.message}`);
    genMan = readGeneratedManifest(root);
  }
  const stageFp = hashInputs({spec: {meta: spec.meta, timing: spec.timing, captions: spec.captions, audio: spec.audio, assets: spec.assets, beats: spec.beats}, noTransitions: !!flags.noTransitions, vo: voStats, ...(genMan ? {generated: genMan.components} : {})});
  // 文档流：docStage 截图必须存在于 public/ 下（路径相对 public/）
  const docShots = spec.meta?.docreel?.shots || [];
  docShots.forEach((s, i) => {
    if (s?.type !== 'docStage') return;
    const img = s.props?.img;
    if (!img) return;
    if (!exists(path.join(root, 'public', img))) {
      throw new Error(`meta.docreel.shots[${i}](docStage) 缺少截图 public/${img} —— 把原图放到 public/${path.dirname(img)}/ 再 build`);
    }
  });
  const dataFile = path.join(root, 'src', 'data.generated.json');
  if (!flags.force && isStageFresh(root, 'build', stageFp, [dataFile])) {
    log(`build 已是最新（src/data.generated.json），跳过`);
    let prevData = readJson(dataFile, null);
    if (genMan) {
      try {
        const pr = probeGenerated(root, spec, {data: prevData});
        if (pr.data) prevData = pr.data;
      } catch (e) {
        warn(`生成组件探针异常: ${e.message}`);
      }
    }
    return {data: prevData, skipped: true};
  }
  beginStage(root, 'build', stageFp);

  let cursor = LEAD;
  const beats = [];
  const captions = [];
  const isV3 = spec.specVersion === 3 || (spec.beats || []).some((b) => b && b.visual);

  spec.beats.forEach((item, i) => {
    const n = i + 1;
    const mp3 = path.join(root, `audio/vo/vo${n}.mp3`);
    const wordsFile = path.join(root, `audio/vo/vo${n}.words.json`);
    if (!exists(mp3) || !exists(wordsFile)) throw new Error(`缺少 ${path.relative(root, mp3)} 或其 words.json —— 先跑 fc voice`);
    const words = readJson(wordsFile);
    const d = ffprobeDur(mp3);
    const start = +cursor.toFixed(3);
    const voStart = start;
    const voEnd = +(start + d).toFixed(3);
    const hold = Number(item.duration) > 0 ? Number(item.duration) : 0;
    const end = +(Math.max(voEnd, start + hold) + GAP).toFixed(3);
    const transition = i === 0 ? 'none' : TRF > 0 ? item.transition || DEFAULT_TRANSITIONS[(i - 1) % DEFAULT_TRANSITIONS.length] : 'none';
    const resolved = isV3 && item.visual ? resolveVisualProps(root, spec, item, null, genMan ? {generated: genMan.components} : {}) : resolveProps(root, spec, item.scene, item.props, item);
    const beatOut = {
      id: item.id,
      n,
      start,
      voStart,
      voEnd,
      end,
      text: item.text,
      dur: d,
      scene: resolved.scene,
      props: resolved.props || {},
      transition,
      trFrames: transition === 'none' ? 0 : TRF,
    };
    if (resolved.visual) {
      beatOut.visual = resolved.visual;
      if (resolved.degraded) beatOut.degraded = resolved.degraded;
      for (const k of ['source', 'assets', 'duration', 'version', 'locked']) if (item[k] !== undefined) beatOut[k] = item[k];
    }
    beats.push(beatOut);

    const spokenPath = path.join(root, `audio/vo/vo${n}.spoken.txt`);
    const spoken = exists(spokenPath) ? fs.readFileSync(spokenPath, 'utf8').trim() : item.text;
    let cells = align(spoken, words);
    if (spoken !== item.text && cells.some((c) => c.missing)) cells = align(item.text, words);
    if (cells.length !== [...item.text].filter((ch, k, a) => !isPunct(ch, a[k - 1] || '', a[k + 1] || '')).length) {
      throw new Error(`vo${n}: 配音文本与字幕文本字数不一致，无法逐字对齐`);
    }
    // 所有按 kw 触发切镜/入场的场景，都保护关键词单独成字幕（避免两个 kw 落同一条字幕）
    const pr = item.props || {};
    const protect = [];
    if (['PointsImage', 'Checklist', 'Recap'].includes(item.scene)) (pr.items || []).forEach((it) => it?.kw && protect.push(it.kw));
    if (item.scene === 'Compare') [pr.left, pr.right].forEach((s) => s?.kw && protect.push(s.kw));
    if (item.scene === 'StatNumber' && pr.kw) protect.push(pr.kw);
    if (item.scene === 'Chapter' && pr.kw) protect.push(pr.kw);
    const cues = splitCues(item.text, cells, MAXU, {protect});
    cues.forEach((c, k) => {
      const next = k + 1 < cues.length ? cues[k + 1].start : d + 0.25;
      const tch = [...c.text];
      const chars = [];
      let kk = c.from;
      for (let j = 0; j < tch.length; j++) {
        const ch = tch[j];
        if (isPunct(ch, tch[j - 1] || '', tch[j + 1] || '')) {
          if (ch !== ' ') chars.push({c: ch});
        } else {
          const cell = cells[kk++];
          if (cell) chars.push({c: ch, s: +(voStart + cell.start).toFixed(3), e: +(voStart + cell.end).toFixed(3)});
        }
      }
      const marked = markEmphasis(chars, emphasis);
      const breaks = wrapBreaks(marked, MAXCHARS, MAXLINES);
      captions.push({
        beat: item.id,
        text: c.text,
        start: +(voStart + c.start).toFixed(3),
        end: +(voStart + Math.max(next, c.start + 0.35)).toFixed(3),
        chars: marked,
        ...(breaks.length ? {breakAt: breaks} : {}),
      });
    });
    cursor = end;
  });

  // ---- SFX 计划 ----
  const sfx = [];
  const A = spec.audio || {};
  beats.forEach((b, i) => {
    const item = spec.beats[i];
    for (const s of item.sfx || []) {
      let at = s.at ?? 0;
      if (s.kw) {
        const cap = captions.find((c) => c.beat === b.id && c.text.includes(s.kw));
        if (!cap) throw new Error(`beat ${b.id} sfx 关键词 "${s.kw}" 未在字幕中出现`);
        at = cap.start - b.voStart + (s.offset ?? 0);
      }
      const src = resolveSfxName(s.src);
      if (src) sfx.push({at: +(b.voStart + at).toFixed(3), src, vol: s.vol ?? 0.8});
    }
    if (i > 0 && b.transition !== 'none' && A.sfxAuto !== false && A.transitionSfx) {
      sfx.push({at: +(b.start - 0.04).toFixed(3), src: resolveSfxName(A.transitionSfx), vol: A.transitionVol ?? 0.5});
    }
  });
  sfx.sort((a, b) => a.at - b.at);

  // ---- BGM 包络 ----
  let bgm = null;
  if (A.bgm && A.bgm.file !== false && A.bgm.file !== '') {
    bgm = {
      file: A.bgm.file || 'audio/bgm.m4a',
      speak: A.bgm.speak ?? 0.14,
      idle: A.bgm.idle ?? 0.26,
      fadeIn: A.bgm.fadeIn ?? 1.0,
      fadeOut: A.bgm.fadeOut ?? 2.2,
      vo: beats.map((b) => [+(b.voStart - 0.05).toFixed(3), +(b.voEnd + 0.05).toFixed(3)]),
    };
  }

  const total = +(cursor + TAIL).toFixed(3);
  const data = {
    artifactVersion: ARTIFACT_VERSION,
    ...(isV3 ? {specVersion: 3, v3: true} : {}),
    fps: FPS,
    width: T.width ?? 1080,
    height: T.height ?? 1920,
    totalSec: total,
    totalFrames: Math.round(total * FPS),
    meta: spec.meta,
    timing: T,
    beats,
    captions,
    sfx,
    bgm: bgm || {},
  };
  assertArtifact(data);
  const prev = readJson(dataFile, null);
  if (JSON.stringify(prev) !== JSON.stringify(data)) atomicWriteJson(dataFile, data);
  let outData = data;
  if (genMan) {
    try {
      const pr = probeGenerated(root, spec, {data});
      if (pr.data) outData = pr.data;
    } catch (e) {
      warn(`生成组件探针异常: ${e.message}`);
    }
  }
  completeStage(root, 'build', stageFp, [dataFile], {beats: beats.length, captions: captions.length, totalSec: total});
  log(`timeline: total ${total}s / ${outData.totalFrames} frames; beats ${beats.length}; captions ${captions.length}; sfx ${sfx.length}`);
  for (const b of outData.beats) {
    const sc = b.degraded ? `${b.scene}(降级${b.degraded.from})` : b.scene;
    console.log(`  ${String(b.id).padEnd(8)} ${b.start.toFixed(2)} → ${b.end.toFixed(2)}  ${String(sc).padEnd(11)} ${b.transition.padEnd(9)} vo ${b.dur.toFixed(2)}s`);
  }
  return outData;
}
