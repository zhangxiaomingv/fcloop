// FC Pipeline v2 — 标准验收：视觉/字幕/配音/封面/BGM/QC/重复执行/交付完整性
import fs from 'node:fs';
import path from 'node:path';
import {spawnSync} from 'node:child_process';
import {KIT, KIT_BIN, exists, ffprobeDur, loadConfig, log, readJson, resolveProject, slugify, warn} from './common.mjs';
import {loadSpec} from '../../fc-spec/src/index.mjs';
import {coverDuration} from './render.mjs';
import {hashInputs, sha256File, atomicWriteJson, readState, STAGE_ORDER} from './state.mjs';
import {kitIdentity} from './kit.mjs';

const FC_BIN = KIT_BIN;

function resolveDeliverDir(root, dir) {
  const d = (dir || '~/桌面/video').replace(/^~(?=\/)/, process.env.HOME || '');
  return path.isAbsolute(d) ? d : path.resolve(root, d);
}

function binRun(root, args, logFile) {
  fs.mkdirSync(path.dirname(logFile), {recursive: true});
  const fd = fs.openSync(logFile, 'w');
  const t0 = Date.now();
  const r = spawnSync(process.execPath, [FC_BIN, ...args], {cwd: root, stdio: ['ignore', fd, fd], env: {...process.env}, timeout: 60 * 60 * 1000});
  fs.closeSync(fd);
  const text = fs.readFileSync(logFile, 'utf8');
  return {ok: !r.error && r.status === 0, status: r.status, signal: r.signal, err: r.error ? String(r.error.message || r.error) : null, sec: +((Date.now() - t0) / 1000).toFixed(1), text, log: logFile};
}

function criticalFiles(root, spec, manifest) {
  const slug = spec.meta?.slug || path.basename(root);
  const files = new Set([
    path.join(root, 'src', 'data.generated.json'),
    path.join(root, 'out', `${slug}-raw.mp4`),
    path.join(root, 'out', `${slug}-final.mp4`),
    path.join(root, 'out', 'cover.png'),
    path.join(root, 'out', 'manifest.json'),
    path.join(root, 'out', 'qc-report.json'),
    path.join(root, 'out', 'preview', 'sheet.jpg'),
    path.join(root, 'public', 'img', 'manifest.json'),
    path.join(root, 'public', 'audio', 'bgm.m4a'),
  ]);
  if (manifest?.delivered) for (const f of manifest.delivered) files.add(f);
  const addGlob = (dir, re) => {
    if (!exists(dir)) return;
    for (const f of fs.readdirSync(dir)) if (re.test(f)) files.add(path.join(dir, f));
  };
  addGlob(path.join(root, 'public', 'img'), /\.(jpe?g|png|webp)$/i);
  addGlob(path.join(root, 'public', 'audio'), /^vo\d+_norm\.mp3$/);
  addGlob(path.join(root, 'audio', 'vo'), /^vo\d+\.(mp3|words\.json|spoken\.txt|meta\.json)$/);
  return [...files].filter((f) => exists(f)).sort();
}

function snapshotFiles(files) {
  const out = {};
  for (const f of files) {
    const st = fs.statSync(f);
    out[f] = {sha: sha256File(f), size: st.size, mtimeMs: Math.round(st.mtimeMs), ino: st.ino};
  }
  return out;
}

function tmpLeftovers(root) {
  const bad = [];
  const walk = (dir, depth = 0) => {
    if (!exists(dir) || depth > 4) return;
    for (const name of fs.readdirSync(dir)) {
      if (name === 'node_modules' || name === '.git' || name === '.fc') continue;
      const f = path.join(dir, name);
      let st;
      try {
        st = fs.statSync(f);
      } catch {
        continue;
      }
      if (st.isDirectory()) {
        if (name === '_tmp' || /^\.preview-/.test(name)) bad.push(path.relative(root, f) + '/');
        else walk(f, depth + 1);
      } else if (/\.(tmp-\d+-[0-9a-f]+|part-\d+)(\.|$)/.test(name) || /\.tmp-\d+/.test(name)) {
        bad.push(path.relative(root, f));
      }
    }
  };
  walk(root);
  return bad;
}

function rawFrame(file, t, w, h) {
  const args = ['-hide_banner', '-loglevel', 'error'];
  if (t !== null && t !== undefined) args.push('-ss', String(t));
  args.push('-i', file, '-frames:v', '1', '-vf', `scale=${w}:${h}`, '-f', 'rawvideo', '-pix_fmt', 'rgb24', '-');
  const r = spawnSync('ffmpeg', args, {maxBuffer: w * h * 3 + 1024 * 1024});
  if (r.status !== 0 || !r.stdout || r.stdout.length < w * h * 3) return null;
  return r.stdout.subarray(0, w * h * 3);
}

function frameStats(buf) {
  if (!buf) return null;
  let sum = 0;
  let sum2 = 0;
  const n = buf.length / 3;
  for (let i = 0; i < buf.length; i += 3) {
    const y = 0.299 * buf[i] + 0.587 * buf[i + 1] + 0.114 * buf[i + 2];
    sum += y;
    sum2 += y * y;
  }
  const mean = sum / n;
  return {mean: +mean.toFixed(2), std: +Math.sqrt(Math.max(0, sum2 / n - mean * mean)).toFixed(2)};
}

function frameDiff(a, b) {
  if (!a || !b) return Infinity;
  let s = 0;
  const n = Math.min(a.length, b.length);
  for (let i = 0; i < n; i++) s += Math.abs(a[i] - b[i]);
  return +(s / n).toFixed(2);
}

function volumeOf(file, start, dur) {
  const args = ['-hide_banner', '-nostats', '-ss', String(Math.max(0, start)), '-t', String(dur), '-i', file, '-vn', '-af', 'volumedetect', '-f', 'null', '-'];
  const r = spawnSync('ffmpeg', args, {encoding: 'utf8'});
  const m = /mean_volume:\s*(-?[\d.]+)\s*dB/.exec(r.stderr || '');
  return m ? +m[1] : null;
}

function visualWidth(s) {
  let w = 0;
  for (const c of [...String(s)]) {
    if (/\s/.test(c)) continue;
    if (/[　-〿＀-￯，。、；：！？,.;:!?—…（）()《》“”"']/.test(c)) w += 0.45;
    else if (/[一-鿿]/.test(c)) w += 1;
    else w += 0.6;
  }
  return w;
}

export function runAcceptance(rootArg, flags = {}) {
  const root = resolveProject(rootArg);
  const spec = loadSpec(root, {quiet: true});
  const cfg = loadConfig(root);
  const slug = spec.meta?.slug || cfg.slug || path.basename(root);
  const W = spec.timing?.width ?? 1080;
  const H = spec.timing?.height ?? 1920;
  const fps = spec.timing?.fps ?? 30;
  const orient = W > H ? 'horizontal' : 'vertical';
  const outDir = path.join(root, 'out');
  const accDir = path.join(outDir, 'accept');
  fs.mkdirSync(accDir, {recursive: true});
  const checks = [];
  const add = (id, ok, detail, metrics) => {
    checks.push({id, ok: !!ok, detail, ...(metrics !== undefined ? {metrics} : {})});
    console.log(`  ${ok ? '✔' : '✗'} [${id}] ${detail}`);
  };

  // ---------- 执行两次（标准可重复构建：第二次必须全阶段跳过且文件零改动） ----------
  let run1 = null;
  let run2 = null;
  let before2 = null;
  let after2 = null;
  if (!flags.noRun) {
    log(`验收 1/2：首次执行 fc run（${root}）…`);
    run1 = binRun(root, ['run', root], path.join(accDir, 'run1.log'));
    add('run.first', run1.ok, `首次执行 exit=${run1.status}（${run1.sec}s）→ out/accept/run1.log`);
    if (!run1.ok) {
      const tail = run1.text.trim().split('\n').slice(-12).join('\n');
      console.error(tail);
    }
  }
  const manifest0 = readJson(path.join(outDir, 'manifest.json'), null);
  const files0 = criticalFiles(root, spec, manifest0);
  if (run1?.ok) {
    before2 = snapshotFiles(files0);
    log(`验收 2/2：重复执行 fc run（应全阶段跳过、零覆盖）…`);
    run2 = binRun(root, ['run', root], path.join(accDir, 'run2.log'));
    after2 = snapshotFiles(files0);
    add('repeat.exit', run2.ok, `重复执行 exit=${run2.status}（${run2.sec}s）→ out/accept/run2.log`);
    const changed = files0.filter((f) => {
      const a = before2[f];
      const b = after2[f];
      return !a || !b || a.sha !== b.sha || a.mtimeMs !== b.mtimeMs;
    });
    add('repeat.no_overwrite', changed.length === 0, changed.length ? `重复执行改动了 ${changed.length} 个文件: ${changed.slice(0, 4).map((f) => path.basename(f)).join(', ')}` : `重复执行前后 ${files0.length} 个产物 sha+mtime 完全一致`);
    const skipPatterns = {
      assets: /assets 已是最新/,
      voice: /voice 已是最新|TTS 已齐全/,
      build: /build 已是最新/,
      preview: /preview 已是最新/,
      render: /render 已是最新/,
      post: /post 已是最新/,
      qc: /qc 已是最新且通过/,
    };
    const notSkipped = Object.entries(skipPatterns).filter(([, re]) => !re.test(run2?.text || '')).map(([k]) => k);
    add('repeat.all_stages_cached', notSkipped.length === 0, notSkipped.length ? `第二次未跳过阶段: ${notSkipped.join(', ')}` : '第二次执行 assets/voice/build/preview/render/post/qc 全部命中缓存');
    const resynth = /TTS 合成\s+\d+/.test(run2?.text || '');
    add('repeat.no_retranscribe', !resynth, resynth ? '第二次执行仍然触发了 TTS 合成' : '第二次执行 TTS 合成 0 条');
    const redownload = /处理图片 \d+ 张|assets 完成: \d+ 张（新处理 [1-9]/.test(run2?.text || '');
    add('repeat.no_redownload', !redownload, redownload ? '第二次执行仍然重新处理/下载素材' : '第二次执行素材处理 0 张');
  }

  // ---------- 基础产物 ----------
  const dataFile = path.join(root, 'src', 'data.generated.json');
  const D = readJson(dataFile, null);
  const raw = path.join(outDir, `${slug}-raw.mp4`);
  const final = path.join(outDir, `${slug}-final.mp4`);
  const cover = path.join(outDir, 'cover.png');
  const manifestFile = path.join(outDir, 'manifest.json');
  const manifest = readJson(manifestFile, null);
  const qc = readJson(path.join(outDir, 'qc-report.json'), null);
  const state = readState(root);
  add('data.exists', !!D, D ? `data.generated.json: ${D.beats?.length} beats / ${D.captions?.length} captions / ${D.totalSec}s` : '缺少 src/data.generated.json');
  add('outputs.exists', exists(raw) && exists(final) && exists(cover) && exists(manifestFile), `raw/final/cover/manifest 均存在（final ${exists(final) ? fs.statSync(final).size + 'B' : '缺失'}）`);
  const leftover = tmpLeftovers(root);
  add('outputs.no_temp_leftovers', leftover.length === 0, leftover.length ? `发现临时/半成品残留: ${leftover.slice(0, 6).join(', ')}` : '无 .tmp/.part/_tmp 残留');

  // ---------- 配音同步 ----------
  const beats = D?.beats || [];
  const captions = D?.captions || [];
  const voProblems = [];
  if (!beats.length) voProblems.push('data 无 beats');
  for (let i = 0; i < beats.length; i++) {
    const b = beats[i];
    const n = i + 1;
    const mp3 = path.join(root, `audio/vo/vo${n}.mp3`);
    const norm = path.join(root, 'public', 'audio', `vo${n}_norm.mp3`);
    if (!exists(mp3) || !exists(norm)) {
      voProblems.push(`vo${n} 文件缺失`);
      continue;
    }
    const realDur = +ffprobeDur(mp3).toFixed(3);
    if (!(b.dur > 0.35)) voProblems.push(`beat ${b.id} 时长异常 ${b.dur}`);
    if (Math.abs(realDur - b.dur) > 0.12) voProblems.push(`beat ${b.id} data.dur=${b.dur} 与 vo 实际时长 ${realDur} 不符`);
    if (Math.abs((b.voEnd - b.voStart) - b.dur) > 0.08) voProblems.push(`beat ${b.id} voStart/voEnd 跨度 ${(b.voEnd - b.voStart).toFixed(3)} ≠ dur ${b.dur}`);
    if (i === 0) {
      const lead = spec.timing?.lead ?? 0.3;
      if (Math.abs(b.start - lead) > 0.08) voProblems.push(`首 beat start=${b.start} ≠ lead ${lead}`);
    } else if (Math.abs(b.start - beats[i - 1].end) > 0.08) {
      voProblems.push(`beat ${b.id} start=${b.start} 与前 beat end=${beats[i - 1].end} 不连续`);
    }
    if (b.voEnd > (D.totalSec || 0) + 0.05) voProblems.push(`beat ${b.id} voEnd 超出 totalSec`);
  }
  const tail = spec.timing?.tail ?? 1.2;
  if (beats.length && Math.abs((D?.totalSec || 0) - (beats[beats.length - 1].end + tail)) > 0.12) {
    voProblems.push(`totalSec=${D?.totalSec} ≠ last.end+tail=${(beats[beats.length - 1].end + tail).toFixed(3)}`);
  }
  add('voice.sync_timeline', voProblems.length === 0, voProblems.length ? voProblems.slice(0, 5).join('；') : `${beats.length} 条配音时长与时间轴逐条对齐（±0.12s）`);
  if (exists(final)) {
    const vDur = +ffprobeDur(final).toFixed(2);
    const vMean = volumeOf(final, coverDuration(spec) + 0.2, Math.min(1.5, (D?.totalSec || 3) - 0.5));
    add('voice.audible', vMean !== null && vMean > -40, `成片人声段 mean_volume=${vMean ?? '?'} dB`);
    add('voice.audio_track', D && vDur > 0 && D.totalSec > 0, `成片 ${vDur}s / 时间轴 ${D?.totalSec}s`);
  } else add('voice.audible', false, '缺少成片');

  // ---------- 字幕排版 ----------
  const capProblems = [];
  const maxChars = spec.captions?.maxChars ?? 13;
  const maxLines = spec.captions?.maxLines ?? 2;
  if (!captions.length) capProblems.push('data 无 captions');
  const capByBeat = new Map();
  for (const c of captions) {
    if (!capByBeat.has(c.beat)) capByBeat.set(c.beat, []);
    capByBeat.get(c.beat).push(c);
    if (!String(c.text || '').trim()) capProblems.push('存在空字幕');
    if (!(c.start >= 0 && c.end > c.start)) capProblems.push(`字幕时间异常 ${c.text}`);
    if (c.end > (D?.totalSec || 0) + 0.6) capProblems.push(`字幕超出成片 ${c.text}`);
    if (c.end - c.start > 6) capProblems.push(`字幕停留过长 ${(c.end - c.start).toFixed(1)}s: ${c.text}`);
    const lines = String(c.text).split('\n');
    if (lines.length > maxLines) capProblems.push(`字幕超过 ${maxLines} 行: ${c.text}`);
    const widest = Math.max(...lines.map(visualWidth));
    if (widest > maxChars + 1.2) capProblems.push(`字幕行宽 ${widest.toFixed(1)} > ${maxChars}: ${c.text}`);
    if (c.breakAt?.length) {
      for (const seg of c.breakAt) {
        if (visualWidth(seg) > maxChars + 1.2) capProblems.push(`breakAt 行超宽: ${seg}`);
      }
    }
    if (!c.chars?.length) capProblems.push(`字幕缺少逐字时间轴: ${c.text}`);
    else if (c.start < 0 || c.end <= 0) capProblems.push(`字幕逐字时间异常: ${c.text}`);
  }
  for (const b of beats) {
    const list = capByBeat.get(b.id) || [];
    if (!list.length) {
      capProblems.push(`beat ${b.id} 没有字幕`);
      continue;
    }
    for (const c of list) {
      if (c.start < b.voStart - 0.35 || c.end > b.end + 0.6) capProblems.push(`beat ${b.id} 字幕越界 ${c.text} (${c.start}-${c.end} vs ${b.voStart}-${b.end})`);
      const timed = (c.chars || []).filter((x) => typeof x.s === 'number' && typeof x.e === 'number');
      if (c.chars?.length && timed.length / c.chars.length < 0.75) capProblems.push(`beat ${b.id} 逐字时间覆盖不足 ${c.text}`);
    }
  }
  add('subtitle.layout', capProblems.length === 0, capProblems.length ? capProblems.slice(0, 5).join('；') : `${captions.length} 条字幕均在 ${maxChars} 字 × ${maxLines} 行内、逐字时间轴完整、逐 beat 无越界`);

  // ---------- 封面拼接 ----------
  const coverDur = coverDuration(spec);
  const rawDur = exists(raw) ? +ffprobeDur(raw).toFixed(2) : null;
  const finDur = exists(final) ? +ffprobeDur(final).toFixed(2) : null;
  const coverProblems = [];
  if (!manifest) coverProblems.push('缺少 manifest.json');
  else {
    if (Math.abs((manifest.coverDuration ?? -1) - coverDur) > 0.01) coverProblems.push(`manifest.coverDuration=${manifest.coverDuration} ≠ ${coverDur}`);
    if (Math.abs((manifest.durationSec ?? -1) - finDur) > 0.08) coverProblems.push(`manifest.durationSec=${manifest.durationSec} ≠ 实测 ${finDur}`);
  }
  if (!(coverDur > 0)) coverProblems.push('coverDuration 未启用');
  if (rawDur != null && finDur != null && Math.abs(finDur - (rawDur + coverDur)) > 0.25) coverProblems.push(`final ${finDur}s ≠ raw ${rawDur}s + cover ${coverDur}s`);
  let coverMetrics = null;
  if (exists(cover) && exists(final) && exists(raw)) {
    const fw = W > H ? 160 : 90;
    const fh = W > H ? 90 : 160;
    const coverBuf = rawFrame(cover, null, fw, fh);
    const cs = frameStats(coverBuf);
    const f01 = rawFrame(final, 0.15, fw, fh);
    const f07 = rawFrame(final, Math.max(0.2, coverDur - 0.12), fw, fh);
    const fafter = rawFrame(final, coverDur + 0.45, fw, fh);
    const r01 = rawFrame(raw, 0.45, fw, fh);
    const diffStart = frameDiff(coverBuf, f01);
    const diffEnd = frameDiff(coverBuf, f07);
    const diffAfter = frameDiff(coverBuf, fafter);
    const diffRaw = frameDiff(r01, rawFrame(final, coverDur + 0.45, fw, fh));
    coverMetrics = {coverDuration: coverDur, rawDur, finDur, coverStd: cs?.std, diffStart, diffEnd, diffAfter, diffRaw};
    if (!cs || cs.std < 8) coverProblems.push(`封面图疑似空白 std=${cs?.std}`);
    if (diffStart > 32) coverProblems.push(`成片 0.15s 与封面差异过大 ${diffStart}`);
    if (diffEnd > 32) coverProblems.push(`成片 ${(coverDur - 0.12).toFixed(2)}s 仍应显示封面，差异 ${diffEnd}`);
    if (diffAfter < 5) coverProblems.push(`封面之后画面未切换（diff=${diffAfter}）`);
    if (diffRaw > 22) coverProblems.push(`封面后 0.45s 与 raw 首帧不一致（diff=${diffRaw}）`);
  } else coverProblems.push('缺少 cover.png / final / raw');
  add('cover.concat', coverProblems.length === 0, coverProblems.length ? coverProblems.join('；') : `封面 ${coverDur}s 拼在正片前；raw ${rawDur}s + 封面 = final ${finDur}s；帧比对通过`, coverMetrics || undefined);

  // ---------- 视觉质量 ----------
  const visProblems = [];
  const visMetrics = {};
  const previewDir = path.join(outDir, 'preview');
  const sheet = path.join(previewDir, 'sheet.jpg');
  const previewImgs = exists(previewDir) ? fs.readdirSync(previewDir).filter((f) => /^f\d+_.*\.jpg$/.test(f)) : [];
  if (!exists(sheet) || fs.statSync(sheet).size < 5000) visProblems.push('out/preview/sheet.jpg 缺失或过小');
  if (previewImgs.length !== beats.length) visProblems.push(`preview 代表帧 ${previewImgs.length} 张 ≠ beats ${beats.length}`);
  if (exists(final)) {
    const fw = W > H ? 160 : 90;
    const fh = W > H ? 90 : 160;
    const start = coverDur + 0.6;
    const end = Math.max(start + 0.5, finDur - 0.35);
    const N = 10;
    const bufs = [];
    const stats = [];
    for (let i = 0; i < N; i++) {
      const t = start + ((end - start) * i) / Math.max(1, N - 1);
      const b = rawFrame(final, t, fw, fh);
      bufs.push(b);
      stats.push({t: +t.toFixed(2), ...(frameStats(b) || {})});
    }
    const decoded = bufs.filter(Boolean).length;
    if (decoded < N) visProblems.push(`抽帧失败 ${N - decoded}/${N}`);
    const dark = stats.filter((s) => s.mean === undefined || s.mean < 8 || s.mean > 250);
    const flat = stats.filter((s) => s.std === undefined || s.std < 10);
    if (dark.length) visProblems.push(`${dark.length} 帧亮度异常（可能黑屏）: ${dark.map((s) => `${s.t}s/mean=${s.mean}`).join(',')}`);
    if (flat.length) visProblems.push(`${flat.length} 帧疑似纯色/空画面: ${flat.map((s) => `${s.t}s/std=${s.std}`).join(',')}`);
    const diffs = [];
    for (let i = 1; i < bufs.length; i++) diffs.push(frameDiff(bufs[i - 1], bufs[i]));
    const changes = diffs.filter((d) => d >= 1.0).length;
    if (changes < 3) visProblems.push(`画面变化过少（仅 ${changes}/${diffs.length} 对相邻抽帧有变化）`);
    visMetrics.frames = stats;
    visMetrics.minStd = Math.min(...stats.map((s) => s.std ?? 0));
    visMetrics.maxConsecutiveDiff = Math.max(...diffs, 0);
    visMetrics.changedPairs = changes;
    visMetrics.previewSheetBytes = exists(sheet) ? fs.statSync(sheet).size : 0;
  } else visProblems.push('缺少 final 成片');
  add('visual.quality', visProblems.length === 0, visProblems.length ? visProblems.slice(0, 5).join('；') : `抽帧 ${visMetrics.frames?.length || 0} 张均非黑屏/非纯色（min std=${visMetrics.minStd}），画面变化 ${visMetrics.changedPairs} 对，preview sheet 完整`, visMetrics);

  // ---------- BGM ----------
  const bgmSpec = spec.audio?.bgm;
  const bgmProblems = [];
  let bgmMetrics = null;
  if (bgmSpec && bgmSpec.file !== false) {
    const bgmFile = path.join(root, 'public', bgmSpec.file || 'audio/bgm.m4a');
    if (!D?.bgm) bgmProblems.push('data.generated.json 未启用 bgm 包络');
    if (!exists(bgmFile)) bgmProblems.push(`BGM 文件缺失: public/${bgmSpec.file || 'audio/bgm.m4a'}`);
    if (exists(final) && D?.totalSec) {
      const lastEnd = beats.length ? beats[beats.length - 1].voEnd : D.totalSec - 0.5;
      const idleStart = coverDur + Math.min(D.totalSec - 0.35, lastEnd + 0.15);
      const dBg = volumeOf(final, idleStart, 0.4);
      bgmMetrics = {idleStart: +idleStart.toFixed(2), tailMeanDb: dBg, bgmFile: path.relative(root, bgmFile)};
      if (dBg === null || dBg <= -48) bgmProblems.push(`成片尾音段几乎无声（mean=${dBg ?? '?'} dB，可能 BGM 未混入或被淡出吃光）`);
    }
  }
  add('audio.bgm', bgmProblems.length === 0, bgmProblems.length ? bgmProblems.join('；') : bgmSpec && bgmSpec.file !== false ? `BGM 已混入，尾部 idle mean=${bgmMetrics?.tailMeanDb} dB` : 'spec 未配置 BGM（跳过）', bgmMetrics || undefined);

  // ---------- QC ----------
  const qcBlocks = (qc?.items || []).filter((i) => i.level === 'block');
  const qcWarns = (qc?.items || []).filter((i) => i.level === 'warn');
  add('qc.report', !!qc && qc.ok === true && qcBlocks.length === 0, qc ? `QC ${qc.ok ? '通过' : '未通过'}：阻断 ${qcBlocks.length} · 提醒 ${qcWarns.length} · 文件 ${qc.file ? path.basename(qc.file) : '?'}` : '缺少 out/qc-report.json');
  add('qc.target_final', !!qc?.file && path.resolve(qc.file) === path.resolve(final), qc?.file ? `QC 检查对象：${path.basename(qc.file)}` : 'QC 未记录检查文件');
  if (qc?.disclosure && spec.meta?.disclosure) {
    const want = spec.meta.disclosure;
    const got = qc.disclosure;
    add('qc.disclosure', !!got.marketing === !!want.marketing && !!got.ai === !!want.ai, `披露标记：marketing=${!!got.marketing} ai=${!!got.ai} 与 spec 一致`);
  }

  // ---------- 交付目录完整性 ----------
  const delProblems = [];
  const dv = spec.meta?.deliver;
  let delMetrics = {delivered: []};
  if (dv && dv.file) {
    const dir = resolveDeliverDir(root, dv.dir);
    const fFinal = path.join(dir, dv.file);
    const fCover = dv.cover ? path.join(dir, dv.cover) : null;
    delMetrics.dir = dir;
    delMetrics.files = [fFinal, ...(fCover ? [fCover] : [])].map((f) => ({path: f, exists: exists(f), size: exists(f) ? fs.statSync(f).size : 0}));
    if (!exists(fFinal)) delProblems.push(`交付成片缺失: ${fFinal}`);
    else if (manifest?.sha256?.final && sha256File(fFinal) !== manifest.sha256.final) delProblems.push('交付成片 sha256 与 manifest 不一致');
    if (fCover) {
      if (!exists(fCover)) delProblems.push(`交付封面缺失: ${fCover}`);
      else if (manifest?.sha256?.cover && sha256File(fCover) !== manifest.sha256.cover) delProblems.push('交付封面 sha256 与 manifest 不一致');
    }
    if (!manifest?.delivered?.length) delProblems.push('manifest.delivered 未记录交付路径');
    else {
      const wantSet = new Set([fFinal, ...(fCover ? [fCover] : [])].map((x) => path.resolve(x)));
      const gotSet = new Set(manifest.delivered.map((x) => path.resolve(x)));
      for (const w of wantSet) if (!gotSet.has(w)) delProblems.push(`manifest.delivered 缺少 ${w}`);
      for (const g of gotSet) if (!exists(g)) delProblems.push(`manifest.delivered 指向不存在的文件 ${g}`);
    }
    delMetrics.delivered = manifest?.delivered || [];
    for (const f of [fFinal, fCover].filter(Boolean)) {
      if (exists(f) && fs.statSync(f).size === 0) delProblems.push(`交付文件为空: ${f}`);
    }
    if (exists(dir)) {
      const extra = fs.readdirSync(dir).filter((f) => /\.tmp-|\.part-\d+|\.part$/.test(f));
      if (extra.length) delProblems.push(`交付目录有临时文件: ${extra.join(', ')}`);
    }
  } else {
    delProblems.push('spec.meta.deliver 未配置');
  }
  add('delivery.complete', delProblems.length === 0, delProblems.length ? delProblems.join('；') : `交付目录 ${delMetrics.dir} 内成片+封面齐全，sha256 与 manifest 一致`, delMetrics);
  add('manifest.hashes', !!manifest?.sha256?.raw && !!manifest?.sha256?.final && !!manifest?.sha256?.cover && exists(raw) && exists(final) && exists(cover) && sha256File(raw) === manifest.sha256.raw && sha256File(final) === manifest.sha256.final && sha256File(cover) === manifest.sha256.cover, 'raw/final/cover 三个文件 sha256 与 manifest 一致');

  // ---------- 阶段状态 ----------
  const notDone = STAGE_ORDER.filter((s) => state.stages?.[s]?.status !== 'done');
  add('state.all_stages_done', notDone.length === 0, notDone.length ? `未完成阶段: ${notDone.join(', ')}` : `7 个阶段均 done（fingerprint 已记录）`);

  const failed = checks.filter((c) => !c.ok);
  const report = {
    ok: failed.length === 0,
    project: root,
    orientation: orient,
    slug,
    geometry: {width: W, height: H, fps},
    kit: kitIdentity(),
    at: new Date().toISOString(),
    summary: {total: checks.length, passed: checks.length - failed.length, failed: failed.length},
    checks,
    failed: failed.map((f) => f.id),
    logs: {run1: run1 ? path.join(accDir, 'run1.log') : null, run2: run2 ? path.join(accDir, 'run2.log') : null},
    elapsed: {run1Sec: run1?.sec ?? null, run2Sec: run2?.sec ?? null},
  };
  const reportFile = path.join(outDir, 'accept-report.json');
  atomicWriteJson(reportFile, report);
  console.log(`\n验收${report.ok ? '通过' : '未通过'}（${orient}）：${report.summary.passed}/${report.summary.total} 项通过${failed.length ? ' · 失败: ' + failed.map((f) => f.id).join(', ') : ''} → out/accept-report.json`);
  if (!report.ok) process.exitCode = 1;
  return report;
}
