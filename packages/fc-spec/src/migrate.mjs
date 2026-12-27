// spec 迁移：v1（无 specVersion 对象 / 旧 vo_spec 数组）→ v2
// 纯函数，不碰磁盘；落盘由命令层（fc spec migrate）负责
import {SPEC_VERSION, materializeSpec, stripInternal, validateSpec, beatsFromVoSpec, validateSchema, SPEC_SCHEMA_V1} from './index.mjs';
import {planBeats} from './planner.mjs';

function toObj(raw) {
  if (Array.isArray(raw)) {
    const errs = validateSchema(SPEC_SCHEMA_V1, raw);
    if (errs.length) throw new Error('vo_spec 迁移校验失败:\n  - ' + errs.join('\n  - '));
    return {obj: {specVersion: 1, beats: beatsFromVoSpec(raw)}, changes: [`vo_spec 数组 → beats（${raw.length} 条，scene 默认 HookText；beat.voice/rate 保留）`], fromVersion: 1};
  }
  if (!raw || typeof raw !== 'object') throw new Error('spec 必须是 JSON 对象或 vo_spec 数组');
  const fromVersion = raw.specVersion === undefined ? 1 : raw.specVersion;
  if (fromVersion > SPEC_VERSION) throw new Error(`specVersion=${fromVersion} 高于当前支持的 v${SPEC_VERSION}，不能自动迁移（请升级 fc-kit）`);
  return {obj: {...raw}, changes: raw.specVersion === undefined ? [`补 specVersion: ${fromVersion} → ${SPEC_VERSION}`] : [], fromVersion};
}

/**
 * 把任意受支持的旧 spec 迁移到当前版本（v2）
 * @returns {{spec: object, report: {fromVersion: number, toVersion: number, changes: string[]}}}
 */
export function migrateSpecData(raw, {to = SPEC_VERSION} = {}) {
  if (to !== SPEC_VERSION) throw new Error(`只支持迁移到当前规范 v${SPEC_VERSION}（请求 v${to}）`);
  const {obj, changes, fromVersion} = toObj(raw);
  obj.specVersion = SPEC_VERSION;

  // 场景规划：记录缺失/auto 的 beats 被推断成什么场景
  const rawBeats = Array.isArray(obj.beats) ? obj.beats : [];
  const planned = planBeats(
    rawBeats.map((b, i) => ({
      ...b,
      id: b.id || `b${i + 1}`,
      scene: b.scene || 'auto',
    }))
  );
  planned.forEach((b, i) => {
    const before = rawBeats[i] || {};
    if (!before.id) changes.push(`beats[${i}]: 补 id "${b.id}"`);
    if (!before.scene || before.scene === 'auto') changes.push(`beats[${i}](${b.id}): scene 缺失/auto → 自动规划为 ${b.scene}`);
  });
  obj.beats = planned;

  // 旧 v1 字段兼容：theme 缺失/未知时回落 dark（materializeSpec 默认值已兜底）
  const spec = materializeSpec(obj);
  if (spec.meta && typeof spec.meta.deliverName !== 'string') spec.meta.deliverName = `fcloop_${spec.meta.title}`;
  const errs = validateSpec(spec);
  if (errs.length) throw new Error('迁移后 spec 校验失败:\n  - ' + errs.join('\n  - '));
  return {spec: stripInternal(spec), report: {fromVersion, toVersion: SPEC_VERSION, changes}};
}
