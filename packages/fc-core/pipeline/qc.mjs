// FC Pipeline v2 — 自动质检门禁（2026-12-27 精简）：只保留 ① 合规文案 + ② 成片技检（分辨率/帧率/音轨/响度/静音/时长）+ 抽帧拼图
// 其余检查函数（assetsCheck / seoCheck / timelineCheck / disclosureCheck / diversityCheck）保留源码，不再作为默认门禁。
import fs from 'node:fs';
import path from 'node:path';
import {spawnSync} from 'node:child_process';
import {KIT_PIPELINE, ensureDir, exists, ffprobeDur, log, readJson, warn, writeJson} from './common.mjs';
import {imgRef} from './assets.mjs';
import {AI_MEDIA_ALLOWED_ROLES, resolveQualityProfile} from '../../fc-spec/src/index.mjs';
import {fingerprint, registerFingerprint} from './diversity.mjs';
import {coverDuration} from './render.mjs';
import {hashInputs, sha256File, atomicWriteJson, isStageFresh, beginStage, completeStage, failStage} from './state.mjs';
import {extractJson} from '../src/article.mjs';
import {spokenChars} from '../src/scriptwriter.mjs';

const RULES = [
  {level: 'block', cat: '绝对化用语', re: /最(好|佳|优|强|大|便宜|低价|先进|有效|安全|权威)|全网第一|销量第一|排名第一|第一品牌|NO\.?1|顶级|极品|国家级|世界级|唯一|绝对|永久|万能|包治|根治|100%|百分百/gi},
  {level: 'block', cat: '收益诱导', re: /稳赚|躺赚|零风险|保本|必涨|一夜暴富|日入过万|月入过万|包过/gi},
  {level: 'block', cat: '站外导流', re: /https?:\/\/|www\.|[A-Za-z0-9-]+\.(com|cn|net|org|top|xyz)\b|加微信|微信号|QQ号|二维码|点击链接|免费领|私信领/gi},
  {level: 'warn', cat: '边缘词', re: /最低|最快|最强|最大|首选|独家|第一(?![步次件个天眼反应感觉时间印象章节句晚年批款层遍期轮名位])/g},
  {level: 'warn', cat: '医疗功效', re: /治疗|治愈|药到病除|降血压|抗癌|抗衰/gi},
  {level: 'warn', cat: '其他平台', re: /淘宝|拼多多|快手|小红书|视频号/gi},
];

function collectStrings(spec) {
  const out = [];
  const add = (label, s) => {
    if (typeof s === 'string' && s.trim()) out.push({label, s});
  };
  add('meta.title', spec.meta?.title);
  for (const line of spec.meta?.cover?.lines || []) add('cover', line.text);
  add('cover.footer', spec.meta?.cover?.footerA);
  add('cover.footer', spec.meta?.cover?.footerB);
  for (const b of spec.beats) {
    add(`${b.id}.text`, b.text);
    const walk = (v, key) => {
      if (typeof v === 'string') add(`${b.id}.${key}`, v);
      else if (Array.isArray(v)) v.forEach((x) => walk(x, key));
      else if (v && typeof v === 'object') for (const [k, x] of Object.entries(v)) walk(x, `${key}.${k}`);
    };
    walk(b.props, 'props');
    if (b.visual) walk(b.visual.props, 'props');
  }
  return out;
}

/** 发布文案（scripts/publish.json）也要过合规：发布标题/正文/话题/置顶评论 */
export function publishStrings(publish) {
  const out = [];
  const add = (label, s) => {
    if (typeof s === 'string' && s.trim()) out.push({label, s});
  };
  if (!publish || typeof publish !== 'object') return out;
  const list = Array.isArray(publish) ? publish : [publish];
  for (const p of list) {
    if (!p || typeof p !== 'object') continue;
    for (const t of Array.isArray(p.titles) ? p.titles : []) add('publish.title', t);
    add('publish.description', p.description);
    for (const h of Array.isArray(p.hashtags) ? p.hashtags : []) add('publish.hashtags', h);
    add('publish.pinnedComment', p.pinnedComment);
  }
  return out;
}

function compliance(spec, add, extra = []) {
  const allow = spec.qc?.allow || [];
  const allowRe = allow.map((a) => (a.startsWith('/') ? new RegExp(a.slice(1, -1)) : new RegExp(a.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'))));
  const strings = [...collectStrings(spec), ...extra];
  const hits = [];
  for (const {label, s} of strings) {
    for (const r of RULES) {
      r.re.lastIndex = 0;
      let m;
      while ((m = r.re.exec(s))) {
        const kw = m[0];
        if (allowRe.some((re) => re.test(kw) || re.test(s))) continue;
        const ctx = s.slice(Math.max(0, m.index - 8), m.index + kw.length + 10);
        hits.push({level: r.level, cat: r.cat, kw, label, ctx});
        if (m.index === r.re.lastIndex) r.re.lastIndex++;
      }
    }
  }
  const blocks = hits.filter((h) => h.level === 'block');
  const warns = hits.filter((h) => h.level === 'warn');
  if (blocks.length) add('block', `合规文案命中 ${blocks.length} 处：` + blocks.map((h) => `[${h.cat}]「${h.kw}」@${h.label} …${h.ctx}…`).join('； '));
  if (warns.length) add('warn', `边缘词 ${warns.length} 处（人工确认）：` + warns.map((h) => `「${h.kw}」@${h.label}`).join('、'));
  add('info', `合规扫描 ${strings.length} 段文案：阻断 ${blocks.length} / 提醒 ${warns.length}`);
}

function assetsCheck(root, spec, add) {
  const groups = [];
  const man = readJson(path.join(root, 'public', 'img', 'manifest.json'), {});
  let missing = 0;
  let degraded = 0;
  let semanticOk = 0;
  const v3Decl = new Map();
  const v3Used = new Set();
  for (const b of spec.beats) {
    if (b.visual) {
      // v3：收集 media.* beat 的素材声明，对照 manifest 检查存在性/降级
      if (String(b.visual.component || '').startsWith('media.')) {
        for (const a of b.assets || []) {
          if (!a || typeof a !== 'object' || !a.id) continue;
          const k = `v3_${a.id}`;
          v3Decl.set(k, a);
          v3Used.add(k);
          const m = man[k];
          if (!m) {
            missing++;
            add('block', `素材 ${k} 未在 manifest 中解析（beat ${b.id}）`);
          } else if (m.fallback === 'none') {
            degraded++;
          } else if (m.out) {
            groups.push({beat: b.id, [m.type === 'video' || b.visual.component === 'media.video' ? 'video' : 'img']: m.out});
          }
        }
      }
      continue;
    }
    if (b.scene === 'PointsImage') (b.props?.items || []).forEach((it) => it.img && groups.push({beat: b.id, img: it.img}));
    if (b.scene === 'HookText' && b.props?.image) groups.push({beat: b.id, img: b.props.image});
    if (b.scene === 'Compare') [b.props?.left, b.props?.right].forEach((s) => s?.img && groups.push({beat: b.id, img: s.img}));
    if (b.scene === 'Broll' && b.props?.video && !b.props?.auto) groups.push({beat: b.id, video: b.props.video});
  }
  for (const g of groups) {
    if (g.img) {
      const key = typeof g.img === 'string' ? g.img : null;
      if (key && man[key]?.fallback === 'none') {
        degraded++;
        continue;
      }
      g.img = imgRef(spec, g.img, man);
      if (!g.img) {
        degraded++;
        continue;
      }
    }
    const f = path.join(root, 'public', g.img || g.video);
    if (!exists(f) || fs.statSync(f).size < 8000) {
      missing++;
      add('block', `素材缺失/过小: ${g.img || g.video} (beat ${g.beat})`);
    }
  }
  for (const [key, m] of Object.entries(man)) {
    if (m.fallback === 'none') {
      if (m.reason === 'semantic-mismatch' || (m.bestScore !== undefined && !m.reason)) {
        add('info', `素材 ${key} 语义未匹配（最高分 ${m.bestScore ?? '-'} < 阈值 ${m.threshold ?? '-'}）→ 不配图，走代码图形降级`);
      } else {
        add('info', `素材 ${key} 不可用（${m.reason || 'fallback'}${m.error ? `: ${String(m.error).slice(0, 60)}` : ''}）→ 走组件降级`);
      }
      continue;
    }
    if (m.intentScore !== undefined) semanticOk++;
    const isV3 = key.startsWith('v3_');
    if (isV3) {
      // v3 素材追溯强制：来源 + 许可缺一不可（缺失 = block）；AI 媒体另查 provider/prompt/role
      if (!m.source) add('block', `素材 ${key} 缺少来源追溯（manifest.source）`);
      if (!m.license) add('block', `素材 ${key} 缺少许可标注（manifest.license）`);
      if (m.source === 'ai_image' || m.source === 'ai_video') {
        if (!m.provider) add('block', `AI 素材 ${key} 缺少 provider 记录`);
        if (!m.prompt) add('block', `AI 素材 ${key} 缺少 prompt 记录`);
        if (m.source === 'ai_image') {
          const role = v3Decl.get(key)?.role || '';
          if (!AI_MEDIA_ALLOWED_ROLES.includes(role)) {
            add('block', `AI 素材 ${key} 用途不合规: role=${role || '未声明'}（只允许 ${AI_MEDIA_ALLOWED_ROLES.join('/')}）`);
          }
        }
      }
    }
    const cells = m.type === 'collage' ? m.cells : [m];
    cells.forEach((c, i) => {
      if (c.source === 'commons' && !/^(cc0|public domain|pd|cc-zero|pd-self|pd-user)/i.test(c.license || '')) add('block', `素材 ${key} 许可不合规: ${c.license}`);
      if (c.source === 'pexels' && !/pexels/i.test(c.license || '')) add('block', `素材 ${key} 许可标注异常: ${c.license}`);
      if (c.source === 'coverr' && !/coverr/i.test(c.license || '')) add('block', `素材 ${key} 许可标注异常: ${c.license}`);
      if (c.source === 'mixkit' && !/mixkit/i.test(c.license || '')) add('block', `素材 ${key} 许可标注异常: ${c.license}`);
      if (!c.license && !isV3) add('warn', `素材 ${key}${m.type === 'collage' ? `#${i + 1}` : ''} 无许可标注`);
    });
  }
  const vm = readJson(path.join(root, 'public', 'video_manifest.json'), null);
  if (vm) {
    const list = Array.isArray(vm) ? vm : Array.isArray(vm.videos) ? vm.videos : Object.values(vm);
    list.forEach((v) => {
      if (v && typeof v === 'object' && !v.license) add('warn', `视频素材 ${v.file || v.src || ''} 无许可标注`);
    });
  }
  add('info', `素材引用 ${groups.length} 处，缺失 ${missing} 处，语义未匹配降级 ${degraded} 处（语义命中 ${semanticOk} 张）`);
}

/** SEO / 收藏长尾检查（P1-7）：新字段（structure/search/save/series）存在时严格校验，旧 spec 只提醒 */
export function seoCheck(spec, add) {
  const meta = spec.meta || {};
  let profile;
  try {
    profile = resolveQualityProfile(spec);
  } catch (e) {
    add('block', e.message);
    return;
  }
  if (profile.id !== 'seo') {
    // 非 seo 档：SEO 规则不阻断，只记录档位
    add('info', `质量档位 ${profile.id}：跳过 SEO/收藏硬规则`);
    return;
  }
  const hasNew = meta.search !== undefined || meta.save !== undefined || meta.series !== undefined || meta.structure !== undefined;
  if (!hasNew) {
    add('warn', '旧 spec 未声明 meta.search/save/series：建议用 fc brief 生成（含搜索词、系列字段）');
    return;
  }
  // 成片只讲原文：不检查/不要求收藏终卡
  const kw = meta.search?.keyword;
  if (!kw || !String(kw).trim()) {
    if (profile.keyword.required) add('block', '缺少目标搜索词 meta.search.keyword（长尾/搜索流量入口）');
    else add('info', '未设置目标搜索词（当前档位不强制）');
    return;
  }
  const titleText = [meta.title, meta.search?.title].filter(Boolean).join(' ');
  if (profile.keyword.inTitle && !titleText.includes(kw)) add('block', `标题未包含目标搜索词「${kw}」（当前: ${titleText || '空'}）`);
  const coverLines = (meta.cover?.lines || []).map((l) => (typeof l === 'string' ? l : l?.text || '')).join(' ');
  const first = spec.beats[0];
  const fp = first?.visual ? first.visual.props || {} : first?.props || {};
  const firstText = [first?.text, fp.title, fp.sub, ...(fp.lines || []).map((l) => (typeof l === 'string' ? l : l?.text || ''))].filter(Boolean).join(' ');
  const hookText = `${coverLines} ${firstText}`;
  if (profile.keyword.inFirstBeat && !hookText.includes(kw)) add('block', `封面/首屏钩子未包含目标搜索词「${kw}」（当前首屏: ${firstText.slice(0, 60) || '空'}）`);
  const em = (spec.captions?.emphasis || []).map(String);
  if (profile.keyword.inEmphasis && !em.some((w) => w.includes(kw) || kw.includes(w))) add('block', `字幕关键词高亮未对齐搜索词「${kw}」（spec.captions.emphasis 缺该词）`);
  if (profile.save.required && !meta.save?.reason) add('block', '缺少收藏理由 meta.save.reason（用户为什么要把这条存下来）');
  if (meta.series) {
    if (!meta.series.next) add('warn', '系列片建议填写 meta.series.next（片尾下集预告）');
    if (!meta.series.name) add('warn', '系列片建议填写 meta.series.name（系列名）');
  }
  add('info', `SEO 检查：搜索词「${kw}」· 结构 ${meta.structure || '-'}${meta.series?.episode ? ` · 系列 ${meta.series.episode}` : ''}`);
}

function timelineCheck(spec, data, add) {
  if (!data) return;
  // 图片场景的 kw 必须能在本 beat 字幕里命中（否则排期会退回均分）
  for (const b of data.beats) {
    // 所有按 kw 触发切镜/入场的场景：kw 必须依次落在字幕里，且不能和上一项共用同一条字幕
    const pp = b.props || {};
    let kws = [];
    if (['PointsImage', 'Checklist', 'Recap'].includes(b.scene)) kws = (pp.items || []).map((it) => it?.kw).filter(Boolean);
    else if (b.scene === 'Compare') kws = [pp.left?.kw, pp.right?.kw].filter(Boolean);
    else if (b.scene === 'StatNumber' && pp.kw) kws = [pp.kw];
    if (kws.length) {
      let lastStart = -Infinity;
      const sq = (s) => String(s ?? '').replace(/\s+/g, '');
      kws.forEach((kw, i) => {
        const k = sq(kw);
        const cap = data.captions.find((c) => c.beat === b.id && c.start > lastStart + 0.05 && sq(c.text).includes(k));
        if (!cap) {
          const any = data.captions.some((c) => c.beat === b.id && sq(c.text).includes(k));
          add('block', any ? `beat ${b.id} 第${i + 1}个 kw「${kw}」和上一项落在同一条字幕（切镜会错位）` : `beat ${b.id} 第${i + 1}个 kw「${kw}」未在字幕出现（画面不会按词切换）`);
        } else lastStart = cap.start;
      });
    }
    if (!data.beats.some((x) => x.id === b.id)) add('block', `beat ${b.id} 未进入时间轴`);
  }
  const maxChars = spec.captions?.maxChars ?? 13;
  let wide = 0;
  for (const c of data.captions) {
    const vis = (ch) => (/\s/.test(ch) ? 0 : /[\s，。、；：！？,.;:!?—…（）()《》“”"']/.test(ch) ? 0.45 : /[一-鿿　-〿＀-￯]/.test(ch) ? 1 : 0.6);
    const br = c.breakAt || [];
    const parts = [];
    let s = 0;
    br.forEach((k) => {
      parts.push(c.chars.slice(s, k).reduce((a, x) => a + vis(x.c), 0));
      s = k;
    });
    parts.push(c.chars.slice(s).reduce((a, x) => a + vis(x.c), 0));
    const w = Math.max(...parts);
    if (w > maxChars * 1.18) {
      wide++;
      if (wide <= 6) add('warn', `字幕偏宽 (${w.toFixed(1)} > ${maxChars} 字): 「${c.text}」`);
    }
    if (c.end <= c.start) add('block', `字幕时间区间非法: 「${c.text}」 ${c.start}-${c.end}`);
  }
  // 字幕不重叠
  for (let i = 1; i < data.captions.length; i++) {
    if (data.captions[i].start < data.captions[i - 1].start - 1e-6) add('block', `字幕顺序错乱 @${data.captions[i].start}`);
  }
  add('info', `时间轴 ${data.totalSec}s / ${data.totalFrames}f · beats ${data.beats.length} · captions ${data.captions.length}（偏宽 ${wide}）`);
}

/** 营销信息 / AI 生成 标注检查（抖音 2026 必选标签 + AI 标识办法） */
function disclosureCheck(spec, add) {
  const m = spec.meta || {};
  const b = m.brand || {};
  const c = m.cover || {};
  const d = {marketing: false, ai: false, ...(m.disclosure || {})};
  const cues = [];
  if (b.tagline) cues.push(`品牌标语「${b.tagline}」`);
  if (b.footer) cues.push(`底部引导「${b.footer}」`);
  if (c.footerSub) cues.push(`封面引导「${c.footerSub}」`);
  if (b.name && (b.tagline || b.footer)) cues.push(`品牌名「${b.name}」`);
  else if (!cues.length && (b.name || m.tag)) cues.push(`品牌标识「${b.name || m.tag}」`);
  if (cues.length && !d.marketing) {
    add('block', `营销信息未标注：检测到 ${cues.join('、')} —— 请设 meta.disclosure.marketing=true（成片与封面常驻「含营销信息」），发布页同时勾选「含有营销信息」`);
  } else if (!cues.length && d.marketing) {
    add('warn', 'meta.disclosure.marketing=true，但未检测到品牌/引导元素；如确无营销可设 false');
  } else if (d.marketing) {
    add('info', `营销信息标注：成片左上角+封面常驻「含营销信息」（命中 ${cues.join('、')}）；发布页仍须勾选「含有营销信息」`);
  }
  const providers = [...new Set([m.ttsProvider, ...(spec.beats || []).map((x) => x.provider)].filter(Boolean))];
  if (d.ai) add('info', 'AI 标识：成片+封面常驻「AI 生成」；发布页仍须在「自主声明 → 内容由AI生成」勾选');
  else if (providers.length) add('warn', `检测到 AI 合成配音（${providers.join('/')}）：抖音发布须勾选「内容由AI生成」；可在 spec.meta.disclosure.ai=true 让画面+封面常驻「AI 生成」`);
  add('info', '抖音发布页「内容类型声明」六选一：含品牌/引导内容须选「含有营销信息」');
}

/** 同质化检查：与本工程历史台账比对（标题/封面/文案/模板+配音+素材） */
function diversityCheck(root, spec, add, allowSimilar) {
  const fp = fingerprint(spec);
  const {issues, count} = checkAgainstHistory(fp, root);
  for (const it of issues) {
    const level = it.level === 'block' && allowSimilar ? 'warn' : it.level;
    add(level, `同质化${level === 'block' ? '红线' : '提醒'}：${it.msg}（对历史 ${it.other}）`);
  }
  add('info', `同质化检查：对比历史台账 ${count} 条（工程 ${fp.slug || path.basename(root)}：theme=${fp.theme} / voice=${(fp.voices || []).join(',')} / ${fp.images.length} 张素材）`);
  return fp;
}

function parseEbur(text) {
  const i = text.lastIndexOf('Summary:');
  const sum = i >= 0 ? text.slice(i) : text;
  const m1 = /I:\s+(-?[\d.]+) LUFS/.exec(sum);
  const m2 = /Peak:\s+(-?[\d.]+) dBFS/.exec(sum);
  const m3 = /LRA:\s+(-?[\d.]+) LU/.exec(sum);
  return {I: m1 ? +m1[1] : null, TP: m2 ? +m2[1] : null, LRA: m3 ? +m3[1] : null};
}

export function parseFreezeWindows(stderr, totalDur = null) {
  const out = [];
  let open = null;
  for (const line of String(stderr || '').split(/\r?\n/)) {
    const ms = /freeze_start:\s*([\d.]+)/.exec(line);
    if (ms) {
      open = {start: +ms[1], end: null, duration: null};
      continue;
    }
    if (!open) continue;
    const md = /freeze_duration:\s*([\d.]+)/.exec(line);
    if (md) {
      open.duration = +md[1];
      continue;
    }
    const me = /freeze_end:\s*([\d.]+)/.exec(line);
    if (me) {
      open.end = +me[1];
      if (open.duration === null) open.duration = +(open.end - open.start).toFixed(2);
      out.push(open);
      open = null;
    }
  }
  if (open) {
    if (open.duration !== null && open.end === null) open.end = +(open.start + open.duration).toFixed(2);
    else if (open.duration === null && open.end === null && Number.isFinite(totalDur) && totalDur > open.start) {
      open.end = +totalDur.toFixed(2);
      open.duration = +(totalDur - open.start).toFixed(2);
    }
    out.push(open);
  }
  return out
    .filter((w) => Number.isFinite(w.start))
    .map((w) => ({
      start: +w.start.toFixed(2),
      end: w.end !== null ? +w.end.toFixed(2) : w.duration !== null ? +(w.start + w.duration).toFixed(2) : null,
      duration: w.duration !== null ? +w.duration.toFixed(2) : w.end !== null ? +(w.end - w.start).toFixed(2) : null,
    }));
}

function beatAtTime(data, t) {
  for (const b of data?.beats || []) {
    if (typeof b.start === 'number' && typeof b.end === 'number' && t >= b.start && t <= b.end) return b;
  }
  return null;
}

function decodePcm(file, af) {
  const r = spawnSync('ffmpeg', ['-hide_banner', '-loglevel', 'error', '-i', file, '-vn', '-af', af, '-ac', '1', '-ar', '16000', '-f', 'f32le', '-'], {maxBuffer: 512 * 1024 * 1024});
  if (r.status !== 0 || !r.stdout || !r.stdout.length) return null;
  const buf = r.stdout;
  const n = Math.floor(buf.length / 4);
  const out = new Float32Array(n);
  for (let i = 0; i < n; i++) out[i] = buf.readFloatLE(i * 4);
  return out;
}

function envelopeOf(pcm, hop = 160) {
  const n = Math.floor(pcm.length / hop);
  const env = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    let s = 0;
    for (let j = 0; j < hop; j++) {
      const v = pcm[i * hop + j];
      s += v * v;
    }
    env[i] = Math.sqrt(s / hop);
  }
  return env;
}

function prepSfxTemplate(env, maxLen = 150) {
  let mx = 0;
  for (const v of env) if (v > mx) mx = v;
  if (mx <= 1e-6) return {seg: env.subarray(0, 0), lead: 0};
  let a = 0;
  while (a < env.length && env[a] < mx * 0.06) a++;
  let b = env.length - 1;
  while (b > a && env[b] < mx * 0.06) b--;
  a = Math.max(0, a - 2);
  const len = Math.min(maxLen, b - a + 1);
  return {seg: env.subarray(a, a + len), lead: a};
}

function bestCorr(env, seg, center, radius = 25) {
  const m = seg.length;
  if (m < 3) return {corr: -1, lag: 0};
  let tm = 0;
  for (let i = 0; i < m; i++) tm += seg[i];
  tm /= m;
  let tn = 0;
  for (let i = 0; i < m; i++) {
    const x = seg[i] - tm;
    tn += x * x;
  }
  if (tn < 1e-12) return {corr: -1, lag: 0};
  let best = {corr: -2, lag: 0};
  for (let lag = -radius; lag <= radius; lag++) {
    const s0 = center + lag;
    if (s0 < 0 || s0 + m > env.length) continue;
    let sm = 0;
    for (let i = 0; i < m; i++) sm += env[s0 + i];
    sm /= m;
    let cov = 0;
    let sv = 0;
    for (let i = 0; i < m; i++) {
      const x = seg[i] - tm;
      const y = env[s0 + i] - sm;
      cov += x * y;
      sv += y * y;
    }
    const c = cov / Math.sqrt(tn * sv + 1e-18);
    if (c > best.corr) best = {corr: c, lag};
  }
  return best;
}

/** 音效 cue 校验：源文件存在 + 成片时间范围内 + 高频包络相关性（偏移 cover 时长） */
function audioCueCheck(file, root, spec, data, add, dur, offset) {
  const cues = Array.isArray(data?.sfx) ? data.sfx : [];
  if (!cues.length) {
    add('info', '音效 cue: 0 条（data.sfx 为空）');
    return {total: 0, hit: 0, missed: [], missing: 0};
  }
  const CORR_MIN = 0.2;
  const cache = new Map();
  let videoEnv = null;
  let hit = 0;
  const missed = [];
  let missing = 0;
  let minCorr = 1;
  for (const cue of cues) {
    const src = String(cue?.src || '');
    const at = Number(cue?.at);
    if (!src) {
      missing++;
      add('warn', '音效 cue 缺少 src');
      continue;
    }
    if (!Number.isFinite(at)) {
      missing++;
      add('warn', `音效 cue 时间非法: ${src}`);
      continue;
    }
    const sf = path.join(root, 'public', src);
    const rootPublic = path.resolve(root, 'public') + path.sep;
    if (!path.resolve(sf).startsWith(rootPublic) || !exists(sf) || fs.statSync(sf).size < 500) {
      missing++;
      add('warn', `音效文件缺失: public/${src}（cue @${at}s）`);
      continue;
    }
    const pos = offset + at;
    if (pos < 0 || (dur && pos > dur + 0.05)) {
      missing++;
      add('warn', `音效 cue 超出成片时长: ${src} @${pos.toFixed(2)}s（成片 ${dur}s）`);
      continue;
    }
    if (!videoEnv) {
      const pcm = decodePcm(file, 'highpass=f=1000');
      if (!pcm) {
        add('warn', '音效 cue 校验跳过：成片音轨解码失败');
        return {total: cues.length, hit, missed, missing, error: 'decode-failed'};
      }
      videoEnv = envelopeOf(pcm);
    }
    let tpl = cache.get(src);
    if (tpl === undefined) {
      const pcm = decodePcm(sf, 'highpass=f=1000');
      tpl = pcm ? prepSfxTemplate(envelopeOf(pcm)) : null;
      cache.set(src, tpl);
    }
    if (!tpl || !tpl.seg.length) {
      missing++;
      add('warn', `音效文件无法解码/静音: public/${src}`);
      continue;
    }
    const center = Math.round(pos * 100) + tpl.lead;
    const {corr, lag} = bestCorr(videoEnv, tpl.seg, center, 25);
    if (corr < minCorr) minCorr = corr;
    if (corr >= CORR_MIN) hit++;
    else missed.push({src, at, pos: +pos.toFixed(2), corr: +corr.toFixed(2), lagMs: lag * 10});
  }
  for (const m of missed.slice(0, 6)) {
    add('warn', `音效 cue 疑似未入片: ${m.src} @${m.pos}s（包络相似度 ${m.corr}，阈值 ${CORR_MIN}）`);
  }
  if (missed.length > 6) add('warn', `音效 cue 另有 ${missed.length - 6} 条疑似未入片（已省略）`);
  add('info', `音效 cue: ${cues.length} 条 · 命中 ${hit} · 疑似未命中 ${missed.length} · 源缺失/越界 ${missing}${hit ? `（最低相似度 ${minCorr.toFixed(2)}）` : ''}`);
  return {total: cues.length, hit, missed: missed.length, missing, corrMin: hit ? +minCorr.toFixed(2) : null};
}

function videoCheck(file, spec, add, framesOut, ctx = {}) {
  const offset = ctx.offset ?? 0;
  const data = ctx.data || null;
  const probe = spawnSync('ffprobe', ['-v', 'error', '-show_entries', 'format=duration,size,bit_rate:stream=codec_type,codec_name,width,height,r_frame_rate', '-of', 'json', file], {encoding: 'utf8'});
  let info;
  try {
    info = JSON.parse(probe.stdout);
  } catch {
    add('block', `ffprobe 解析失败: ${file}`);
    return null;
  }
  const v = info.streams.find((s) => s.codec_type === 'video');
  const a = info.streams.find((s) => s.codec_type === 'audio');
  const dur = +parseFloat(info.format.duration).toFixed(2);
  const W = spec.timing?.width ?? 1080,
    H = spec.timing?.height ?? 1920;
  if (!v) add('block', '无视频轨');
  else {
    if (v.width !== W || v.height !== H) add('block', `分辨率 ${v.width}x${v.height} ≠ 目标 ${W}x${H}`);
    const [fz, fm] = v.r_frame_rate.split('/').map(Number);
    const fps = Math.round(fz / fm);
    if (fps !== (spec.timing?.fps ?? 30)) add('block', `帧率 ${v.r_frame_rate} ≠ ${spec.timing?.fps ?? 30}`);
    if (v.codec_name !== 'h264') add('warn', `视频编码 ${v.codec_name}（建议 h264）`);
  }
  if (!a) add('block', '无音频轨');
  // 响度
  const eb = spawnSync('ffmpeg', ['-hide_banner', '-nostats', '-i', file, '-af', 'ebur128=peak=true', '-f', 'null', '-'], {encoding: 'utf8'});
  const loud = parseEbur(eb.stderr || '');
  const target = spec.audio?.targetLufs ?? -15;
  if (loud.I === null) add('warn', '测不到整体响度');
  else {
    if (Math.abs(loud.I - target) > 3) add('block', `整体响度 ${loud.I} LUFS 偏离目标 ${target} 超过 3`);
    else if (Math.abs(loud.I - target) > 1.3) add('warn', `整体响度 ${loud.I} LUFS（目标 ${target}）`);
    if (loud.TP !== null && loud.TP > -0.2) add('warn', `真峰值 ${loud.TP} dBFS 偏高`);
  }
  // 静音段
  const sd = spawnSync('ffmpeg', ['-hide_banner', '-nostats', '-i', file, '-af', 'silencedetect=noise=-45dB:d=1.6', '-f', 'null', '-'], {encoding: 'utf8'});
  const sil = [...(sd.stderr || '').matchAll(/silence_start: ([\d.]+)[\s\S]*?silence_end: ([\d.]+)/g)].map((m) => [+m[1], +m[2]]);
  if (sil.length) add('block', `检测到长静音段: ${sil.map(([s, e]) => `${s.toFixed(1)}–${e.toFixed(1)}s`).join(', ')}`);
  // 冻结帧：≥2s 提醒，≥ maxFreezeSec（默认 4s）阻断
  const fd = spawnSync('ffmpeg', ['-hide_banner', '-nostats', '-i', file, '-vf', 'freezedetect=n=0.002:d=2.0', '-an', '-f', 'null', '-'], {encoding: 'utf8'});
  const freezes = parseFreezeWindows(fd.stderr || '', dur);
  const maxFreeze = Number(spec.qc?.maxFreezeSec ?? 4);
  let maxFreezeDur = 0;
  for (const w of freezes) {
    const d = w.duration ?? 0;
    if (d > maxFreezeDur) maxFreezeDur = d;
    const beat = beatAtTime(data, offset + w.start);
    const where = beat ? `（beat ${beat.id}）` : '';
    if (d >= maxFreeze) add('block', `静止画面 ${d.toFixed(1)}s ≥ ${maxFreeze}s @${w.start.toFixed(1)}s${where}`);
    else if (d >= 2) add('warn', `疑似静止画面 ${d.toFixed(1)}s @${w.start.toFixed(1)}s${where}`);
  }
  if (freezes.length) add('info', `静止帧检测: ${freezes.length} 段 ≥2s（最长 ${maxFreezeDur.toFixed(1)}s，阻断线 ${maxFreeze}s）`);
  // 音效 cue
  const sfx = audioCueCheck(file, ctx.root || process.cwd(), spec, data, add, dur, offset);
  // 抽帧拼图（按 beat 中点采样，带画面统计）
  let frameInfo = null;
  if (framesOut) {
    ensureDir(framesOut);
    for (const f of fs.readdirSync(framesOut)) if (/^frame_\d+\.jpg$/.test(f)) fs.unlinkSync(path.join(framesOut, f));
    const beats = (data?.beats || []).filter((b) => typeof b.start === 'number' && typeof b.end === 'number' && b.end > b.start + 0.15);
    const picks = [];
    if (offset > 0.05) {
      const ct = Math.min(0.45, offset * 0.55);
      picks.push({t: ct, label: `cover@${ct.toFixed(1)}s`});
    }
    const room = Math.max(0, 16 - picks.length);
    let chosen = beats;
    if (beats.length > room) chosen = Array.from({length: room}, (_, i) => beats[Math.floor(((i + 0.5) * beats.length) / room)]);
    for (const b of chosen) {
      const mid = (b.start + b.end) / 2;
      const t = offset + mid;
      if (t > 0.08 && t < dur - 0.1) picks.push({t, label: `${b.id}@${t.toFixed(1)}s`});
    }
    if (!picks.length) {
      const n = 12;
      const start = offset + 0.4;
      const span = Math.max(1, dur - start - 0.5);
      for (let i = 0; i < n; i++) {
        const t = start + (span * (i + 0.5)) / n;
        if (t > 0.08 && t < dur - 0.08) picks.push({t, label: `${i + 1}@${t.toFixed(1)}s`});
      }
    }
    const imgs = [];
    picks.forEach((pick, i) => {
      const f = path.join(framesOut, `frame_${String(i + 1).padStart(2, '0')}.jpg`);
      const r = spawnSync('ffmpeg', ['-y', '-hide_banner', '-loglevel', 'error', '-ss', pick.t.toFixed(2), '-i', file, '-frames:v', '1', '-q:v', '3', f], {encoding: 'utf8'});
      if (r.status === 0 && exists(f)) imgs.push({path: f, label: pick.label});
    });
    if (imgs.length) {
      const sheet = path.join(framesOut, 'sheet.jpg');
      const vertical = (spec.timing?.height ?? 1920) > (spec.timing?.width ?? 1080);
      const job = {images: imgs, out: sheet, stats: true, ...(vertical ? {cols: 4, cellW: 270, cellH: 480} : {cols: 4, cellW: 380, cellH: 214})};
      const sr = spawnSync('python3', ['-I', path.join(KIT_PIPELINE, 'sheet.py')], {input: JSON.stringify(job), encoding: 'utf8', maxBuffer: 8 * 1024 * 1024});
      if (sr.status === 0) {
        let parsed = null;
        try {
          parsed = JSON.parse(String(sr.stdout || '').trim().split('\n').pop());
        } catch {}
        const stats = Array.isArray(parsed?.frames) ? parsed.frames : [];
        const blank = stats.filter((s) => s && !s.error && ((s.std ?? 99) < 4 || ((s.std ?? 99) < 8 && (s.mean ?? 255) < 16)));
        for (const s of blank.slice(0, 4)) add('warn', `抽帧疑似空白/纯色: ${s.label}（mean=${s.mean}, std=${s.std}）`);
        if (blank.length > 4) add('warn', `另有 ${blank.length - 4} 帧疑似空白/纯色（已省略）`);
        frameInfo = {
          sheet,
          frames: imgs.map((x) => ({label: x.label, file: path.basename(x.path)})),
          stats: stats.map((s) => ({label: s.label, mean: s.mean, std: s.std, dark: s.dark})),
          blank: blank.length,
        };
        add('info', `抽帧拼图: ${sheet}（${imgs.length} 帧${stats.length ? `，空白/纯色 ${blank.length} 帧` : ''}）`);
      } else {
        add('warn', `拼图生成失败: ${(sr.stderr || '').slice(-200)}`);
      }
    }
  }
  add('info', `成片 ${path.basename(file)}: ${dur}s · ${(info.format.size / 1048576).toFixed(1)}MB · ${v?.width}x${v?.height}@${v?.r_frame_rate} · 响度 ${loud.I} LUFS / TP ${loud.TP}`);
  return {dur, size: +info.format.size, loud, video: v, audio: a, silences: sil, freezes, sfx, frameInfo};
}

async function reviewContactSheet(root, spec, data, tech, add, flags) {
  const fi = tech?.frameInfo;
  if (!fi?.sheet || !exists(fi.sheet)) {
    add('warn', '拼图审片跳过：没有可用抽帧拼图（需成片 + --frames/--review）');
    return null;
  }
  const token = process.env.FC_REVIEW_API_KEY || process.env.FC_VISION_API_KEY || process.env.FC_ARTICLE_API_KEY || process.env.ANTHROPIC_AUTH_TOKEN || process.env.ANTHROPIC_API_KEY || process.env.DEEPSEEK_API_KEY || '';
  if (!token) {
    add('warn', '拼图审片跳过：未配置多模态 LLM 凭据（FC_REVIEW_API_KEY / FC_VISION_API_KEY / ANTHROPIC_API_KEY 等）');
    return null;
  }
  const base = String(process.env.FC_REVIEW_BASE_URL || process.env.FC_ARTICLE_BASE_URL || process.env.ANTHROPIC_BASE_URL || 'https://api.anthropic.com').replace(/\/+$/, '');
  const model = process.env.FC_VISION_MODEL || process.env.FC_REVIEW_MODEL || process.env.FC_ARTICLE_MODEL || process.env.ANTHROPIC_MODEL || 'claude-sonnet-5';
  const img = fs.readFileSync(fi.sheet);
  if (!img.length) {
    add('warn', '拼图审片跳过：拼图为空');
    return null;
  }
  const labels = (fi.frames || []).map((f, i) => `${i + 1}. ${f.label}`).join('\n');
  const beatLines = (data?.beats || [])
    .slice(0, 30)
    .map((b) => `- ${b.id}: ${String(b.text || '').replace(/\s+/g, ' ').slice(0, 80)}（${Number(b.start).toFixed(1)}–${Number(b.end).toFixed(1)}s，${b.scene || b.visual?.component || ''}）`)
    .join('\n');
  const prompt = [
    '你是短视频成片审片人。附图是成片按镜头抽帧拼成的 contact sheet（每格左上角标签 = 画面标识@成片时间）。',
    '请检查画面质量：文字溢出/重叠/被裁切、字幕遮挡关键内容、空白或纯色屏、截图或图片变形/标注错位、布局拥挤、元素超出安全区、构图与口播明显不符、明显的配色/对比度问题。',
    '注意：抽帧是静态截帧，可能截到动画/字幕逐字出现的中间态（字幕未显示完、元素刚入场属正常），拼图缩略图里的小字也不等于成片不可读；不要把这两类当成缺陷。只报告静态布局上稳定可见的问题，不要臆测音频；level=block 仅用于严重问题（空白屏/大面积重叠/关键内容被遮挡），其余用 warn；不确定就不要报。',
    `抽帧标签（对应拼图从左到右、从上到下）：\n${labels}`,
    beatLines ? `分镜表：\n${beatLines}` : '',
    '严格输出一个 JSON 对象：{"score":0-100,"summary":"一句话评价","issues":[{"level":"block|warn","frame":"对应标签","scene":"beat id","msg":"问题与修改建议"}]}。没有问题时 issues 为空数组。',
  ]
    .filter(Boolean)
    .join('\n\n');
  const body = {
    model,
    max_tokens: 1600,
    system: '你是严谨的短视频成片审片人。只输出一个 JSON 对象，不要 markdown 代码块或额外解释。',
    messages: [
      {
        role: 'user',
        content: [
          {type: 'image', source: {type: 'base64', media_type: 'image/jpeg', data: img.toString('base64')}},
          {type: 'text', text: prompt},
        ],
      },
    ],
    ...(String(process.env.FC_ARTICLE_THINKING || '') === '1' ? {} : {thinking: {type: 'disabled'}}),
  };
  const t0 = Date.now();
  let res;
  try {
    res = await fetch(`${base}/v1/messages`, {
      method: 'POST',
      headers: {'content-type': 'application/json', 'x-api-key': token, 'anthropic-version': '2023-06-01'},
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(180000),
    });
  } catch (e) {
    throw new Error(`请求 VLM 失败（${base}）: ${e.message}`);
  }
  const raw = await res.text();
  if (!res.ok) throw new Error(`VLM HTTP ${res.status}: ${raw.slice(0, 240)}`);
  let payload;
  try {
    payload = JSON.parse(raw);
  } catch {
    throw new Error('VLM 响应不是 JSON');
  }
  const text = (Array.isArray(payload.content) ? payload.content : [])
    .filter((b) => b && b.type === 'text' && typeof b.text === 'string')
    .map((b) => b.text)
    .join('\n')
    .trim();
  if (!text) throw new Error('VLM 无文本返回');
  let parsed;
  try {
    parsed = extractJson(text);
  } catch (e) {
    throw new Error(`审片输出解析失败: ${e.message}（${text.slice(0, 120)}）`);
  }
  const issues = (Array.isArray(parsed.issues) ? parsed.issues : [])
    .filter((x) => x && typeof x === 'object' && x.msg)
    .slice(0, 20)
    .map((x) => ({
      level: x.level === 'block' ? 'block' : 'warn',
      frame: String(x.frame ?? '').slice(0, 80),
      scene: String(x.scene ?? '').slice(0, 60),
      msg: String(x.msg).slice(0, 300),
    }));
  const scoreNum = Number(parsed.score);
  const result = {
    ok: true,
    model,
    sheet: path.relative(root, fi.sheet) || fi.sheet,
    score: Number.isFinite(scoreNum) ? Math.max(0, Math.min(100, scoreNum)) : null,
    summary: String(parsed.summary ?? '').slice(0, 500),
    issues,
    usage: payload.usage || null,
    sec: +((Date.now() - t0) / 1000).toFixed(1),
    at: new Date().toISOString(),
  };
  atomicWriteJson(path.join(root, 'out', 'qc', 'review.json'), result);
  const strictIssues = flags.reviewStrict || spec.qc?.reviewStrict;
  for (const it of issues) {
    const lvl = it.level === 'block' && strictIssues ? 'block' : 'warn';
    add(lvl, `拼图审片[${it.level}]${it.frame ? ` ${it.frame}` : ''}${it.scene ? `（${it.scene}）` : ''}: ${it.msg}`);
  }
  if (!issues.length) add('info', `拼图审片: 未发现问题（score ${result.score ?? '-'} · ${model} · ${result.sec}s）`);
  else add('info', `拼图审片: ${issues.length} 条（score ${result.score ?? '-'} · ${model} · ${result.sec}s）→ out/qc/review.json`);
  return result;
}

/** 口播节奏与画面变化检查：语速（字/秒）、画面停留（每 ≤5.5s 要换镜/切 shot）、字幕宽度（复用 timelineCheck） */
export function rhythmCheck(spec, data, add, opts = {}) {
  const beats = Array.isArray(data?.beats) ? data.beats : [];
  if (!beats.length) return null;
  const minCps = Number(opts.minCps) || 3.0;
  const maxCps = Number(opts.maxCps) || 6.5;
  const blockCps = Number(opts.blockCps) || 9.0;
  const maxHoldSec = Number(opts.maxHoldSec) || 5.5;
  const slow = [];
  const fast = [];
  const changes = [];
  for (const b of beats) {
    const chars = spokenChars(b.text);
    const vo = Math.max(0, Number(b.voEnd) || 0) - (Number(b.voStart) || 0);
    const cps = vo > 0.2 ? chars / vo : 0;
    const label = b.id || b.scene || `#${b.n ?? '?'}`;
    if (cps > 0) {
      if (cps > blockCps) add('block', `语速过快: ${label} ${cps.toFixed(1)} 字/秒（${chars} 字 / ${vo.toFixed(1)}s，上限 ${blockCps}）`);
      else if (cps > maxCps) fast.push(`${label} ${cps.toFixed(1)}`);
      if (cps < minCps) slow.push(`${label} ${cps.toFixed(1)}`);
    }
    const start = Number(b.start) || 0;
    const dur = Number(b.dur) > 0 ? Number(b.dur) : Math.max(0, (Number(b.end) || 0) - start);
    changes.push({t: start, label});
    const comp = b.visual?.component || '';
    const rawShots = Array.isArray(b.visual?.props?.shots) ? b.visual.props.shots : [];
    const shots = rawShots.filter((sh) => sh && typeof sh === 'object' && (sh.src || sh.asset));
    if (comp === 'media.broll' && shots.length > 1 && dur > 0.2) {
      // 与组件一致的权重：显式 duration，未写的按显式平均值补，再按整幕时长缩放
      const explicit = shots.map((sh) => (Number(sh.duration) > 0 ? Number(sh.duration) : 0));
      const nExp = explicit.filter((d) => d > 0).length;
      const avg = nExp ? explicit.reduce((a, d) => a + d, 0) / nExp : 1;
      const weights = explicit.map((d) => (d > 0 ? d : avg));
      const wSum = weights.reduce((a, d) => a + d, 0) || 1;
      let acc = 0;
      for (let i = 0; i < weights.length; i++) {
        if (i > 0) changes.push({t: start + (acc / wSum) * dur, label: `${label}#shot${i + 1}`});
        acc += weights[i];
      }
    }
  }
  if (slow.length) add('warn', `语速偏慢（<${minCps} 字/秒）: ${slow.slice(0, 5).join('、')}${slow.length > 5 ? ` 等 ${slow.length} 幕` : ''}`);
  if (fast.length) add('warn', `语速偏快（>${maxCps} 字/秒）: ${fast.slice(0, 5).join('、')}${fast.length > 5 ? ` 等 ${fast.length} 幕` : ''}`);
  changes.sort((a, b) => a.t - b.t);
  const points = [];
  for (const c of changes) {
    const last = points[points.length - 1];
    if (!last || c.t - last.t > 0.05) points.push(c);
  }
  const totalEnd = beats.reduce((m, b) => Math.max(m, Number(b.end) || (Number(b.start) || 0) + (Number(b.dur) || 0)), 0);
  const gaps = [];
  for (let i = 0; i < points.length; i++) {
    const from = points[i].t;
    const to = i + 1 < points.length ? points[i + 1].t : totalEnd;
    const gap = to - from;
    if (gap > maxHoldSec) gaps.push({from, gap, label: points[i].label});
  }
  if (gaps.length) {
    add('warn', `画面停留过久（>${maxHoldSec}s 无变化）: ${gaps.slice(0, 6).map((g) => `${g.label}@${g.from.toFixed(1)}s ${g.gap.toFixed(1)}s`).join('、')}${gaps.length > 6 ? ` 等 ${gaps.length} 处` : ''}；建议拆 beat 或用 media.broll shots 切镜`);
  }
  return {minCps, maxCps, maxHoldSec, slow: slow.length, fast: fast.length, holds: gaps.length};
}

export function runQc(root, spec, flags = {}) {
  const slug = spec.meta?.slug || path.basename(root);
  const candidates = [flags.final, path.join(root, 'out', `${slug}-final.mp4`), path.join(root, 'out', `${slug}-raw.mp4`)].filter(Boolean);
  const target = candidates.find((f) => exists(f));
  const reportFile = path.join(root, 'out', 'qc-report.json');
  const publishFile = path.join(root, 'scripts', 'publish.json');
  const publish = readJson(publishFile, null);
  const wantFrames = !!(flags.frames || flags.review);
  const wantReview = !!flags.review;
  const stageFp = hashInputs({
    spec,
    publish: publish || null,
    file: target ? sha256File(target) : null,
    frames: wantFrames,
    review: wantReview,
    reviewStrict: !!flags.reviewStrict,
    strict: !!flags.strict,
    allowSimilar: !!flags.allowSimilar,
  });
  if (!flags.force && flags.updateLedger !== false && isStageFresh(root, 'qc', stageFp, [reportFile])) {
    const old = readJson(reportFile, null);
    if (old && old.ok) {
      log(`qc 已是最新且通过，跳过（out/qc-report.json）`);
      return old;
    }
  }
  beginStage(root, 'qc', stageFp);
  const items = [];
  const add = (level, msg) => {
    items.push({level, msg});
    const tag = level === 'block' ? '✗' : level === 'warn' ? '!' : '•';
    console.log(`  ${tag} ${msg}`);
  };
  if (wantReview && !target) add('warn', '拼图审片需要成片文件（out/*-final.mp4 或 *-raw.mp4）');
  const report = {ok: true, file: null, items: items.slice()};
  let fp = null;
  let data = null;
  try {
    // 只保留两类门禁：① 合规文案（spec + 发布文案）；② 成片技检（见下方 videoCheck）
    compliance(spec, add, publish ? publishStrings(publish) : []);
    if (!publish) add('warn', '缺少 scripts/publish.json：发布标题/简介/话题/置顶评论未做合规扫描');
    data = readJson(path.join(root, 'src', 'data.generated.json'), null);
    fp = fingerprint(spec);
    if (target) {
      log(`成片技检: ${target}`);
      report.file = target;
      const isFinal = /-final\.mp4$/.test(target);
      const coverDur = isFinal ? coverDuration(spec) || 0 : 0;
      report.tech = videoCheck(target, spec, add, wantFrames ? path.join(root, 'out', 'qc') : null, {root, data, offset: coverDur});
      if (data && isFinal) {
        const want = data.totalSec + (coverDur > 0 ? coverDur : 0);
        if (report.tech?.dur && Math.abs(report.tech.dur - want) > 0.35) add('block', `成片时长 ${report.tech.dur}s 与预期 ${want.toFixed(2)}s 不符`);
      }
    } else {
      add('warn', '未找到成片（out/*-final.mp4 或 *-raw.mp4），跳过技检；先跑 fc render/post');
    }
    if (data) {
      rhythmCheck(spec, data, add);
      if (Array.isArray(data.captions) && data.captions.length) timelineCheck(spec, data, add);
    }
  } catch (e) {
    failStage(root, 'qc', e);
    throw e;
  }

  const finish = () => {
    const blocks = items.filter((i) => i.level === 'block');
    const warns = items.filter((i) => i.level === 'warn');
    // 指纹仍登记进全局台账（不比对、不阻断），保留历史供以后恢复同质化检查
    if (blocks.length === 0 && flags.updateLedger !== false) {
      try {
        registerFingerprint(fp, root);
      } catch (e) {
        warn(`同质化台账登记失败（不影响 QC）: ${e.message}`);
      }
    }
    report.ok = blocks.length === 0 && !(flags.strict && warns.length);
    report.items = items;
    report.at = new Date().toISOString();
    report.disclosure = spec.meta?.disclosure || {marketing: false, ai: false};
    atomicWriteJson(reportFile, report);
    if (report.ok) completeStage(root, 'qc', stageFp, [reportFile], {blocks: 0, warns: warns.length});
    else failStage(root, 'qc', new Error(`QC 未通过: 阻断 ${blocks.length} / 提醒 ${warns.length}`));
    const verdict = report.ok ? '通过' : '未通过';
    console.log(`\nQC ${verdict}: 阻断 ${blocks.length} · 提醒 ${warns.length} → out/qc-report.json`);
    if (!report.ok) process.exitCode = 1;
    return report;
  };

  if (!wantReview) return finish();
  return (async () => {
    try {
      const rv = await reviewContactSheet(root, spec, data, report.tech, add, flags);
      if (rv) report.review = {ok: true, score: rv.score, summary: rv.summary, issues: rv.issues, model: rv.model, file: 'out/qc/review.json'};
    } catch (e) {
      const msg = String(e?.message || e).slice(0, 300);
      add('warn', `拼图审片失败（不阻断）: ${msg}`);
      try {
        ensureDir(path.join(root, 'out', 'qc'));
        atomicWriteJson(path.join(root, 'out', 'qc', 'review.json'), {ok: false, error: msg, at: new Date().toISOString()});
      } catch {}
      report.review = {ok: false, error: msg, file: 'out/qc/review.json'};
    }
    return finish();
  })();
}
