// FC Pipeline v2 — 自动质检门禁：合规文案 + 资产许可 + 时间轴 + 成片技检 + 抽帧拼图
import fs from 'node:fs';
import path from 'node:path';
import {spawnSync} from 'node:child_process';
import {KIT_PIPELINE, ensureDir, exists, ffprobeDur, log, readJson, warn, writeJson} from './common.mjs';
import {imgRef} from './assets.mjs';
import {checkAgainstHistory, fingerprint, registerFingerprint, registerFingerprintChecked} from './diversity.mjs';
import {coverDuration} from './render.mjs';
import {hashInputs, sha256File, atomicWriteJson, isStageFresh, beginStage, completeStage, failStage} from './state.mjs';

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
  }
  return out;
}

function compliance(spec, add) {
  const allow = spec.qc?.allow || [];
  const allowRe = allow.map((a) => (a.startsWith('/') ? new RegExp(a.slice(1, -1)) : new RegExp(a.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'))));
  const strings = collectStrings(spec);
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
  for (const b of spec.beats) {
    if (b.scene === 'PointsImage') (b.props?.items || []).forEach((it) => it.img && groups.push({beat: b.id, img: it.img}));
    if (b.scene === 'HookText' && b.props?.image) groups.push({beat: b.id, img: b.props.image});
    if (b.scene === 'Compare') [b.props?.left, b.props?.right].forEach((s) => s?.img && groups.push({beat: b.id, img: s.img}));
    if (b.scene === 'Broll' && b.props?.video) groups.push({beat: b.id, video: b.props.video});
  }
  let missing = 0;
  for (const g of groups) {
    if (g.img) g.img = imgRef(spec, g.img);
    const f = path.join(root, 'public', g.img || g.video);
    if (!exists(f) || fs.statSync(f).size < 8000) {
      missing++;
      add('block', `素材缺失/过小: ${g.img || g.video} (beat ${g.beat})`);
    }
  }
  const man = readJson(path.join(root, 'public', 'img', 'manifest.json'), {});
  for (const [key, m] of Object.entries(man)) {
    const cells = m.type === 'collage' ? m.cells : [m];
    cells.forEach((c, i) => {
      if (c.source === 'commons' && !/^(cc0|public domain|pd|cc-zero|pd-self|pd-user)/i.test(c.license || '')) add('block', `素材 ${key} 许可不合规: ${c.license}`);
      if (!c.license) add('warn', `素材 ${key}${m.type === 'collage' ? `#${i + 1}` : ''} 无许可标注`);
    });
  }
  add('info', `素材引用 ${groups.length} 处，缺失 ${missing} 处`);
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
      kws.forEach((kw, i) => {
        const cap = data.captions.find((c) => c.beat === b.id && c.start > lastStart + 0.05 && c.text.includes(kw));
        if (!cap) {
          const any = data.captions.some((c) => c.beat === b.id && c.text.includes(kw));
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

function videoCheck(file, spec, add, framesOut) {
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
  // 冻结帧（提醒）
  const fd = spawnSync('ffmpeg', ['-hide_banner', '-nostats', '-i', file, '-vf', 'freezedetect=n=0.002:d=2.0', '-an', '-f', 'null', '-'], {encoding: 'utf8'});
  const frz = [...(fd.stderr || '').matchAll(/freeze_start: ([\d.]+)/g)].map((m) => +m[1]);
  if (frz.length) add('warn', `疑似静止画面 ≥2s 起点: ${frz.slice(0, 6).map((x) => x.toFixed(1) + 's').join(', ')}`);
  // 抽帧拼图
  if (framesOut) {
    ensureDir(framesOut);
    for (const f of fs.readdirSync(framesOut)) if (/^frame_\d+\.jpg$/.test(f)) fs.unlinkSync(path.join(framesOut, f));
    const n = 12;
    const start = (coverDuration(spec)) + 0.4;
    const span = Math.max(1, dur - start - 0.5);
    const imgs = [];
    for (let i = 0; i < n; i++) {
      const t = start + (span * (i + 0.5)) / n;
      const f = path.join(framesOut, `frame_${String(i + 1).padStart(2, '0')}.jpg`);
      const r = spawnSync('ffmpeg', ['-y', '-hide_banner', '-loglevel', 'error', '-ss', t.toFixed(2), '-i', file, '-frames:v', '1', '-q:v', '3', f], {encoding: 'utf8'});
      if (r.status === 0 && exists(f)) imgs.push({path: f, label: `${i + 1}@${t.toFixed(1)}s`});
    }
    if (imgs.length) {
      const sheet = path.join(framesOut, 'sheet.jpg');
      const sr = spawnSync('python3', ['-I', path.join(KIT_PIPELINE, 'sheet.py')], {input: JSON.stringify({images: imgs, out: sheet, ...(spec.timing?.width > spec.timing?.height ? {cols: 4, cellW: 380, cellH: 214} : {cols: 6, cellW: 200, cellH: 356})}), encoding: 'utf8'});
      if (sr.status === 0) add('info', `抽帧拼图: ${sheet}（${imgs.length} 帧）`);
      else add('warn', `拼图生成失败: ${(sr.stderr || '').slice(-200)}`);
    }
  }
  add('info', `成片 ${path.basename(file)}: ${dur}s · ${(info.format.size / 1048576).toFixed(1)}MB · ${v?.width}x${v?.height}@${v?.r_frame_rate} · 响度 ${loud.I} LUFS / TP ${loud.TP}`);
  return {dur, size: +info.format.size, loud, video: v, audio: a, silences: sil, freezes: frz};
}

export function runQc(root, spec, flags = {}) {
  const slug = spec.meta?.slug || path.basename(root);
  const candidates = [flags.final, path.join(root, 'out', `${slug}-final.mp4`), path.join(root, 'out', `${slug}-raw.mp4`)].filter(Boolean);
  const target = candidates.find((f) => exists(f));
  const reportFile = path.join(root, 'out', 'qc-report.json');
  const stageFp = hashInputs({
    spec,
    file: target ? sha256File(target) : null,
    frames: !!flags.frames,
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
  try {
    compliance(spec, add);
    assetsCheck(root, spec, add);
    const data = readJson(path.join(root, 'src', 'data.generated.json'), null);
    timelineCheck(spec, data, add);
    disclosureCheck(spec, add);
    const fp = diversityCheck(root, spec, add, !!flags.allowSimilar);

    let report = {ok: true, file: null, items: items.slice()};
    if (target) {
      log(`成片技检: ${target}`);
      report.file = target;
      report.tech = videoCheck(target, spec, add, flags.frames ? path.join(root, 'out', 'qc') : null);
      if (data && target.endsWith('-final.mp4')) {
        const want = data.totalSec + (coverDuration(spec) > 0 ? coverDuration(spec) : 0);
        if (report.tech?.dur && Math.abs(report.tech.dur - want) > 0.35) add('block', `成片时长 ${report.tech.dur}s 与预期 ${want.toFixed(2)}s 不符`);
      }
    } else {
      add('warn', '未找到成片（out/*-final.mp4 或 *-raw.mp4），跳过技检；先跑 fc render/post');
    }
    let blocks = items.filter((i) => i.level === 'block');
    let warns = items.filter((i) => i.level === 'warn');
    if (blocks.length === 0 && flags.updateLedger !== false) {
      const res = registerFingerprintChecked(fp, root, {allowSimilar: !!flags.allowSimilar});
      if (!res.ok) {
        for (const it of res.conflicts) add('block', `同质化红线（并发登记时发现）：${it.msg}`);
        blocks = items.filter((i) => i.level === 'block');
        warns = items.filter((i) => i.level === 'warn');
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
  } catch (e) {
    failStage(root, 'qc', e);
    throw e;
  }
}
