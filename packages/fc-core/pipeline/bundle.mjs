// FC Pipeline v2 — 交付打包：工程 out/ + scripts/ → output/<id>/{video.mp4,cover.png,script.md,subtitles.srt,publish.md,qc-report.json,manifest.json}
import fs from 'node:fs';
import path from 'node:path';
import {ensureDir, exists, ffprobeDur, log, readJson, warn} from './common.mjs';
import {coverDuration} from './render.mjs';
import {kitIdentity} from './kit.mjs';
import {hashInputs, sha256File, atomicCopy, atomicWriteFile, atomicWriteJson, isStageFresh, beginStage, completeStage, failStage} from './state.mjs';
import {derivePublish, normalizePublish} from '../src/article.mjs';

const pad = (n, w = 2) => String(n).padStart(w, '0');

/** 秒 → SRT 时间戳 HH:MM:SS,mmm */
export function srtTime(sec) {
  const t = Math.max(0, Number(sec) || 0);
  const ms = Math.round(t * 1000);
  const h = Math.floor(ms / 3600000);
  const m = Math.floor((ms % 3600000) / 60000);
  const s = Math.floor((ms % 60000) / 1000);
  return `${pad(h)}:${pad(m)}:${pad(s)},${pad(ms % 1000, 3)}`;
}

/** data.captions → SRT（字幕时间相对正片，成片前面拼了 coverDuration 秒封面，需整体后移） */
export function captionsToSrt(captions, offsetSec = 0) {
  const lines = [];
  let i = 0;
  for (const c of Array.isArray(captions) ? captions : []) {
    const text = String(c?.text || '').trim();
    if (!text) continue;
    i++;
    lines.push(String(i));
    lines.push(`${srtTime(c.start + offsetSec)} --> ${srtTime(c.end + offsetSec)}`);
    lines.push(text);
    lines.push('');
  }
  return lines.join('\n');
}

const fmtSec = (n) => `${(Number(n) || 0).toFixed(2)}s`;

/** 工程 spec + 时间轴 → script.md（分镜/口播/旁白标注/素材说明） */
export function buildScriptMd(spec, data = null) {
  const meta = spec.meta || {};
  const totalSec = data?.totalSec ?? null;
  const out = [];
  out.push(`# ${meta.title || spec.title || '未命名作品'}`);
  out.push('');
  out.push('| 项 | 值 |');
  out.push('| --- | --- |');
  out.push(`| 搜索词 | ${meta.search?.keyword || '—'} |`);
  out.push(`| 结构 | ${meta.structure || 'opinion'} |`);
  out.push(`| 画布 | ${data?.width || spec.timing?.width || '?'}×${data?.height || spec.timing?.height || '?'} @ ${data?.fps || spec.timing?.fps || 30}fps |`);
  out.push(`| 正片时长 | ${totalSec != null ? fmtSec(totalSec) : '—'}（另加 ${fmtSec(coverDuration(spec))} 封面首帧） |`);
  out.push(`| 配音 | ${meta.voice || '—'} ${meta.rate || ''} |`);
  out.push(`| 主题 / 风格 | ${meta.theme || 'dark'} · ${meta.style || '—'} |`);
  out.push(`| 品牌 | ${meta.brand?.name || '—'}${meta.brand?.tagline ? ` · ${meta.brand.tagline}` : ''} |`);
  out.push('');
  out.push('## 分镜脚本');
  out.push('');
  const beats = spec.beats || [];
  beats.forEach((b, idx) => {
    const tb = data?.beats?.find((x) => x.id === b.id) || (data?.beats ? data.beats[idx] : null);
    const range = tb ? `${fmtSec(tb.voStart ?? tb.start)} – ${fmtSec(tb.end)}` : '';
    const comp = b.visual?.component || b.scene;
    out.push(`### ${idx + 1}. ${comp}${b.id ? ` · ${b.id}` : ''}${range ? ` · ${range}` : ''}`);
    out.push('');
    out.push(`> ${String(b.text || '').trim()}`);
    out.push('');
    const p = b.props || {};
    const lines = Array.isArray(p.lines) ? p.lines.map((l) => (typeof l === 'string' ? l : l?.t || l?.text || '')).filter(Boolean) : [];
    if (p.title) out.push(`- 画面标题：${p.title}`);
    if (lines.length) out.push(`- 画面文字：${lines.join(' / ')}`);
    if (p.heading) out.push(`- 小标题：${p.heading}`);
    if (Array.isArray(p.items) && p.items.length) out.push(`- 要点：${p.items.map((it) => (typeof it === 'string' ? it : it.t || it.text || '')).filter(Boolean).join('；')}`);
    if (b.visual) {
      const v = b.visual.props || {};
      const row = (label, val) => {
        if (val === undefined || val === null) return;
        const t = String(val).trim();
        if (t) out.push(`- ${label}：${t}`);
      };
      if (b.visual.layout?.preset || typeof b.visual.layout === 'string') row('版式', b.visual.layout?.preset || b.visual.layout);
      if (b.visual.motion?.in || typeof b.visual.motion === 'string') row('动效', b.visual.motion?.in || b.visual.motion);
      row('画面文字', v.text);
      row('画面标题', v.headline || v.title);
      row('副句', v.sub);
      row('眉标', v.eyebrow);
      row('高亮', v.highlight || v.hl || v.keyword);
      if (Array.isArray(v.items) && v.items.length) row('要点', v.items.map((it) => (typeof it === 'string' ? it : it.t || it.text || it.title || '')).filter(Boolean).join('；'));
      if (Array.isArray(v.steps) && v.steps.length) row('步骤', v.steps.map((x) => (typeof x === 'string' ? x : [x.title, x.text].filter(Boolean).join(' '))).filter(Boolean).join(' → '));
      if (v.left || v.right) row('对比', `${v.left?.label || v.left?.title || ''} vs ${v.right?.label || v.right?.title || ''}${v.verdict ? ` → ${v.verdict}` : ''}`);
      if (v.value !== undefined || v.label) row('数据', `${v.label || ''} ${v.value ?? ''}${v.unit || ''}`);
      if (v.reason) row('收藏理由', v.reason);
      if (v.action) row('行动', v.action);
      row('素材', v.asset);
      if (v.src && !/^https?:/.test(v.src)) row('素材文件', v.src);
      if (Array.isArray(b.assets) && b.assets.length) row('素材声明', b.assets.map((a) => (typeof a === 'string' ? a : `${a.id}(${a.kind || 'image'}${a.role ? '/' + a.role : ''}${a.path || a.file ? ':' + (a.path || a.file) : ''})`)).join('；'));
    }
    if (b.sfx) out.push(`- 音效：${JSON.stringify(b.sfx)}`);
    out.push('');
  });
  out.push('## 依据');
  out.push('');
  const evid = Array.isArray(meta.evidence) ? meta.evidence : Array.isArray(meta.save?.sources) ? meta.save.sources : [];
  for (const e of evid) {
    if (typeof e === 'string') out.push(`- ${e}`);
    else if (e && typeof e === 'object') out.push(`- ${e.text || ''}${e.source ? `（${e.source}）` : ''}`);
  }
  if (!evid.length) out.push('- 见原文');
  out.push('');
  out.push('## 封面');
  out.push('');
  for (const l of meta.cover?.lines || []) out.push(`- ${typeof l === 'string' ? l : l.text}`);
  if (meta.cover?.footerA || meta.cover?.footerB) out.push(`- 落款：${[meta.cover.footerA, meta.cover.footerB].filter(Boolean).join(' / ')}`);
  out.push('');
  if (meta.saveReason) {
    out.push(`**收藏理由：** ${meta.saveReason}`);
    out.push('');
  }
  return out.join('\n');
}

/** publish.json → 规范 publish；缺失时从 spec.meta 兜底派生 */
export function publishFromSpec(root, spec) {
  const meta = spec.meta || {};
  const briefLike = {
    title: meta.title,
    searchKeyword: meta.search?.keyword || '',
    saveReason: meta.saveReason || meta.save?.reason || '',
    structure: meta.structure || 'opinion',
  };
  const file = root ? path.join(root, 'scripts', 'publish.json') : null;
  const raw = file ? readJson(file, null) : null;
  return raw ? normalizePublish(raw, briefLike) : derivePublish(briefLike);
}

/** publish → publish.md（标题备选/正文/话题/置顶评论/发布设置与合规声明） */
export function buildPublishMd(publish, spec = {}) {
  const meta = spec.meta || {};
  const out = [];
  out.push(`# 发布文案 · ${publish.titles?.[0] || meta.title || ''}`);
  out.push('');
  out.push('## 标题');
  out.push('');
  (publish.titles || []).forEach((t, i) => out.push(`${i + 1}. ${t}`));
  out.push('');
  out.push('## 正文');
  out.push('');
  out.push(publish.description || '');
  out.push('');
  out.push('## 话题');
  out.push('');
  out.push((publish.hashtags || []).join(' '));
  out.push('');
  out.push('## 置顶评论');
  out.push('');
  out.push(publish.pinnedComment || '');
  out.push('');
  out.push('## 发布设置');
  out.push('');
  out.push('- 视频：`video.mp4`（含封面首帧）');
  out.push('- 封面：`cover.png`（已作为视频第一帧，无需另传封面图）');
  const d = meta.disclosure || {};
  const flags = [d.ai !== false ? '内容由 AI 生成' : null, d.marketing ? '含有营销信息' : null].filter(Boolean);
  if (flags.length) out.push(`- 平台声明：发布时勾选「${flags.join('」「')}」`);
  if (publish.declaration) out.push(`- 说明：${publish.declaration}`);
  out.push(`- 搜索词：${meta.search?.keyword || '—'}`);
  out.push('');
  return out.join('\n');
}

/** 交付目录解析：flags.bundleDir / flags.out / FC_BUNDLE_DIR / <cwd>/output/<project basename> */
export function resolveBundleDir(root, flags = {}) {
  const ov = flags.bundleDir ?? flags.out;
  if (ov && ov !== true) return path.resolve(String(ov));
  if (process.env.FC_BUNDLE_DIR) return path.resolve(process.env.FC_BUNDLE_DIR);
  return path.resolve(process.cwd(), 'output', path.basename(root));
}

export function runBundle(root, spec, flags = {}) {
  const dir = resolveBundleDir(root, flags);
  const slug = spec.meta?.slug || path.basename(root);
  const outDir = path.join(root, 'out');
  const finalFile = path.join(outDir, `${slug}-final.mp4`);
  const coverFile = path.join(outDir, 'cover.png');
  const reportFile = path.join(outDir, 'qc-report.json');
  const dataFile = path.join(root, 'src', 'data.generated.json');
  if (!exists(finalFile)) throw new Error(`缺少 out/${slug}-final.mp4 —— 先跑 fc post`);
  if (!exists(coverFile)) throw new Error('缺少 out/cover.png —— 先跑 fc post');
  const data = readJson(dataFile, null);
  if (!data) throw new Error('缺少 src/data.generated.json —— 先跑 fc build');
  const publish = publishFromSpec(root, spec);
  const report = readJson(reportFile, null);
  const offset = coverDuration(spec);
  const srt = captionsToSrt(data.captions, offset);
  const scriptMd = buildScriptMd(spec, data);
  const publishMd = buildPublishMd(publish, spec);
  const stageFp = hashInputs({
    final: sha256File(finalFile),
    cover: sha256File(coverFile),
    data: sha256File(dataFile),
    publish,
    qc: report ? sha256File(reportFile) : null,
    dir,
  });
  const files = {
    'video.mp4': path.join(dir, 'video.mp4'),
    'cover.png': path.join(dir, 'cover.png'),
    'script.md': path.join(dir, 'script.md'),
    'subtitles.srt': path.join(dir, 'subtitles.srt'),
    'publish.md': path.join(dir, 'publish.md'),
    'qc-report.json': path.join(dir, 'qc-report.json'),
  };
  const manifestFile = path.join(dir, 'manifest.json');
  if (!flags.force && isStageFresh(root, 'bundle', stageFp, [...Object.values(files), manifestFile])) {
    log(`bundle 已是最新，跳过（${dir}）`);
    return readJson(manifestFile, {ok: true, skipped: true, dir, files});
  }
  beginStage(root, 'bundle', stageFp, {dir});
  try {
    ensureDir(dir);
    atomicCopy(finalFile, files['video.mp4']);
    atomicCopy(coverFile, files['cover.png']);
    atomicWriteFile(files['script.md'], scriptMd);
    atomicWriteFile(files['subtitles.srt'], srt);
    atomicWriteFile(files['publish.md'], publishMd);
    if (report) atomicCopy(reportFile, files['qc-report.json']);
    else {
      warn('未找到 out/qc-report.json —— 交付目录不含 qc-report.json（先跑 fc qc）');
      delete files['qc-report.json'];
    }
    const manifest = {
      id: path.basename(dir),
      slug,
      title: spec.meta?.title || '',
      workDir: root,
      dir,
      durationSec: +Number(ffprobeDur(files['video.mp4']) || 0).toFixed(2),
      coverDuration: offset,
      qcOk: report ? !!report.ok : null,
      files: Object.fromEntries(
        Object.entries(files).map(([name, file]) => [name, {bytes: fs.statSync(file).size, sha256: sha256File(file)}]),
      ),
      kit: kitIdentity(),
      at: new Date().toISOString(),
    };
    atomicWriteJson(manifestFile, manifest);
    completeStage(root, 'bundle', stageFp, [...Object.values(files), manifestFile], {dir});
    log(`bundle: 交付目录 ${dir}（${Object.keys(files).length + 1} 个文件 · ${manifest.durationSec}s · QC ${manifest.qcOk ? '通过' : '未通过'}）`);
    return {...manifest, ok: true, dir, files};
  } catch (e) {
    failStage(root, 'bundle', e);
    throw e;
  }
}
