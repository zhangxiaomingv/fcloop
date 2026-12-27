// FC Pipeline v2 — 音频层：tts.py 合成（增量）+ 自动响度归一化 → public/audio/voN_norm.mp3
import fs from 'node:fs';
import path from 'node:path';
import {execFileSync, spawnSync} from 'node:child_process';
import {KIT_SCRIPTS, ensureDir, exists, ffprobeDur, log, warn, writeJson, readJson, run} from './common.mjs';
import {hashInputs, sha256File, atomicWriteJson, beginStage, completeStage, failStage, isStageFresh} from './state.mjs';

function measureLoud(file) {
  const r = spawnSync('ffmpeg', ['-hide_banner', '-nostats', '-i', file, '-af', 'ebur128=peak=true', '-f', 'null', '-'], {encoding: 'utf8'});
  const txt = r.stderr || '';
  const sum = txt.slice(txt.lastIndexOf('Summary:'));
  const i = /I:\s+(-?[\d.]+) LUFS/.exec(sum);
  const tp = /Peak:\s+(-?[\d.]+) dBFS/.exec(sum);
  return {I: i ? parseFloat(i[1]) : null, TP: tp ? parseFloat(tp[1]) : null};
}

const LIMIT = 0.8;
const NORM_TAG = `lim${LIMIT}-nolvl-v1`;
function encodeNormalized(src, dst, gainDb) {
  const pre = `volume=${gainDb.toFixed(2)}dB,alimiter=limit=${LIMIT}:level=disabled:attack=5:release=50,aresample=24000`;
  const r = spawnSync('ffmpeg', ['-y', '-hide_banner', '-loglevel', 'error', '-i', src, '-af', pre, '-ac', '1', '-c:a', 'libmp3lame', '-b:a', '64k', dst], {encoding: 'utf8'});
  if (r.status !== 0) throw new Error(`ffmpeg 归一化失败 ${src}: ${(r.stderr || '').slice(-400)}`);
}

export function normalizeOne(src, dst, target = -15) {
  const m1 = measureLoud(src);
  if (m1.I === null) throw new Error(`测不到响度: ${src}`);
  let gain = target - m1.I;
  gain = Math.max(-12, Math.min(20, gain));
  encodeNormalized(src, dst, gain);
  let out = measureLoud(dst);
  // 限幅器吃掉的响度补一次（最多 2 轮）
  for (let k = 0; k < 2 && out.I !== null && out.I < target - 0.7; k++) {
    gain += target - out.I;
    encodeNormalized(src, dst, gain);
    out = measureLoud(dst);
  }
  if (out.I !== null && Math.abs(out.I - target) > 1.2) warn(`${path.basename(dst)} 离目标 ${target} LUFS 偏差 ${(out.I - target).toFixed(1)}`);
  return {inI: m1.I, gain, outI: out.I, tp: out.TP};
}

export function runVoice(root, spec, flags = {}) {
  const force = !!flags.force;
  const pubAudio = path.join(root, 'public', 'audio');
  const voDir = path.join(root, 'audio', 'vo');
  ensureDir(pubAudio);
  ensureDir(voDir);
  const beats = spec.beats;
  const provider = flags.provider || spec.meta.ttsProvider || 'edge';
  // 没写 meta.voice 时按引擎给默认：只有 edge 用引擎写死的音色，其他 provider 留空 → tts.py 用自己的 DEFAULT_*_VOICE
  const defaultVoice = (p) => (p === 'edge' ? 'zh-CN-YunjianNeural' : '');
  // loadSpec 会把 defaultSpec 的 edge 默认音色注进 meta.voice；provider 不是 edge 时别拿它去喂千问/豆包
  const metaVoice = spec.meta.voice === 'zh-CN-YunjianNeural' && provider !== 'edge' ? '' : (spec.meta.voice || '');
  const voice = metaVoice || defaultVoice(provider);
  const rate = spec.meta.rate || '+12%';

  const voSpec = beats.map((b, i) => {
    const bp = b.provider || provider;
    return {
      beat: b.id,
      text: b.text,
      voice: b.voice || (bp === provider ? voice : defaultVoice(bp)),
      rate: b.rate || rate,
      provider: bp,
      ...(b.tts ? {tts: b.tts} : {}),
      ...(b.lang ? {lang: b.lang} : {}),
    };
  });
  const pronFiles = [path.join(KIT_SCRIPTS, 'pronounce.json'), path.join(root, 'scripts', 'pronounce.json')].filter((f) => exists(f));
  const rulesHash = hashInputs(pronFiles.map((f) => [f, sha256File(f)]));
  const beatFp = (i) => hashInputs({...voSpec[i], rulesHash});
  const stageFp = hashInputs({items: voSpec.map((_, i) => beatFp(i)), target: spec.audio?.targetLufs ?? -15});
  const voSpecFile = path.join(root, 'audio', 'vo_spec.json');
  if (JSON.stringify(readJson(voSpecFile, null)) !== JSON.stringify(voSpec)) atomicWriteJson(voSpecFile, voSpec);

  // 哪些 beat 需要合成（增量：文本/音色/语速/provider/读音词典任一变化都重做）
  const need = [];
  for (let i = 0; i < beats.length; i++) {
    const n = i + 1;
    const meta = readJson(path.join(voDir, `vo${n}.meta.json`), null);
    const ok =
      exists(path.join(voDir, `vo${n}.mp3`)) &&
      exists(path.join(voDir, `vo${n}.words.json`)) &&
      exists(path.join(voDir, `vo${n}.spoken.txt`)) &&
      meta &&
      meta.fingerprint === beatFp(i) &&
      meta.provider === (voSpec[i].provider || provider);
    if (force || !ok) need.push(i);
  }
  const normOutputs = beats.map((_, i) => path.join(pubAudio, `vo${i + 1}_norm.mp3`));
  if (!force && need.length === 0 && isStageFresh(root, 'voice', stageFp, normOutputs)) {
    log(`voice 已是最新（${beats.length} 条），跳过合成/归一化`);
    return {skipped: true, synthesized: 0, rows: []};
  }
  beginStage(root, 'voice', stageFp);

  if (need.length) {
    log(`TTS 合成 ${need.length}/${beats.length} 条（${provider}）…`);
    const tmpDir = path.join(voDir, '_tmp');
    fs.rmSync(tmpDir, {recursive: true, force: true});
    ensureDir(tmpDir);
    const tmpSpec = path.join(tmpDir, 'spec.json');
    writeJson(tmpSpec, need.map((i) => voSpec[i]));
    // pronounce.json：优先工程级，其次 kit 共享（tts.py 会按 spec 路径自动加载 kit 的）
    try {
      run('python3', [path.join(KIT_SCRIPTS, 'tts.py'), tmpSpec, tmpDir, provider]);
    } catch (e) {
      fs.rmSync(tmpDir, {recursive: true, force: true});
      failStage(root, 'voice', e);
      throw e;
    }
    need.forEach((i, k) => {
      const n = i + 1;
      const j = k + 1;
      for (const ext of ['mp3', 'words.json', 'spoken.txt']) {
        const from = path.join(tmpDir, `vo${j}.${ext}`);
        if (exists(from)) fs.copyFileSync(from, path.join(voDir, `vo${n}.${ext}`));
      }
      writeJson(path.join(voDir, `vo${n}.meta.json`), {provider: voSpec[i].provider || provider, voice: voSpec[i].voice, rate: voSpec[i].rate, text: voSpec[i].text, fingerprint: beatFp(i)});
    });
    fs.rmSync(tmpDir, {recursive: true, force: true});
  } else {
    log(`TTS 已齐全（${beats.length} 条），跳过合成`);
  }

  // 归一化（按输入 mtime 与参数判断是否重做）
  const target = spec.audio?.targetLufs ?? -15;
  const rows = [];
  for (let i = 0; i < beats.length; i++) {
    const n = i + 1;
    const src = path.join(voDir, `vo${n}.mp3`);
    const dst = path.join(pubAudio, `vo${n}_norm.mp3`);
    const stampFile = path.join(voDir, `vo${n}.norm.json`);
    const stamp = readJson(stampFile, null);
    const fresh = !force && exists(dst) && stamp && stamp.target === target && stamp.tag === NORM_TAG && fs.statSync(dst).mtimeMs >= fs.statSync(src).mtimeMs && fs.statSync(dst).mtimeMs >= stamp.at;
    let info;
    if (fresh) info = {inI: stamp.inI, gain: stamp.gain, outI: stamp.outI, tp: stamp.tp};
    else {
      info = normalizeOne(src, dst, target);
      writeJson(stampFile, {...info, target, limit: LIMIT, tag: NORM_TAG, at: fs.statSync(dst).mtimeMs});
    }
    rows.push({n, dur: +ffprobeDur(dst).toFixed(2), ...info});
  }
  const bad = rows.filter((r) => r.outI === null || Math.abs(r.outI - target) > 1.5);
  console.log('  vo  dur   in→out LUFS (gain)');
  rows.forEach((r) => console.log(`  vo${r.n} ${String(r.dur).padStart(5)}s  ${r.inI?.toFixed(1)}→${r.outI?.toFixed(1)} (${r.gain >= 0 ? '+' : ''}${r.gain.toFixed(1)}dB)`));
  if (bad.length) warn(`响度偏离目标 ${target}±1.5 的条数: ${bad.map((r) => `vo${r.n}`).join(',')}`);
  completeStage(root, 'voice', stageFp, normOutputs, {synthesized: need.length, total: beats.length, normalized: rows.filter((r) => !force).length});
  log(`voice 完成: ${beats.length} 条（新合成 ${need.length}），输出 public/audio/vo*_norm.mp3`);
  return rows;
}
