#!/usr/bin/env node
// 从 vo_spec.json + 豆包词级时间轴 → src/data.generated.json（节拍时间轴 + 字幕）
import fs from 'node:fs';
import path from 'node:path';
import {execFileSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';

// 工程根：命令行入口 scripts/build.mjs 的上一级（项目里的薄包装 import 本文件）；也可用 FC_PROJECT_ROOT 覆盖
const ROOT = process.env.FC_PROJECT_ROOT || path.resolve(path.dirname(process.argv[1] || fileURLToPath(import.meta.url)), '..');
const cfgPath = path.join(ROOT, 'fc.config.json');
const CFG = fs.existsSync(cfgPath) ? JSON.parse(fs.readFileSync(cfgPath, 'utf8')) : {};
const spec = JSON.parse(fs.readFileSync(path.join(ROOT, 'scripts/vo_spec.json'), 'utf8'));

const FPS = 30;
const LEAD = 0.3;
const GAP = 0.12;
const TAIL = 1.2;
const MAXU = 11;

const dur = (file) => +execFileSync('ffprobe', ['-v', 'error', '-show_entries', 'format=duration', '-of', 'csv=p=0', file]).toString().trim();
const isPunct = (c, prev = '', next = '') => {
  if (c === '.' && /[A-Za-z0-9]/.test(prev) && /[A-Za-z0-9]/.test(next)) return false;
  return /[\s，。、；：！？,.;:!?—…（）()《》“”"']/.test(c);
};
const units = (s) => [...s].reduce((a, c) => a + (isPunct(c) ? 0 : /[一-鿿]/.test(c) ? 1 : 0.55), 0);

// 把原文（带标点）的每个字对齐到词级时间轴（容忍 TTS 漏字/多字：向前小窗口找同名）
function align(text, words) {
  const flat = [];
  for (const w of words) {
    const cs = [...w.text];
    cs.forEach((ch, k) =>
      flat.push({ch, start: w.start + (w.dur * k) / cs.length, end: w.start + (w.dur * (k + 1)) / cs.length})
    );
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

// 按标点切分句，再合并到 MAXU 以内
function splitCues(text, cells) {
  const chars = [...text];
  const clauses = [];
  let cur = '';
  let startIdx = 0, ci = 0; // cells consumed
  for (let i = 0; i < chars.length; i++) {
    const ch = chars[i];
    if (isPunct(ch, chars[i - 1] || '', chars[i + 1] || '')) {
      if (/\s/.test(ch)) continue; // 空格不切断分句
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
    if (units(cl.text) > MAXU) {
      if (acc) { push(acc.text, acc.from, acc.to); acc = null; }
      let s = '', a = cl.from, n = 0;
      for (const ch of cl.text) {
        if (n + units(ch) > MAXU && s.length) { push(s, a, a + [...s].length); a += [...s].length; s = ''; n = 0; }
        s += ch; n += units(ch);
      }
      if (s.length) push(s, a, a + [...s].length);
      continue;
    }
    if (!acc) acc = {...cl};
    else if (!acc.hard && units(acc.text + cl.text) <= MAXU) { acc.text += cl.text; acc.to = cl.to; acc.hard = cl.hard; }
    else { push(acc.text, acc.from, acc.to); acc = {...cl}; }
  }
  if (acc) push(acc.text, acc.from, acc.to);
  return out;
}

let cursor = LEAD;
const beats = [];
const captions = [];

spec.forEach((item, i) => {
  const n = i + 1;
  const mp3 = path.join(ROOT, `audio/vo/vo${n}.mp3`);
  const words = JSON.parse(fs.readFileSync(path.join(ROOT, `audio/vo/vo${n}.words.json`), 'utf8'));
  const d = dur(mp3);
  const start = +cursor.toFixed(3);
  const voStart = start;
  const voEnd = +(start + d).toFixed(3);
  const end = +(voEnd + GAP).toFixed(3);
  beats.push({id: item.beat, n, start, voStart, voEnd, end, text: item.text, dur: d});

  // 多音字/读音替换：TTS 读的是 voN.spoken.txt（等长同音字替换），字幕仍显示原文
  const spokenPath = path.join(ROOT, `audio/vo/vo${n}.spoken.txt`);
  const spoken = fs.existsSync(spokenPath) ? fs.readFileSync(spokenPath, 'utf8').trim() : item.text;
  let cells = align(spoken, words);
  // ASR 把同音替换字写回原字时，退回按原文对齐（时间轴不变）
  if (spoken !== item.text && cells.some((c) => c.missing)) cells = align(item.text, words);
  if (cells.length !== [...item.text].filter((ch, i, a) => !isPunct(ch, a[i - 1] || '', a[i + 1] || '')).length) {
    throw new Error(`vo${n}: 配音文本与字幕文本字数不一致，无法逐字对齐`);
  }
  const cues = splitCues(item.text, cells);
  cues.forEach((c, k) => {
    const next = k + 1 < cues.length ? cues[k + 1].start : d + 0.25;
    // 逐字时间（卡拉OK字幕）
    const chars = [];
    const tch = [...c.text];
    let kk = c.from;
    for (let i = 0; i < tch.length; i++) {
      const ch = tch[i];
      if (isPunct(ch, tch[i - 1] || '', tch[i + 1] || '')) {
        if (ch !== ' ') chars.push({c: ch});
      } else {
        const cell = cells[kk++];
        if (cell) chars.push({c: ch, s: +(voStart + cell.start).toFixed(3), e: +(voStart + cell.end).toFixed(3)});
      }
    }
    captions.push({
      beat: item.beat,
      text: c.text,
      start: +(voStart + c.start).toFixed(3),
      end: +(voStart + Math.max(next, c.start + 0.35)).toFixed(3),
      chars,
    });
  });
  cursor = end;
});

const total = +(cursor + TAIL).toFixed(3);
const data = {fps: FPS, width: CFG.width ?? 1080, height: CFG.height ?? 1920, totalSec: total, totalFrames: Math.round(total * FPS), beats, captions};
fs.writeFileSync(path.join(ROOT, 'src/data.generated.json'), JSON.stringify(data, null, 1) + '\n');
console.log(`total ${total}s / ${data.totalFrames} frames; beats ${beats.length}; captions ${captions.length}`);
for (const b of beats) console.log(`  ${b.id.padEnd(8)} ${b.start.toFixed(2)} → ${b.end.toFixed(2)} (vo ${b.dur.toFixed(2)}s)`);
