// 语音转写：调用 scripts/asr.py（faster-whisper，本机缓存模型），落 transcript.json
import fs from 'node:fs';
import path from 'node:path';
import {execFile} from 'node:child_process';
import {promisify} from 'node:util';
import {fileURLToPath} from 'node:url';
import {ensureDir, exists} from '../pipeline/common.mjs';

const execFileP = promisify(execFile);
const HERE = path.dirname(fileURLToPath(import.meta.url));
const ASR_PY = path.join(HERE, '..', 'scripts', 'asr.py');

export const ASR_MEDIA_EXTS = ['.mp4', '.mov', '.mkv', '.webm', '.m4v', '.avi', '.mp3', '.wav', '.m4a', '.aac', '.flac', '.ogg'];

export function isMediaFile(p) {
  return ASR_MEDIA_EXTS.includes(path.extname(String(p || '')).toLowerCase());
}

/**
 * 转写媒体文件 → {text, segments, duration, language, model, sec}
 * opts: {model='small'|'medium'|..., language='zh', outFile, timeoutMs, log}
 */
export async function transcribeMedia(mediaPath, opts = {}) {
  const abs = path.resolve(String(mediaPath));
  if (!exists(abs)) throw new Error(`找不到媒体文件: ${abs}`);
  const {model = process.env.FC_ASR_MODEL || 'small', language = 'zh', outFile = null, timeoutMs = 900000, log = () => {}} = opts;
  const tmpOut = outFile ? path.resolve(outFile) : path.join(path.dirname(abs), `.asr-${process.pid}-${Date.now()}.json`);
  ensureDir(path.dirname(tmpOut));
  log(`语音识别（faster-whisper ${model} · 本机模型）…`);
  const t0 = Date.now();
  try {
    await execFileP('python3', [ASR_PY, abs, tmpOut, String(model), language || ''], {
      timeout: timeoutMs,
      maxBuffer: 16 * 1024 * 1024,
      env: {...process.env, PYTHONIOENCODING: 'utf-8'},
    });
  } catch (e) {
    try {
      if (!outFile && fs.existsSync(tmpOut)) fs.unlinkSync(tmpOut);
    } catch {}
    const detail = String(e.stderr || e.stdout || e.message || '').trim().split('\n').slice(-3).join(' | ');
    throw new Error(`语音识别失败: ${detail.slice(0, 400)}`);
  }
  let j;
  try {
    j = JSON.parse(fs.readFileSync(tmpOut, 'utf8'));
  } catch (e) {
    throw new Error(`语音识别输出不是有效 JSON: ${e.message}`);
  }
  if (!outFile) {
    try {
      fs.unlinkSync(tmpOut);
    } catch {}
  }
  j.sec = j.sec ?? Math.round((Date.now() - t0) / 100) / 10;
  j.text = String(j.text || '').trim();
  log(`语音识别完成: ${j.segments?.length || 0} 段 · ${j.text.replace(/\s+/g, '').length} 字 · ${j.sec}s`);
  return j;
}
