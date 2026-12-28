// spec 迁移：v1（无 specVersion 对象 / 旧 vo_spec 数组）→ v2 / v3 → v4（导演结构层）
// 纯函数，不碰磁盘；落盘由命令层（fc spec migrate）负责
import {SPEC_VERSION, V3_VERSION, V4_VERSION, LEGACY_PREFIX, materializeSpec, stripInternal, validateSpec, beatsFromVoSpec, validateSchema, SPEC_SCHEMA_V1, compileV4} from './index.mjs';
import {planBeats} from './planner.mjs';

function toObj(raw) {
  if (Array.isArray(raw)) {
    const errs = validateSchema(SPEC_SCHEMA_V1, raw);
    if (errs.length) throw new Error('vo_spec 迁移校验失败:\n  - ' + errs.join('\n  - '));
    return {obj: {specVersion: 1, beats: beatsFromVoSpec(raw)}, changes: [`vo_spec 数组 → beats（${raw.length} 条，scene 默认 HookText；beat.voice/rate 保留）`], fromVersion: 1};
  }
  if (!raw || typeof raw !== 'object') throw new Error('spec 必须是 JSON 对象或 vo_spec 数组');
  const fromVersion = raw.specVersion === undefined ? 1 : raw.specVersion;
  if (fromVersion > V4_VERSION) throw new Error(`specVersion=${fromVersion} 高于当前支持的最高 v${V4_VERSION}，不能自动迁移（请升级 fc-kit）`);
  return {obj: {...raw}, changes: raw.specVersion === undefined ? [`补 specVersion: ${fromVersion} → ${SPEC_VERSION}`] : [], fromVersion};
}

/** v2 spec → v3 形态（legacy 场景名映射为 scene.xxx 组件，props 原样保留） */
function v2ToV3(spec) {
  const beats = (spec.beats || []).map((b) => ({
    ...b,
    visual: b.visual ? b.visual : {component: b.scene && b.scene.includes('.') ? b.scene : `${LEGACY_PREFIX}${b.scene}`, props: b.props || {}},
    scene: b.visual?.component || b.scene,
  }));
  const out = {...spec, specVersion: V3_VERSION, beats, pipeline: {...(spec.pipeline || {}), engine: 'v3'}};
  for (const b of out.beats) delete b.props;
  return out;
}

function clone(x) {
  return JSON.parse(JSON.stringify(x));
}

/** v3 spec → v4 导演结构（最小结构：导演层字段从 meta/beats 派生，scenes 与 beats 逐字段一致） */
function v3ToV4(v3, changes) {
  const meta = v3.meta || {};
  const beats = Array.isArray(v3.beats) ? v3.beats : [];
  const {beats: _b, specVersion: _s, ...rest} = v3;
  const v4 = {
    ...rest,
    specVersion: V4_VERSION,
    meta,
    creative_direction: {
      title: meta.title || '',
      ...(meta.deliverName ? {deliverName: meta.deliverName} : {}),
      ...(meta.intent?.audience ? {audience: meta.intent.audience} : {}),
      ...(meta.intent?.goal ? {goal: meta.intent.goal} : {}),
      ...(meta.theme ? {theme: meta.theme} : {}),
      ...(meta.structure ? {structure: meta.structure} : {}),
      ...(meta.search?.keyword ? {searchKeyword: meta.search.keyword} : {}),
      ...(meta.save?.reason ? {saveReason: meta.save.reason} : {}),
    },
    narrative: {
      ...(meta.structure ? {structure: meta.structure} : {}),
      hook: beats[0]?.text || '',
      thesis: meta.save?.reason || '',
      acts: [{id: 'act1', title: '全片', purpose: '', sceneIds: beats.map((b) => b.id)}],
    },
    visual_language: {
      ...(meta.theme ? {theme: meta.theme} : {}),
    },
    scenes: clone(beats),
  };
  changes.push(`v${V3_VERSION} → v${V4_VERSION}: 增加 creative_direction / narrative / visual_language，beats → scenes（${beats.length} 个，逐字段保留）`);
  // 往返校验：v4 → compileV4 后的 beats 必须与源 beats 逐字段一致
  const compiled = compileV4(v4);
  if (JSON.stringify(compiled.beats) !== JSON.stringify(beats)) throw new Error('v3→v4 迁移自检失败：compileV4(beats) 与源 beats 不一致');
  return v4;
}

/**
 * 把任意受支持的旧 spec 迁移到目标版本（默认当前规范 v2；可显式 to=3/4）
 * @returns {{spec: object, report: {fromVersion: number, toVersion: number, changes: string[]}}}
 */
export function migrateSpecData(raw, {to = SPEC_VERSION} = {}) {
  if (![SPEC_VERSION, V3_VERSION, V4_VERSION].includes(to)) throw new Error(`只支持迁移到 v${SPEC_VERSION} / v${V3_VERSION} / v${V4_VERSION}（请求 v${to}）`);
  if (to === V3_VERSION || to === V4_VERSION) {
    if (!raw || typeof raw !== 'object') throw new Error('spec 必须是 JSON 对象或 vo_spec 数组');
    let fromVersion = Array.isArray(raw) ? 1 : raw.specVersion === undefined ? 1 : raw.specVersion;
    if (fromVersion > V4_VERSION) throw new Error(`specVersion=${fromVersion} 高于当前支持的最高 v${V4_VERSION}，不能自动迁移（请升级 fc-kit）`);
    if (fromVersion === V4_VERSION) {
      if (to !== V4_VERSION) throw new Error(`源 spec 已是 v${V4_VERSION}，不支持降级到 v${to}`);
      const errs = validateSpec(raw);
      if (errs.length) throw new Error('迁移后 spec 校验失败:\n  - ' + errs.join('\n  - '));
      return {spec: clone(raw), report: {fromVersion, toVersion: V4_VERSION, changes: []}};
    }
    let v3;
    let changes = [];
    if (fromVersion === V3_VERSION) {
      v3 = clone(raw);
    } else {
      const base = migrateSpecData(raw, {to: SPEC_VERSION});
      changes = [...base.report.changes];
      v3 = v2ToV3(base.spec);
      if (to === V3_VERSION) {
        const errs = validateSpec(v3);
        if (errs.length) throw new Error('迁移后 spec 校验失败:\n  - ' + errs.join('\n  - '));
        return {spec: v3, report: {fromVersion, toVersion: V3_VERSION, changes}};
      }
    }
    const v4 = v3ToV4(v3, changes);
    const errs = validateSpec(v4);
    if (errs.length) throw new Error('迁移后 spec 校验失败:\n  - ' + errs.join('\n  - '));
    return {spec: clone(v4), report: {fromVersion, toVersion: V4_VERSION, changes}};
  }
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
