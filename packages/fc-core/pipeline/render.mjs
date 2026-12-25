// FC Pipeline v2 — 预览 / 渲染 / 后处理（封面 0.8s + 成片拼接 + 交付）
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import {spawnSync} from 'node:child_process';
import {KIT, KIT_PIPELINE, KIT_SCENES, ensureDir, exists, ffprobeDur, loadConfig, log, readJson, run, slugify, warn, writeJson} from './common.mjs';
import {ensurePublicPools} from './assets.mjs';
import {kitCommit} from './kit.mjs';
import {hashInputs, sha256File, atomicWriteJson, atomicCopy, isStageFresh, beginStage, completeStage, readState} from './state.mjs';

function remotionBin(root) {
  const local = path.join(root, 'node_modules', '.bin', 'remotion');
  return exists(local) ? local : 'npx';
}

function remotionArgs(root, args) {
  const bin = remotionBin(root);
  return bin === 'npx' ? ['remotion', ...args] : args;
}

function execRemotion(root, args, {capture = true, timeout = 600000} = {}) {
  const r = spawnSync(remotionBin(root), remotionArgs(root, args), {cwd: root, encoding: 'utf8', timeout, maxBuffer: 128 * 1024 * 1024});
  if (r.error) throw r.error;
  if (r.status !== 0) {
    const tail = ((r.stderr || '') + '\n' + (r.stdout || '')).trim().split('\n').slice(-25).join('\n');
    throw new Error(`remotion ${args.slice(0, 2).join(' ')} 失败 (${r.status}):\n${tail}`);
  }
  return r;
}

export function coverDuration(spec) {
  return spec.cover?.duration ?? spec.meta?.cover?.duration ?? 0.8;
}

function hashDir(dir, skip = new Set()) {
  if (!exists(dir)) return [];
  const out = [];
  const walk = (d) => {
    for (const name of fs.readdirSync(d).sort()) {
      if (skip.has(name)) continue;
      const f = path.join(d, name);
      const st = fs.statSync(f);
      if (st.isDirectory()) walk(f);
      else if (/\.(tsx?|jsx?|css|json|mjs|cjs)$/.test(name)) out.push([path.relative(dir, f), sha256File(f)]);
    }
  };
  walk(dir);
  return out;
}

function sourceDigest(root) {
  return hashInputs({project: hashDir(path.join(root, 'src'), new Set(['data.generated.json'])), kit: hashInputs({scenes: hashDir(path.join(KIT_SCENES, 'src')), manifest: sha256File(path.join(KIT_SCENES, 'manifest.json'))})});
}

function cleanStale(dir, re) {
  if (!exists(dir)) return 0;
  let n = 0;
  for (const f of fs.readdirSync(dir)) {
    if (re.test(f)) {
      fs.rmSync(path.join(dir, f), {recursive: true, force: true});
      n++;
    }
  }
  if (n) log(`已清理 ${n} 个上次中断遗留的临时文件（${path.basename(dir)}）`);
  return n;
}
const escRe = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

function tmpName(file) {
  const ext = path.extname(file);
  const base = file.slice(0, file.length - ext.length);
  return `${base}.tmp-${process.pid}-${crypto.randomBytes(3).toString('hex')}${ext}`;
}

function copyIfChanged(src, dst) {
  if (exists(dst) && fs.statSync(dst).size === fs.statSync(src).size && sha256File(dst) === sha256File(src)) return false;
  atomicCopy(src, dst);
  return true;
}

function frameForBeat(b, caps, fps, totalFrames) {
  let t;
  if (b.scene === 'HookText' || b.scene === 'HTitle') t = b.voStart + Math.min(1.4, b.dur * 0.5);
  else if (b.scene === 'PointsImage' || b.scene === 'HPoints') {
    const kw = b.props?.items?.[0]?.kw;
    const c = kw ? caps.find((x) => x.beat === b.id && x.text.includes(kw)) : null;
    t = c ? c.start + 0.7 : b.voStart + (b.voEnd - b.voStart) * 0.55;
  } else if (b.scene === 'Quote' || b.scene === 'HQuote') t = b.voStart + (b.voEnd - b.voStart) * 0.78;
  else if (b.scene === 'Cta' || b.scene === 'HCta') t = Math.max(b.voStart + 0.5, b.voEnd - 0.8);
  else t = b.voStart + (b.voEnd - b.voStart) * 0.55;
  return Math.max(0, Math.min(totalFrames - 2, Math.round(t * fps)));
}

export function runPreview(root, spec, flags = {}) {
  ensurePublicPools(root, spec);
  const dataFile = path.join(root, 'src', 'data.generated.json');
  const D = readJson(dataFile, null);
  if (!D) throw new Error('缺少 src/data.generated.json —— 先跑 fc build');
  const cfg = loadConfig(root);
  const outDir = path.join(root, 'out', 'preview');
  const only = typeof flags.beat === 'string' ? flags.beat.split(',') : null;
  const frames = [];
  for (const b of D.beats) {
    if (only && !only.includes(b.id)) continue;
    frames.push({beat: b.id, scene: b.scene, frame: frameForBeat(b, D.captions, D.fps, D.totalFrames)});
  }
  if (!frames.length) throw new Error('preview 没有匹配的 beat（用法: --beat=hook,p1）');
  const stageFp = hashInputs({data: sha256File(dataFile), comp: cfg.comp, only});
  const outs = frames.map((f, i) => path.join(outDir, `f${String(i + 1).padStart(2, '0')}_${f.beat}.jpg`));
  const sheet = path.join(outDir, 'sheet.jpg');
  if (!flags.force && isStageFresh(root, 'preview', stageFp, [...outs, sheet])) {
    log(`preview 已是最新（${frames.length} 张），跳过`);
    return {sheet, frames, skipped: true};
  }
  beginStage(root, 'preview', stageFp);
  cleanStale(path.join(root, 'out'), /^\.preview-/);
  const tmpDir = path.join(root, 'out', `.preview-${process.pid}-${crypto.randomBytes(3).toString('hex')}`);
  ensureDir(tmpDir);
  log(`preview: 渲染 ${frames.length} 张代表帧（comp=${cfg.comp}）…`);
  const imgs = [];
  try {
    for (let i = 0; i < frames.length; i++) {
      const f = frames[i];
      const file = path.join(tmpDir, `f${String(i + 1).padStart(2, '0')}_${f.beat}.jpg`);
      execRemotion(root, ['still', cfg.comp, file, `--frame=${f.frame}`, '--log=error', `--image-format=jpeg`]);
      imgs.push({path: file, label: `${f.beat}@${(f.frame / D.fps).toFixed(1)}s`});
    }
    const tmpSheet = path.join(tmpDir, 'sheet.jpg');
    const r = spawnSync('python3', ['-I', path.join(KIT_PIPELINE, 'sheet.py')], {input: JSON.stringify({images: imgs, out: tmpSheet, cols: Math.min(D.width > D.height ? 2 : 4, imgs.length), ...(D.width > D.height ? {cellW: 480, cellH: 270} : {cellW: 270, cellH: 480})}), encoding: 'utf8'});
    if (r.status !== 0) throw new Error(`拼图失败: ${(r.stderr || '').slice(-300)}`);
    // 成功后整体替换，中断不会留下半套预览
    fs.rmSync(outDir, {recursive: true, force: true});
    fs.renameSync(tmpDir, outDir);
  } catch (e) {
    fs.rmSync(tmpDir, {recursive: true, force: true});
    throw e;
  }
  completeStage(root, 'preview', stageFp, [...outs, sheet], {frames: frames.length});
  log(`preview 完成: ${sheet}`);
  return {sheet, frames};
}

export function runRender(root, spec, flags = {}) {
  ensurePublicPools(root, spec);
  const cfg = loadConfig(root);
  const slug = spec.meta?.slug || cfg.slug;
  const raw = path.join(root, 'out', `${slug}-raw.mp4`);
  ensureDir(path.join(root, 'out'));
  const concurrency = Number(flags.concurrency ?? process.env.FC_RENDER_CONCURRENCY ?? cfg.concurrency ?? 4);
  const crf = flags.crf ?? cfg.crf ?? 20;
  const dataFile = path.join(root, 'src', 'data.generated.json');
  if (!exists(dataFile)) throw new Error('缺少 src/data.generated.json —— 先跑 fc build');
  const state = readState(root);
  const stageFp = hashInputs({
    build: state.stages?.build?.fingerprint || null,
    assets: state.stages?.assets?.fingerprint || null,
    data: sha256File(dataFile),
    comp: cfg.comp,
    slug,
    concurrency,
    crf,
    src: sourceDigest(root),
    kit: kitCommit(),
  });
  if (!flags.force && isStageFresh(root, 'render', stageFp, [raw])) {
    log(`render 已是最新（out/${slug}-raw.mp4），跳过`);
    return {raw, dur: +ffprobeDur(raw).toFixed(2), skipped: true};
  }
  beginStage(root, 'render', stageFp);
  cleanStale(path.join(root, 'out'), new RegExp(`^${escRe(slug)}-raw\\.tmp-`));
  cleanStale(path.join(root, 'out'), /^render\.tmp-.*\.log$/);
  const tmpRaw = tmpName(raw);
  const logFile = path.join(root, 'out', 'render.log');
  const tmpLog = tmpName(logFile);
  log(`render: comp=${cfg.comp} → out/${slug}-raw.mp4 (concurrency=${concurrency}, crf=${crf})`);
  const args = remotionArgs(root, ['render', cfg.comp, tmpRaw, `--concurrency=${concurrency}`, `--crf=${crf}`]);
  const fd = fs.openSync(tmpLog, 'w');
  const t0 = Date.now();
  const r = spawnSync(remotionBin(root), args, {cwd: root, stdio: ['ignore', fd, fd], timeout: 60 * 60 * 1000});
  fs.closeSync(fd);
  fs.renameSync(tmpLog, logFile);
  if (r.error || r.status !== 0) {
    try {
      fs.unlinkSync(tmpRaw);
    } catch {}
    const tail = fs.readFileSync(logFile, 'utf8').split('\n').slice(-25).join('\n');
    throw new Error(`remotion render 失败 (${r.status ?? r.error?.message}): 见 out/render.log\n${tail}`);
  }
  fs.renameSync(tmpRaw, raw);
  const dur = +ffprobeDur(raw).toFixed(2);
  const sha256 = sha256File(raw);
  completeStage(root, 'render', stageFp, [raw], {dur, sha256, sizeBytes: fs.statSync(raw).size, elapsedSec: +((Date.now() - t0) / 1000).toFixed(1)});
  log(`render 完成: out/${slug}-raw.mp4 · ${dur}s · 用时 ${((Date.now() - t0) / 1000).toFixed(0)}s`);
  return {raw, dur, sha256};
}

function resolveDeliverDir(root, dir, flags = {}) {
  const ov = flags.deliverDir ?? process.env.FC_DELIVER_DIR;
  const d = (ov || dir || '~/桌面/video').replace(/^~(?=\/)/, process.env.HOME || '');
  return path.isAbsolute(d) ? d : path.resolve(root, d);
}

export function runPost(root, spec, flags = {}) {
  const cfg = loadConfig(root);
  const slug = spec.meta?.slug || cfg.slug;
  const raw = path.join(root, 'out', `${slug}-raw.mp4`);
  if (!exists(raw)) throw new Error(`缺少 out/${slug}-raw.mp4 —— 先跑 fc render`);
  const outDir = path.join(root, 'out');
  ensureDir(outDir);
  const coverFile = path.join(outDir, 'cover.png');
  const finalFile = path.join(outDir, `${slug}-final.mp4`);
  const manifestFile = path.join(outDir, 'manifest.json');
  const coverDur = coverDuration(spec);
  const FPS = spec.timing?.fps ?? 30;
  const dv = spec.meta?.deliver;
  const deliverables = [];
  if (dv && dv.file && !flags.noDeliver) {
    const dir = resolveDeliverDir(root, dv.dir, flags);
    deliverables.push(path.join(dir, dv.file));
    if (dv.cover) deliverables.push(path.join(dir, dv.cover));
  }
  const dataFile = path.join(root, 'src', 'data.generated.json');
  const stageFp = hashInputs({
    raw: sha256File(raw),
    coverDur,
    fps: FPS,
    coverComp: cfg.coverComp,
    slug,
    deliver: flags.noDeliver ? null : dv ? {...dv, resolvedDir: resolveDeliverDir(root, dv.dir, flags)} : null,
    data: exists(dataFile) ? sha256File(dataFile) : null,
    src: sourceDigest(root),
    kit: kitCommit(),
  });
  const postOutputs = [finalFile, coverFile, manifestFile, ...deliverables];
  if (!flags.force && isStageFresh(root, 'post', stageFp, postOutputs)) {
    log(`post 已是最新，跳过封面/拼接/交付`);
    return readJson(manifestFile);
  }
  beginStage(root, 'post', stageFp);
  cleanStale(path.join(root, 'out'), new RegExp(`^(${escRe(slug)}-final|cover)\\.tmp-`));
  log(`post: 封面 still（comp=${cfg.coverComp}）…`);
  const tmpCover = tmpName(coverFile);
  execRemotion(root, ['still', cfg.coverComp, tmpCover, '--frame=0', '--log=error', '--image-format=png']);
  fs.renameSync(tmpCover, coverFile);

  const tmpFinal = tmpName(finalFile);
  if (coverDur > 0) {
    log(`post: 拼 ${coverDur}s 封面 + 正片 → out/${slug}-final.mp4`);
    const fc = [
      `[0:v]fps=${FPS},format=yuv420p[v0]`,
      `[1:v]fps=${FPS},format=yuv420p[v1]`,
      `[v0][v1]concat=n=2:v=1:a=0[v]`,
      `[2:a]aformat=sample_rates=48000:channel_layouts=stereo[a0]`,
      `[1:a]aformat=sample_rates=48000:channel_layouts=stereo[a1]`,
      `[a0][a1]concat=n=2:v=0:a=1,alimiter=limit=0.8:level=disabled:attack=5:release=50[a]`,
    ].join(';');
    const r = spawnSync(
      'ffmpeg',
      ['-y', '-hide_banner', '-loglevel', 'error', '-loop', '1', '-framerate', String(FPS), '-t', String(coverDur), '-i', coverFile, '-i', raw, '-f', 'lavfi', '-t', String(coverDur), '-i', 'anullsrc=r=48000:cl=stereo', '-filter_complex', fc, '-map', '[v]', '-map', '[a]', '-c:v', 'libx264', '-crf', '18', '-preset', 'medium', '-pix_fmt', 'yuv420p', '-r', String(FPS), '-c:a', 'aac', '-b:a', '128k', '-movflags', '+faststart', tmpFinal],
      {encoding: 'utf8'}
    );
    if (r.status !== 0) {
      try {
        fs.unlinkSync(tmpFinal);
      } catch {}
      throw new Error(`ffmpeg 拼接失败:\n${(r.stderr || '').slice(-800)}`);
    }
  } else {
    fs.copyFileSync(raw, tmpFinal);
  }
  fs.renameSync(tmpFinal, finalFile);
  const dur = +ffprobeDur(finalFile).toFixed(2);
  const size = fs.statSync(finalFile).size;
  const finalSha = sha256File(finalFile);

  let delivered = null;
  if (deliverables.length) {
    const dir = resolveDeliverDir(root, dv.dir, flags);
    ensureDir(dir);
    delivered = [];
    const want = [dv.file, ...(dv.cover ? [dv.cover] : [])];
    const srcs = [finalFile, ...(dv.cover ? [coverFile] : [])];
    for (let i = 0; i < want.length; i++) {
      const to = path.join(dir, want[i]);
      copyIfChanged(srcs[i], to);
      delivered.push(to);
    }
    log(`post: 已拷贝到 ${dir}/${dv.file}`);
  }
  const manifest = {
    slug,
    raw,
    final: finalFile,
    cover: coverFile,
    coverDuration: coverDur,
    durationSec: dur,
    sizeBytes: size,
    sha256: {raw: sha256File(raw), final: finalSha, cover: sha256File(coverFile)},
    delivered,
    kit: {version: readJson(path.join(KIT, 'fc-kit.json'), {}).version, commit: kitCommit()},
    at: new Date().toISOString(),
  };
  atomicWriteJson(manifestFile, manifest);
  completeStage(root, 'post', stageFp, postOutputs, {dur, sha256: finalSha});
  log(`post 完成: out/${slug}-final.mp4 · ${dur}s · ${(size / 1048576).toFixed(1)}MB`);
  return manifest;
}
