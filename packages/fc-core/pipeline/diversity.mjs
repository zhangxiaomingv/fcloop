// FC Pipeline v2 — 同质化检测：文案/封面/模板指纹 + 历史台账 + 两两比对
// 依据抖音《治理恶意营销号滥用AI》/ 电商《短视频合规创作指南》：不得用同一模板、封面、配音批量炮制高度相似视频。
import path from 'node:path';
import {KIT, ensureDir, readJson, writeJson} from './common.mjs';
import {atomicWriteJson, withLock} from './state.mjs';

export const LEDGER_FILE = path.join(KIT, '.state', 'fingerprints.json');
const LEDGER_LOCK = path.join(KIT, '.state', 'fingerprints.lock');

/** 归一：小写 + 去空白/标点/符号 */
const norm = (s) => String(s || '').toLowerCase().replace(/[\s\p{P}\p{S}]+/gu, '');

function bigrams(s) {
  const set = new Set();
  const chars = [...s];
  for (let i = 0; i < chars.length - 1; i++) set.add(chars[i] + chars[i + 1]);
  if (!set.size && chars.length) set.add(chars[0]);
  return set;
}

export function jaccard(a, b) {
  if (!a.size && !b.size) return 0;
  let inter = 0;
  for (const x of a) if (b.has(x)) inter++;
  return inter / (a.size + b.size - inter);
}

/** 提取可比的指纹字段（只存比较所需的摘要） */
export function fingerprint(spec) {
  const meta = spec.meta || {};
  const beats = spec.beats || [];
  const body = norm(beats.map((b) => b.text || '').join(''));
  const coverLines = [...(meta.cover?.lines || []).map((l) => l.text || ''), meta.cover?.title || ''].join('');
  const cover = norm(coverLines);
  const voices = [...new Set(beats.map((b) => b.voice || meta.voice).filter(Boolean))].sort();
  const scenes = beats.map((b) => b.visual?.component || b.scene || 'auto').join('>');
  const images = [
    ...new Set(
      beats
        .flatMap((b) => {
          const p = b.props || {};
          const out = [];
          if (p.image) out.push(p.image);
          if (p.left?.img) out.push(p.left.img);
          if (p.right?.img) out.push(p.right.img);
          for (const it of p.items || []) if (it?.img) out.push(it.img);
          return out;
        })
        .map((x) => String(x).split(/[?#]/)[0]),
    ),
  ].sort();
  return {
    slug: meta.slug || '',
    title: meta.title || '',
    titleKey: norm(meta.title),
    cover,
    body,
    theme: meta.theme || 'dark',
    voices,
    scenes,
    images,
  };
}

const label = (fp) => `${fp.slug || '?'}（${fp.title || '未命名'}）`;

/** 两两比对：返回问题列表（block = 同质化红线，warn = 视觉变量重复） */
export function compareFingerprints(a, b) {
  const issues = [];
  const who = label(b);
  const textSim = jaccard(bigrams(a.body || ''), bigrams(b.body || ''));
  const coverSim = jaccard(bigrams(a.cover || ''), bigrams(b.cover || ''));
  const imageSim = jaccard(new Set(a.images || []), new Set(b.images || []));
  const sameTitle = !!a.titleKey && a.titleKey === b.titleKey;
  const sameCover = !!a.cover && a.cover === b.cover;
  const sameTheme = (a.theme || 'dark') === (b.theme || 'dark');
  const sameVoice = (a.voices || []).join(',') === (b.voices || []).join(',');
  const sameScenes = !!a.scenes && a.scenes === b.scenes;
  const sameTemplate = sameTheme && sameVoice && sameScenes;
  const pct = (x) => `${Math.round(x * 100)}%`;

  if (sameTitle) issues.push({level: 'block', msg: `标题与 ${who} 完全相同 —— 每条须有独立标题`});
  if (sameCover) issues.push({level: 'block', msg: `封面文案与 ${who} 完全相同 —— 不能复用同一封面`});
  if (textSim >= 0.7) issues.push({level: 'block', msg: `文案与 ${who} 高度同质（相似度 ${pct(textSim)}）—— 每条须有独立文案`});
  else if (textSim >= 0.4) issues.push({level: 'warn', msg: `文案与 ${who} 相似度 ${pct(textSim)}（偏高，建议换角度/换例证）`});
  if (sameTemplate && imageSim >= 0.5) issues.push({level: 'block', msg: `与 ${who} 同模板+同配音+同素材（theme=${a.theme} / voice=${(a.voices || []).join(',')} / 素材重合 ${pct(imageSim)}）`});
  else if (sameTemplate) issues.push({level: 'warn', msg: `与 ${who} 同主题+同配音+同场景序列（${a.scenes}）—— 建议至少换 theme / voice / 场景编排之一`});
  else if (sameTheme && sameVoice) issues.push({level: 'warn', msg: `与 ${who} 同主题+同配音（批量多账号发布易判同质化，建议换配音或主题）`});
  if (coverSim >= 0.75 && !sameCover) issues.push({level: 'warn', msg: `封面与 ${who} 相似度高（${pct(coverSim)}）`});
  if (sameTheme && imageSim >= 0.5 && !sameTemplate) issues.push({level: 'warn', msg: `与 ${who} 同主题且素材重合 ${pct(imageSim)}（建议换素材/主题）`});
  return {issues, metrics: {textSim, coverSim, imageSim, sameTitle, sameCover, sameTheme, sameVoice, sameScenes, sameTemplate}};
}

export function readLedger() {
  return readJson(LEDGER_FILE, {version: 1, items: {}});
}

function registerFingerprintLocked(fp, root) {
  const ledger = readLedger();
  if (!ledger.items) ledger.items = {};
  const key = fp.slug || path.basename(root);
  ledger.items[key] = {...fp, root, at: new Date().toISOString()};
  ledger.version = 1;
  ensureDir(path.dirname(LEDGER_FILE));
  atomicWriteJson(LEDGER_FILE, ledger, false);
  return key;
}

export function registerFingerprint(fp, root) {
  return withLock(LEDGER_LOCK, () => registerFingerprintLocked(fp, root), {timeoutMs: 30000, label: '同质化台账锁'});
}

/** 并发安全：在同一把台账锁内重新比对历史 + 登记，避免两个工程同时 QC 互相漏检 */
export function registerFingerprintChecked(fp, root, {allowSimilar = false} = {}) {
  return withLock(
    LEDGER_LOCK,
    () => {
      const {issues} = checkAgainstHistory(fp, root);
      const blocks = issues.filter((i) => i.level === 'block' && !allowSimilar);
      if (blocks.length) return {ok: false, conflicts: blocks};
      registerFingerprintLocked(fp, root);
      return {ok: true, conflicts: issues};
    },
    {timeoutMs: 30000, label: '同质化台账锁'}
  );
}

/** 与历史台账比对（排除自身：同 slug 或同工程根目录） */
export function checkAgainstHistory(fp, root) {
  const ledger = readLedger();
  const selfKey = fp.slug || path.basename(root);
  const out = [];
  for (const [key, old] of Object.entries(ledger.items || {})) {
    if (key === selfKey || (old.root && path.resolve(old.root) === path.resolve(root))) continue;
    const res = compareFingerprints(fp, old);
    for (const it of res.issues) out.push({...it, other: key});
  }
  return {issues: out, count: Object.keys(ledger.items || {}).length};
}
